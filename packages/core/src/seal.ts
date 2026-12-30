import fs from "node:fs";

import { sha256 } from "./checksum.ts";
import type { Lockfile, SealedArtifact } from "./lockfile.ts";
import { readLockfile, writeLockfile } from "./lockfile.ts";
import { listLeftoverFiles } from "./owned-files.ts";
import { hasOwnershipMarker } from "./ownership-marker.ts";
import { describeSymlink, inspectRepoPath } from "./path-inspection.ts";
import { clearPendingReceipt, readPendingReceipt } from "./pending-receipt.ts";
import type { PlanInput } from "./planning.ts";
import { planGeneration } from "./planning.ts";
import type { SealAdmission, SealIntent } from "./seal-admission.ts";
import { admitSeal, receiptMatchesIntent } from "./seal-admission.ts";

export interface SealResult {
	admission: SealAdmission;
	lockfile: Lockfile;
}

export function formatSealResult(result: SealResult): string {
	return `Sealed ${result.lockfile.artifacts.length} artifacts in kiln.lock.\n`;
}

/**
 * Accepts the working tree as the generated state and records it in `kiln.lock`. The intent is
 * planned from scratch, never taken from the cache. What is recorded for each desired artifact is
 * the checksum of its bytes on disk, which may differ from what was emitted once a formatter ran.
 *
 * Refuses when the intent is not admissible, when a desired artifact is not on disk as a
 * generated regular file, or when a generated file that is no longer desired is still there.
 * A receipt is cleared once the intent it records is sealed.
 */
export function seal(input: PlanInput): SealResult {
	const plan = planGeneration(input);

	const intent: SealIntent = {
		artifacts: plan.files.map((file) => file.relativePath),
		generationFingerprint: plan.fingerprint,
		ownedRoots: plan.ownedRoots
	};

	const sealed = readLockfile(input.repoRoot);
	const pending = readPendingReceipt(input.repoRoot);
	const admission = admitSeal({ intent, pending, sealed });
	const artifacts = intent.artifacts.map((relativePath) => sealArtifact(input.repoRoot, relativePath));

	assertNoLeftovers(input.repoRoot, [...intent.ownedRoots, ...(sealed?.ownedRoots ?? [])], intent.artifacts);

	const lockfile = writeLockfile(input.repoRoot, {
		artifacts,
		generationFingerprint: intent.generationFingerprint,
		ownedRoots: intent.ownedRoots
	});

	if (pending !== undefined && receiptMatchesIntent(pending, intent)) {
		clearPendingReceipt(input.repoRoot);
	}

	return { admission, lockfile };
}

function assertNoLeftovers(repoRoot: string, searchedRoots: readonly string[], desiredPaths: readonly string[]): void {
	const [leftover] = listLeftoverFiles(repoRoot, searchedRoots, new Set(desiredPaths));

	if (leftover !== undefined) {
		throw new Error(
			`Cannot seal: "${leftover}" carries the ownership marker but is not part of the generation. Run "kiln generate" again, or remove the file if it is still there.`
		);
	}
}

function sealArtifact(repoRoot: string, relativePath: string): SealedArtifact {
	const inspection = inspectRepoPath(repoRoot, relativePath);

	if (inspection.status === "missing") {
		throw new Error(`Cannot seal: generated file "${relativePath}" is missing. Run "kiln generate" again.`);
	}

	if (inspection.status === "symlink") {
		throw new Error(`Cannot seal: ${describeSymlink(relativePath, inspection.at)}`);
	}

	if (inspection.status !== "file") {
		throw new Error(`Cannot seal: "${relativePath}" is not a regular file`);
	}

	const bytes = fs.readFileSync(inspection.absolutePath);

	if (!hasOwnershipMarker(bytes.toString("utf8"))) {
		throw new Error(`Cannot seal: "${relativePath}" no longer carries the ownership marker`);
	}

	return { checksum: sha256(bytes), path: relativePath };
}
