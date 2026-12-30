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

function canonicalFiles(repoRoot: string, files: readonly GeneratedFile[]): GeneratedFile[] {
	const byPath = new Map<string, GeneratedFile>();

	for (const file of files) {
		const relativePath = canonicalRepoPath(repoRoot, file.relativePath);

		if (byPath.has(relativePath)) {
			throw new Error(`Duplicate generated path "${relativePath}"`);
		}

		byPath.set(relativePath, { contents: file.contents, relativePath });
	}

	return [...byPath.values()].sort((left, right) => compareText(left.relativePath, right.relativePath));
}
