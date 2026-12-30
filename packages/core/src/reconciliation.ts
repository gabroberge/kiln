import fs from "node:fs";
import path from "node:path";

import { writeFileAtomic } from "./atomic-write.ts";
import type { DesiredState } from "./desired-state.ts";
import { listOwnedFiles } from "./owned-files.ts";
import { hasOwnershipMarker } from "./ownership-marker.ts";
import { describeSymlink, ensureRepoDirectory, inspectRepoPath } from "./path-inspection.ts";
import type { GeneratedFile } from "./plugin.ts";
import { assertWithinOwnedRoots, canonicalRepoPath } from "./repo-path.ts";

export interface ApplyInput {
	changes: readonly ArtifactChange[];
	/** Owned roots of the desired state being applied. */
	ownedRoots: readonly string[];
	repoRoot: string;
	/** Owned roots of the last sealed state, where leftovers may still be deleted. */
	sealedOwnedRoots: readonly string[];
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
	repoRoot: string;
	/** Owned roots of the last sealed state: a root a plugin no longer declares is still searched for leftovers. */
	sealedOwnedRoots: readonly string[];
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
	const deletableRoots = [...input.ownedRoots, ...input.sealedOwnedRoots];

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
 * files come first, in path order, then the deletions: files under the current or last-sealed
 * owned roots that carry the marker and are no longer desired.
 *
 * Fails when a desired path is occupied by anything other than a file Kiln generated.
 */
export function reconcile(input: ReconcileInput): ArtifactChange[] {
	const changes: ArtifactChange[] = input.desired.files.map((file) => compareWithDisk(input.repoRoot, file));
	const desiredPaths = new Set(input.desired.files.map((file) => file.relativePath));
	const searchedRoots = [...input.desired.ownedRoots, ...input.sealedOwnedRoots];

	for (const relativePath of listOwnedFiles(input.repoRoot, searchedRoots)) {
		if (desiredPaths.has(relativePath)) {
			continue;
		}

		const previous = fs.readFileSync(absolutePathOf(input.repoRoot, relativePath), "utf8");

		if (hasOwnershipMarker(previous)) {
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
	if (readOwnedFile(repoRoot, relativePath) !== undefined) {
		fs.unlinkSync(absolutePathOf(repoRoot, relativePath));
	}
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
