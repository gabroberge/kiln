import { readLockfile } from "./lockfile.ts";
import { readPendingReceipt } from "./pending-receipt.ts";

/**
 * What Kiln has on record as generated: the artifacts of the sealed state and of the last
 * generation, sealed or not. A file is deleted only if it is on this record.
 */
export interface RecordedArtifacts {
	/** Roots the recorded paths were generated under. */
	ownedRoots: string[];
	paths: string[];
}

/** Reads the record from `kiln.lock` and the receipt. Either may be absent; neither may be unreadable. */
export function readRecordedArtifacts(repoRoot: string): RecordedArtifacts {
	const sealed = readLockfile(repoRoot);
	const pending = readPendingReceipt(repoRoot);

	return {
		ownedRoots: [...new Set([...(sealed?.ownedRoots ?? []), ...(pending?.ownedRoots ?? [])])],
		paths: [
			...new Set([...(sealed?.artifacts ?? []).map((artifact) => artifact.path), ...(pending?.artifacts ?? [])])
		]
	};
}
