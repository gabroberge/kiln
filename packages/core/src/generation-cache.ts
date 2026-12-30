import type { Type } from "arktype";
import { type } from "arktype";

import { KILN_METADATA_DIRECTORY, writeMetadataFile } from "./atomic-write.ts";
import { assertSha256Hex } from "./checksum.ts";
import type { DesiredState } from "./desired-state.ts";
import { admitDesiredState } from "./desired-state.ts";
import { readRepoTextFile } from "./path-inspection.ts";
import type { GeneratedFile } from "./plugin.ts";

interface CacheEntry {
	desired: GeneratedFile[];
	key: string;
	ownedRoots: string[];
	version: 1;
}

const cacheEntryType: Type<CacheEntry> = type({
	"+": "reject",
	desired: type({ "+": "reject", contents: "string", relativePath: "string" }).array(),
	key: "string",
	ownedRoots: "string[]",
	version: "1"
});

/** Repository-relative path of the cache entry for a generation input key. */
export function generationCachePath(key: string): string {
	return `${KILN_METADATA_DIRECTORY}/cache/${assertSha256Hex(key, "Generation cache key")}.json`;
}

/**
 * Returns the desired state cached for `key`, admitted like a freshly planned one. The cache is
 * an optimization and never a source of truth: an entry that is absent, unreadable, malformed,
 * stored under another key or not admissible is a miss, and the state is computed again.
 */
export function readGenerationCache(repoRoot: string, key: string): DesiredState | undefined {
	try {
		const text = readRepoTextFile(repoRoot, generationCachePath(key));

		if (text === undefined) {
			return undefined;
		}

		const entry = cacheEntryType(JSON.parse(text));

		if (entry instanceof type.errors || entry.key !== key) {
			return undefined;
		}

		return admitDesiredState(repoRoot, { files: entry.desired, ownedRoots: entry.ownedRoots });
	} catch {
		return undefined;
	}
}

/** Stores a desired state under `key`. A failure to store it is ignored: generation never depends on the cache. */
export function writeGenerationCache(repoRoot: string, key: string, state: DesiredState): void {
	const entry: CacheEntry = { desired: state.files, key, ownedRoots: state.ownedRoots, version: 1 };

	try {
		writeMetadataFile(repoRoot, generationCachePath(key), `${JSON.stringify(entry, undefined, "\t")}\n`);
	} catch {
		return;
	}
}
