import type { Type } from "arktype";
import { type } from "arktype";
import fs from "node:fs";

import { writeMetadataFile } from "./atomic-write.ts";
import { assertSha256Hex } from "./checksum.ts";
import { inspectRepoPath } from "./path-inspection.ts";
import { parsePersistedDocument, readJsonDocument } from "./persisted-document.ts";
import { assertWithinOwnedRoots, canonicalRepoPathList } from "./repo-path.ts";

/** Repository-relative path of the receipt. It is local state and is not meant to be committed. */
export const PENDING_RECEIPT_PATH = ".kiln/pending.json";

/**
 * `applying` is written before the first mutation of a generation and `applied` after the last,
 * so a receipt still `applying` means the working tree may be half-written.
 */
export type PendingPhase = "applied" | "applying";

/** What the last `generate` that changed the working tree intended, and how far it got. */
export interface PendingReceipt extends PendingReceiptContent {
	version: 1;
}

export interface PendingReceiptContent {
	/** Repository-relative paths of the desired artifacts. */
	artifacts: readonly string[];
	generationFingerprint: string;
	ownedRoots: readonly string[];
	phase: PendingPhase;
}

const PENDING_RECEIPT_VERSION = 1;

const pendingReceiptType: Type<PendingReceipt> = type({
	"+": "reject",
	artifacts: "string[]",
	generationFingerprint: "string",
	ownedRoots: "string[]",
	phase: "'applied' | 'applying'",
	version: "1"
});

export function clearPendingReceipt(repoRoot: string): void {
	const inspection = inspectRepoPath(repoRoot, PENDING_RECEIPT_PATH);

	if (inspection.status === "file") {
		fs.unlinkSync(inspection.absolutePath);
	}
}

/**
 * Checks a receipt document: no unknown key, a well-formed fingerprint, canonical paths confined
 * to the repository, every artifact inside an owned root. `origin` names the document in errors.
 */
export function parsePendingReceipt(
	raw: unknown,
	repoRoot: string,
	origin: string = PENDING_RECEIPT_PATH
): PendingReceipt {
	const document = parsePersistedDocument(pendingReceiptType, raw, PENDING_RECEIPT_VERSION, origin);
	const ownedRoots = canonicalRepoPathList(repoRoot, document.ownedRoots, `${origin}: ownedRoots`, "collapse");
	const artifacts = canonicalRepoPathList(repoRoot, document.artifacts, `${origin}: artifacts`, "reject");

	assertWithinOwnedRoots(artifacts, ownedRoots, `${origin}: artifact`);

	return {
		artifacts,
		generationFingerprint: assertSha256Hex(document.generationFingerprint, `${origin}: generationFingerprint`),
		ownedRoots,
		phase: document.phase,
		version: PENDING_RECEIPT_VERSION
	};
}

/** The receipt on disk, or `undefined` when there is none. A receipt that cannot be trusted is an error. */
export function readPendingReceipt(repoRoot: string): PendingReceipt | undefined {
	const raw = readJsonDocument(repoRoot, PENDING_RECEIPT_PATH);

	if (raw === undefined) {
		return undefined;
	}

	return parsePendingReceipt(raw, repoRoot);
}

/** Writes the receipt in its parsed form: keys and paths in a fixed order, whatever order `content` has. */
export function writePendingReceipt(repoRoot: string, content: PendingReceiptContent): void {
	const receipt = parsePendingReceipt({ ...content, version: PENDING_RECEIPT_VERSION }, repoRoot);

	writeMetadataFile(repoRoot, PENDING_RECEIPT_PATH, `${JSON.stringify(receipt, undefined, "\t")}\n`);
}
