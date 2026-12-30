import path from "node:path";

import { KILN_METADATA_DIRECTORY } from "./atomic-write.ts";
import { KILN_LOCK_PATH } from "./lockfile.ts";
import { GENERATED_CODE_MARKER, hasOwnershipMarker } from "./ownership-marker.ts";
import type { GeneratedFile } from "./plugin.ts";
import { assertWithinOwnedRoots, canonicalRepoPath, toRepoPath } from "./repo-path.ts";
import { compareText } from "./text-order.ts";

/** What a generation wants on disk. Only an admitted desired state may be reconciled or sealed. */
export interface DesiredState {
	/** In path order. */
	files: GeneratedFile[];
	/** Repository-relative, sorted, without duplicates. */
	ownedRoots: string[];
}

export interface DesiredStateCandidate {
	files: readonly GeneratedFile[];
	ownedRoots: readonly string[];
}

/**
 * Admits a candidate desired state: every path is canonical and unique, every artifact lies
 * inside an owned root and already carries the ownership marker. An artifact Kiln could not
 * recognize as its own on the next run is refused here, before anything is written.
 */
export function admitDesiredState(repoRoot: string, candidate: DesiredStateCandidate): DesiredState {
	const ownedRoots = [...new Set(candidate.ownedRoots.map((root) => toRepoPath(repoRoot, root)))].sort(compareText);
	const files = canonicalFiles(repoRoot, candidate.files);
	const reserved = ownedRoots.find(
		(root) =>
			root === KILN_LOCK_PATH ||
			root === KILN_METADATA_DIRECTORY ||
			root.startsWith(`${KILN_METADATA_DIRECTORY}/`)
	);

	if (reserved !== undefined) {
		throw new Error(`Owned root "${reserved}" is reserved for Kiln's own files`);
	}

	assertWithinOwnedRoots(
		files.map((file) => file.relativePath),
		ownedRoots,
		"Generated path"
	);

	for (const file of files) {
		if (!hasOwnershipMarker(file.contents)) {
			throw new Error(
				`Generated artifact "${file.relativePath}" does not carry the ownership marker "${GENERATED_CODE_MARKER}"`
			);
		}
	}

	return { files, ownedRoots };
}

/**
 * Refuses a set that cannot exist on every filesystem: two paths that differ only by case, or a
 * path that is also a directory of another. Found here, it fails before anything is written.
 */
function assertNoPathConflicts(relativePaths: readonly string[]): void {
	const byFoldedPath = new Map<string, string>();

	for (const relativePath of relativePaths) {
		const folded = relativePath.toLowerCase();
		const twin = byFoldedPath.get(folded);

		if (twin !== undefined) {
			throw new Error(`Generated paths "${twin}" and "${relativePath}" differ only by case`);
		}

		byFoldedPath.set(folded, relativePath);
	}

	for (const [folded, relativePath] of byFoldedPath) {
		let directory = path.posix.dirname(folded);

		while (directory !== ".") {
			const file = byFoldedPath.get(directory);

			if (file !== undefined) {
				throw new Error(`Generated path "${file}" is also a directory of "${relativePath}"`);
			}

			directory = path.posix.dirname(directory);
		}
	}
}

function canonicalFiles(repoRoot: string, files: readonly GeneratedFile[]): GeneratedFile[] {
	const byPath = new Map<string, GeneratedFile>();

	for (const file of files) {
		const relativePath = canonicalRepoPath(repoRoot, file.relativePath);

		if (byPath.has(relativePath)) {
			throw new Error(`Duplicate generated path "${relativePath}"`);
		}

		byPath.set(relativePath, { contents: file.contents, relativePath });
	}

	assertNoPathConflicts([...byPath.keys()]);

	return [...byPath.values()].sort((left, right) => compareText(left.relativePath, right.relativePath));
}
