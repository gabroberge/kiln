import type { Type } from "arktype";
import { type } from "arktype";
import path from "node:path";

import { writeFileAtomic } from "./atomic-write.ts";
import { assertSha256Hex } from "./checksum.ts";
import { parsePersistedDocument, readJsonDocument } from "./persisted-document.ts";
import { assertWithinOwnedRoots, canonicalRepoPathFrom, canonicalRepoPathList } from "./repo-path.ts";
import { compareText } from "./text-order.ts";

/** Repository-relative path of the lockfile. It is committed with the generated files it seals. */
export const KILN_LOCK_PATH = "kiln.lock";

/** The sealed state: the intent that was accepted and the bytes that were on disk when it was. */
export interface Lockfile extends LockfileContent {
	version: 1;
}

export interface LockfileContent {
	artifacts: readonly SealedArtifact[];
	generationFingerprint: string;
	ownedRoots: readonly string[];
}

export interface SealedArtifact {
	/** SHA-256 of the file's bytes on disk at seal time, not of what generation emitted. */
	checksum: string;
	path: string;
}

const LOCKFILE_VERSION = 1;

const lockfileType: Type<Lockfile> = type({
	"+": "reject",
	artifacts: type({ "+": "reject", checksum: "string", path: "string" }).array(),
	generationFingerprint: "string",
	ownedRoots: "string[]",
	version: "1"
});

/**
 * Checks a lockfile document: no unknown key, well-formed digests, canonical paths confined to
 * the repository, every artifact listed once and inside an owned root. `origin` names the
 * document in errors.
 */
export function parseLockfile(raw: unknown, repoRoot: string, origin: string = KILN_LOCK_PATH): Lockfile {
	const document = parsePersistedDocument(lockfileType, raw, LOCKFILE_VERSION, origin);
	const ownedRoots = canonicalRepoPathList(repoRoot, document.ownedRoots, `${origin}: ownedRoots`, "collapse");
	const artifacts = canonicalArtifacts(repoRoot, document.artifacts, origin);

	assertWithinOwnedRoots(
		artifacts.map((artifact) => artifact.path),
		ownedRoots,
		`${origin}: artifact`
	);

	return {
		artifacts,
		generationFingerprint: assertSha256Hex(document.generationFingerprint, `${origin}: generationFingerprint`),
		ownedRoots,
		version: LOCKFILE_VERSION
	};
}

/** The lockfile on disk, or `undefined` when nothing was sealed yet. A lockfile that cannot be trusted is an error. */
export function readLockfile(repoRoot: string): Lockfile | undefined {
	const raw = readJsonDocument(repoRoot, KILN_LOCK_PATH);

	if (raw === undefined) {
		return undefined;
	}

	return parseLockfile(raw, repoRoot);
}

/**
 * Writes the lockfile in its parsed form, which it returns: keys and paths in a fixed order,
 * whatever order `content` has.
 */
export function writeLockfile(repoRoot: string, content: LockfileContent): Lockfile {
	const lockfile = parseLockfile({ ...content, version: LOCKFILE_VERSION }, repoRoot);

	writeFileAtomic(path.join(repoRoot, KILN_LOCK_PATH), `${JSON.stringify(lockfile, undefined, "\t")}\n`);

	return lockfile;
}

function canonicalArtifacts(repoRoot: string, artifacts: readonly SealedArtifact[], origin: string): SealedArtifact[] {
	const byPath = new Map<string, SealedArtifact>();

	for (const artifact of artifacts) {
		const artifactPath = canonicalRepoPathFrom(repoRoot, artifact.path, `${origin}: artifacts`);

		if (byPath.has(artifactPath)) {
			throw new Error(`${origin}: artifacts: duplicate path "${artifactPath}"`);
		}

		byPath.set(artifactPath, {
			checksum: assertSha256Hex(artifact.checksum, `${origin}: artifacts["${artifactPath}"].checksum`),
			path: artifactPath
		});
	}

	return [...byPath.values()].sort((left, right) => compareText(left.path, right.path));
}
