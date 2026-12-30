import fs from "node:fs";
import path from "node:path";

import { writeFileAtomic } from "./atomic-write.ts";
import type { DesiredState } from "./desired-state.ts";
import { hasOwnershipMarker } from "./ownership-marker.ts";
import { describeSymlink, ensureRepoDirectory, inspectRepoPath } from "./path-inspection.ts";
import type { GeneratedFile } from "./plugin.ts";
import type { RecordedArtifacts } from "./recorded-artifacts.ts";
import { assertWithinOwnedRoots, canonicalRepoPath } from "./repo-path.ts";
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
	previous: string;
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
	previous: string;
	relativePath: string;
}

/**
 * Executes a reconciliation. The changes are a plan, not an authorization: whatever they say,
 * a path is mutated only if it lies inside the roots given here and, looked at again just before
 * the mutation, is absent or a regular file carrying the ownership marker. `previous` is never
 * taken as proof of ownership.
 *
 * Another process can still replace a path between that last look and the rename or unlink.
 */
export function applyChanges(input: ApplyInput): void {
	const deletableRoots = [...input.ownedRoots, ...input.recordedOwnedRoots];

	for (const change of input.changes) {
		if (change.kind === "unchanged") {
			continue;
		}

		const relativePath = canonicalRepoPath(input.repoRoot, change.relativePath);

		if (change.kind === "delete") {
			assertWithinOwnedRoots([relativePath], deletableRoots, "Generated path");
			deleteOwnedFile(input.repoRoot, relativePath);
		} else {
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
 * Fails when a desired path is occupied by anything other than a file Kiln generated.
 */
export function reconcile(input: ReconcileInput): ArtifactChange[] {
	const changes: ArtifactChange[] = input.desired.files.map((file) => compareWithDisk(input.repoRoot, file));
	const desiredPaths = new Set(input.desired.files.map((file) => file.relativePath));
	const obsoletePaths = input.recorded.paths.filter((relativePath) => !desiredPaths.has(relativePath));

	for (const relativePath of [...new Set(obsoletePaths)].sort(compareText)) {
		const previous = readDeletableFile(input.repoRoot, relativePath);

		if (previous !== undefined) {
			changes.push({ kind: "delete", previous, relativePath });
		}
	}

	return changes;
}

function absolutePathOf(repoRoot: string, relativePath: string): string {
	return path.join(path.resolve(repoRoot), relativePath);
}

function compareWithDisk(repoRoot: string, file: GeneratedFile): ArtifactChange {
	const previous = readOwnedFile(repoRoot, file.relativePath);

	if (previous === undefined) {
		return { contents: file.contents, kind: "create", relativePath: file.relativePath };
	}

	if (previous === file.contents) {
		return { kind: "unchanged", relativePath: file.relativePath };
	}

	return { contents: file.contents, kind: "update", previous, relativePath: file.relativePath };
}

function deleteOwnedFile(repoRoot: string, relativePath: string): void {
	if (readDeletableFile(repoRoot, relativePath) !== undefined) {
		fs.unlinkSync(absolutePathOf(repoRoot, relativePath));
	}
}

/**
 * Contents of a recorded artifact that may be deleted: a regular file that still carries the
 * marker. Anything else at the path is no longer Kiln's and is left alone.
 */
function readDeletableFile(repoRoot: string, relativePath: string): string | undefined {
	const inspection = inspectRepoPath(repoRoot, relativePath);

	if (inspection.status !== "file") {
		return undefined;
	}

	const contents = fs.readFileSync(inspection.absolutePath, "utf8");

	if (!hasOwnershipMarker(contents)) {
		return undefined;
	}

	return contents;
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

function writeOwnedFile(repoRoot: string, relativePath: string, contents: string): void {
	const parent = path.posix.dirname(relativePath);

	if (parent !== ".") {
		ensureRepoDirectory(repoRoot, parent);
	}

	readOwnedFile(repoRoot, relativePath);
	writeFileAtomic(absolutePathOf(repoRoot, relativePath), contents);
}
