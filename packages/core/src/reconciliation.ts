import fs from "node:fs";
import path from "node:path";

import { writeFileAtomic } from "./atomic-write.ts";
import type { DesiredState } from "./desired-state.ts";
import { hasOwnershipMarker } from "./ownership-marker.ts";
import { describeSymlink, ensureRepoDirectory, inspectRepoPath, isAbsentPathError } from "./path-inspection.ts";
import type { GeneratedFile } from "./plugin.ts";
import type { RecordedArtifacts } from "./recorded-artifacts.ts";
import { assertWithinOwnedRoots, canonicalRepoPath, isWithinOwnedRoots } from "./repo-path.ts";
import { compareText } from "./text-order.ts";

export interface ApplyInput {
	changes: readonly ArtifactChange[];
	/** Owned roots of the desired state being applied. */
	ownedRoots: readonly string[];
	/** Owned roots of the recorded artifacts, where obsolete ones may still be deleted. */
	recordedOwnedRoots: readonly string[];
	repoRoot: string;
}

export type ArtifactChange = ArtifactMutation | UnchangedArtifact;

export type ArtifactMutation = CreateArtifact | DeleteArtifact | UpdateArtifact;

export interface CreateArtifact {
	contents: string;
	kind: "create";
	relativePath: string;
}

export interface DeleteArtifact {
	kind: "delete";
	relativePath: string;
}

export interface ReconcileInput {
	desired: DesiredState;
	recorded: RecordedArtifacts;
	repoRoot: string;
}

export interface UnchangedArtifact {
	kind: "unchanged";
	relativePath: string;
}

export interface UpdateArtifact {
	contents: string;
	kind: "update";
	relativePath: string;
}

/**
 * Executes a reconciliation. The changes are a plan, not an authorization: whatever they say,
 * a path is mutated only if it lies inside the roots given here and, looked at again just before
 * the mutation, is absent or a regular file carrying the ownership marker.
 *
 * Deletions run first, each followed by the removal of the directories it emptied, so that a
 * generated path may turn from a file into a directory or the reverse.
 *
 * Another process can still replace a path between that last look and the rename or unlink.
 */
export function applyChanges(input: ApplyInput): void {
	const deletableRoots = [...input.ownedRoots, ...input.recordedOwnedRoots];

	for (const change of input.changes) {
		if (change.kind === "delete") {
			const relativePath = canonicalRepoPath(input.repoRoot, change.relativePath);

			assertWithinOwnedRoots([relativePath], deletableRoots, "Generated path");
			deleteOwnedFile(input.repoRoot, relativePath, deletableRoots);
		}
	}

	for (const change of input.changes) {
		if (change.kind === "create" || change.kind === "update") {
			const relativePath = canonicalRepoPath(input.repoRoot, change.relativePath);

			assertWithinOwnedRoots([relativePath], input.ownedRoots, "Generated path");
			writeOwnedFile(input.repoRoot, relativePath, change.contents);
		}
	}
}

export function pendingMutations(changes: readonly ArtifactChange[]): ArtifactMutation[] {
	return changes.filter((change) => change.kind !== "unchanged");
}

/**
 * Compares an admitted desired state with the working tree, without writing anything. Desired
 * files come first, in path order, then the deletions: recorded artifacts that are no longer
 * desired and still carry the marker. A marked file Kiln has no record of is never deleted.
 *
 * Fails when a desired path is occupied by anything other than a file Kiln generated, or than
 * what the deletions remove.
 */
export function reconcile(input: ReconcileInput): ArtifactChange[] {
	const deletions = obsoleteArtifacts(input);
	const vacated = new Set(deletions);
	const changes: ArtifactChange[] = input.desired.files.map((file) => compareWithDisk(input.repoRoot, file, vacated));

	for (const relativePath of deletions) {
		changes.push({ kind: "delete", relativePath });
	}

	return changes;
}

function absolutePathOf(repoRoot: string, relativePath: string): string {
	return path.join(path.resolve(repoRoot), relativePath);
}

function compareWithDisk(repoRoot: string, file: GeneratedFile, vacated: ReadonlySet<string>): ArtifactChange {
	if (isFreedByDeletions(repoRoot, file.relativePath, vacated)) {
		return { contents: file.contents, kind: "create", relativePath: file.relativePath };
	}

	const previous = readOwnedFile(repoRoot, file.relativePath);

	if (previous === undefined) {
		return { contents: file.contents, kind: "create", relativePath: file.relativePath };
	}

	if (previous === file.contents) {
		return { kind: "unchanged", relativePath: file.relativePath };
	}

	return { contents: file.contents, kind: "update", relativePath: file.relativePath };
}

function deleteOwnedFile(repoRoot: string, relativePath: string, ownedRoots: readonly string[]): void {
	if (isDeletableFile(repoRoot, relativePath)) {
		fs.unlinkSync(absolutePathOf(repoRoot, relativePath));
		removeEmptiedDirectories(repoRoot, relativePath, ownedRoots);
	}
}

/** Identities of the desired files that exist, to recognize another name of one of them. */
function desiredFileIdentities(input: ReconcileInput): Set<string> {
	const identities = new Set<string>();

	for (const file of input.desired.files) {
		const inspection = inspectRepoPath(input.repoRoot, file.relativePath);

		if (inspection.status === "file") {
			identities.add(fileIdentity(inspection.absolutePath));
		}
	}

	return identities;
}

function fileIdentity(absolutePath: string): string {
	const stats = fs.statSync(absolutePath, { bigint: true });

	return `${stats.dev}:${stats.ino}`;
}

/** Whether every file under a directory, at any depth, is about to be deleted. An empty directory is not. */
function holdsOnlyVacatedFiles(repoRoot: string, relativeDirectory: string, vacated: ReadonlySet<string>): boolean {
	const entries = fs.readdirSync(absolutePathOf(repoRoot, relativeDirectory), { withFileTypes: true });

	if (entries.length === 0) {
		return false;
	}

	return entries.every((entry) => {
		const relativePath = `${relativeDirectory}/${entry.name}`;

		if (entry.isDirectory()) {
			return holdsOnlyVacatedFiles(repoRoot, relativePath, vacated);
		}

		return vacated.has(relativePath);
	});
}

/**
 * Whether a recorded artifact may be deleted: it is a regular file that still carries the marker.
 * Anything else at the path is no longer Kiln's and is left alone.
 */
function isDeletableFile(repoRoot: string, relativePath: string): boolean {
	const inspection = inspectRepoPath(repoRoot, relativePath);

	if (inspection.status !== "file") {
		return false;
	}

	return hasOwnershipMarker(fs.readFileSync(inspection.absolutePath, "utf8"));
}

/**
 * Whether what occupies a desired path goes away with the deletions: a directory holding nothing
 * but files being deleted, or a file being deleted where the path now needs a directory.
 */
function isFreedByDeletions(repoRoot: string, relativePath: string, vacated: ReadonlySet<string>): boolean {
	if (vacated.size === 0) {
		return false;
	}

	const inspection = inspectRepoPath(repoRoot, relativePath);

	if (inspection.status === "directory") {
		return holdsOnlyVacatedFiles(repoRoot, relativePath, vacated);
	}

	if (inspection.status === "other") {
		const segments = relativePath.split("/");

		return segments.some((_, index) => index > 0 && vacated.has(segments.slice(0, index).join("/")));
	}

	return false;
}

function isOccupiedDirectoryError(error: unknown): boolean {
	return error instanceof Error && "code" in error && (error.code === "ENOTEMPTY" || error.code === "EEXIST");
}

/**
 * Recorded artifacts to delete, in path order: no longer desired, still regular files carrying
 * the marker. One that is another name of a desired file, as on a case-insensitive filesystem
 * when only the case of a path changed, is kept: deleting it would delete the desired file.
 */
function obsoleteArtifacts(input: ReconcileInput): string[] {
	const desiredPaths = new Set(input.desired.files.map((file) => file.relativePath));
	const obsoletePaths = input.recorded.paths.filter((relativePath) => !desiredPaths.has(relativePath));
	const deletable = [...new Set(obsoletePaths)]
		.sort(compareText)
		.filter((relativePath) => isDeletableFile(input.repoRoot, relativePath));

	if (deletable.length === 0) {
		return deletable;
	}

	const desiredFiles = desiredFileIdentities(input);

	return deletable.filter(
		(relativePath) => !desiredFiles.has(fileIdentity(absolutePathOf(input.repoRoot, relativePath)))
	);
}

/**
 * Contents of the Kiln-generated file at a path, or `undefined` when nothing is there. Anything
 * else at the path, or a symlink on the way to it, is refused.
 */
function readOwnedFile(repoRoot: string, relativePath: string): string | undefined {
	const inspection = inspectRepoPath(repoRoot, relativePath);

	if (inspection.status === "missing") {
		return undefined;
	}

	if (inspection.status === "symlink") {
		throw new Error(`Cannot generate: ${describeSymlink(relativePath, inspection.at)}`);
	}

	if (inspection.status !== "file") {
		throw new Error(`Cannot generate: "${relativePath}" is not a regular file`);
	}

	const contents = fs.readFileSync(inspection.absolutePath, "utf8");

	if (!hasOwnershipMarker(contents)) {
		throw new Error(`Cannot generate: "${relativePath}" exists and was not generated by Kiln`);
	}

	return contents;
}

/** Removes the directories a deletion left empty, from the deleted path up to its owned root. */
function removeEmptiedDirectories(repoRoot: string, relativePath: string, ownedRoots: readonly string[]): void {
	let directory = path.posix.dirname(relativePath);

	while (directory !== "." && isWithinOwnedRoots(directory, ownedRoots)) {
		try {
			fs.rmdirSync(absolutePathOf(repoRoot, directory));
		} catch (error) {
			if (isAbsentPathError(error) || isOccupiedDirectoryError(error)) {
				return;
			}

			throw error;
		}

		directory = path.posix.dirname(directory);
	}
}

function writeOwnedFile(repoRoot: string, relativePath: string, contents: string): void {
	const parent = path.posix.dirname(relativePath);

	if (parent !== ".") {
		ensureRepoDirectory(repoRoot, parent);
	}

	readOwnedFile(repoRoot, relativePath);
	writeFileAtomic(absolutePathOf(repoRoot, relativePath), contents);
}
