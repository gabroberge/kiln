import fs from "node:fs";

import { sha256 } from "./checksum.ts";
import type { Lockfile, SealedArtifact } from "./lockfile.ts";
import { readLockfile } from "./lockfile.ts";
import { listLeftoverFiles } from "./owned-files.ts";
import { hasOwnershipMarker } from "./ownership-marker.ts";
import { inspectRepoPath } from "./path-inspection.ts";
import type { PlanInput } from "./planning.ts";
import { planGeneration } from "./planning.ts";
import type { SealIntent } from "./seal-admission.ts";
import { sameMembers } from "./string-sets.ts";
import { compareText } from "./text-order.ts";

export interface ArtifactFinding {
	kind: ArtifactFindingKind;
	path: string;
}

/**
 * - `unsealed-artifact`: desired, but not in `kiln.lock`.
 * - `obsolete-artifact`: in `kiln.lock`, but no longer desired.
 * - `missing-file`, `not-a-file`, `unmarked-file`, `modified-file`: what is wrong on disk with a sealed artifact.
 * - `leftover-file`: a marked file under an owned root that is neither desired nor sealed.
 */
export type ArtifactFindingKind =
	| "leftover-file"
	| "missing-file"
	| "modified-file"
	| "not-a-file"
	| "obsolete-artifact"
	| "unmarked-file"
	| "unsealed-artifact";

export type CheckFinding = ArtifactFinding | StateFinding;

export interface CheckResult {
	findings: CheckFinding[];
	ok: boolean;
}

export interface SealedStateInput {
	intent: SealIntent;
	repoRoot: string;
	sealed: Lockfile | undefined;
}

/**
 * - `not-sealed`: there is no `kiln.lock`.
 * - `intent-changed`: the sealed fingerprint is not the current one.
 * - `owned-roots-changed`: the sealed owned roots are not the current ones.
 */
export interface StateFinding {
	kind: "intent-changed" | "not-sealed" | "owned-roots-changed";
}

const FINDING_MESSAGES: Readonly<Record<CheckFinding["kind"], string>> = {
	"intent-changed": "resources, plugins or templates changed since the last seal",
	"leftover-file": "generated file that is no longer part of the generation",
	"missing-file": "sealed file is missing",
	"modified-file": "sealed file was modified",
	"not-a-file": "sealed path is not a regular file",
	"not-sealed": "nothing is sealed yet: kiln.lock is missing",
	"obsolete-artifact": "sealed artifact is no longer generated",
	"owned-roots-changed": "owned output roots changed since the last seal",
	"unmarked-file": "sealed file no longer carries the ownership marker",
	"unsealed-artifact": "generated artifact is not sealed"
};

/**
 * Verifies that the working tree is what was sealed and that what was sealed is still what the
 * resources ask for. Read-only: the intent is planned from scratch, the cache and the receipt
 * are ignored. Problems with the tree are findings; a configuration, resource or lockfile that
 * cannot be read is an error.
 */
export function check(input: PlanInput): CheckResult {
	const plan = planGeneration(input);

	return checkSealedState({
		intent: {
			artifacts: plan.files.map((file) => file.relativePath),
			generationFingerprint: plan.fingerprint,
			ownedRoots: plan.ownedRoots
		},
		repoRoot: input.repoRoot,
		sealed: readLockfile(input.repoRoot)
	});
}

/**
 * Compares an intent with a lockfile and the lockfile with the disk. Findings come in a fixed
 * order: state, then unsealed artifacts, then sealed artifacts in path order, then leftovers.
 */
export function checkSealedState(input: SealedStateInput): CheckResult {
	const { intent, repoRoot, sealed } = input;

	if (sealed === undefined) {
		return { findings: [{ kind: "not-sealed" }], ok: false };
	}

	const desired = new Set(intent.artifacts);
	const sealedPaths = new Set(sealed.artifacts.map((artifact) => artifact.path));
	const findings: CheckFinding[] = [];

	if (sealed.generationFingerprint !== intent.generationFingerprint) {
		findings.push({ kind: "intent-changed" });
	}

	if (!sameMembers(sealed.ownedRoots, intent.ownedRoots)) {
		findings.push({ kind: "owned-roots-changed" });
	}

	for (const path of [...desired].sort(compareText)) {
		if (!sealedPaths.has(path)) {
			findings.push({ kind: "unsealed-artifact", path });
		}
	}

	for (const artifact of sealed.artifacts) {
		if (!desired.has(artifact.path)) {
			findings.push({ kind: "obsolete-artifact", path: artifact.path });
		}

		const kind = diskFindingOf(repoRoot, artifact);

		if (kind !== undefined) {
			findings.push({ kind, path: artifact.path });
		}
	}

	const searchedRoots = [...intent.ownedRoots, ...sealed.ownedRoots];

	for (const path of listLeftoverFiles(repoRoot, searchedRoots, new Set([...desired, ...sealedPaths]))) {
		findings.push({ kind: "leftover-file", path });
	}

	return { findings, ok: findings.length === 0 };
}

export function formatCheckResult(result: CheckResult): string {
	if (result.ok) {
		return "Check passed: the working tree matches kiln.lock.\n";
	}

	const lines = result.findings.map((finding) => `  ${formatFinding(finding)}`);

	return `Check failed:\n\n${lines.join("\n")}\n`;
}

function diskFindingOf(repoRoot: string, artifact: SealedArtifact): ArtifactFindingKind | undefined {
	const inspection = inspectRepoPath(repoRoot, artifact.path);

	if (inspection.status === "missing") {
		return "missing-file";
	}

	if (inspection.status !== "file") {
		return "not-a-file";
	}

	const bytes = fs.readFileSync(inspection.absolutePath);

	if (!hasOwnershipMarker(bytes.toString("utf8"))) {
		return "unmarked-file";
	}

	if (sha256(bytes) !== artifact.checksum) {
		return "modified-file";
	}

	return undefined;
}

function formatFinding(finding: CheckFinding): string {
	const message = FINDING_MESSAGES[finding.kind];

	if ("path" in finding) {
		return `${finding.path}: ${message}`;
	}

	return message;
}
