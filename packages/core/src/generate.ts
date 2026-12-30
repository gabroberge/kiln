import { writePendingReceipt } from "./pending-receipt.ts";
import type { PlanInput } from "./planning.ts";
import { planWorkspaceGeneration } from "./planning.ts";
import type { ArtifactChange, ArtifactMutation } from "./reconciliation.ts";
import { applyChanges, pendingMutations, reconcile } from "./reconciliation.ts";
import { readRecordedArtifacts } from "./recorded-artifacts.ts";

export interface GenerateResult {
	changes: ArtifactChange[];
}

const MUTATION_LABELS: readonly (readonly [ArtifactMutation["kind"], string])[] = [
	["create", "created"],
	["update", "updated"],
	["delete", "deleted"]
];

export function formatGenerateResult(result: GenerateResult): string {
	const mutations = pendingMutations(result.changes);

	const counts = MUTATION_LABELS.map(([kind, label]) => ({
		count: mutations.filter((mutation) => mutation.kind === kind).length,
		label
	})).filter(({ count }) => count > 0);

	if (counts.length === 0) {
		return "Nothing to generate: the working tree is up to date.\n";
	}

	return `Generated: ${counts.map(({ count, label }) => `${count} ${label}`).join(", ")}.\n`;
}

/**
 * Brings the working tree to the desired state. The receipt is written as `applying` before the
 * first mutation and as `applied` after the last, including when nothing had to change, so that
 * a seal can tell a completed generation from an interrupted one. A plan or a reconciliation
 * that fails leaves the previous receipt as it was. Never writes `kiln.lock`.
 */
export function generate(input: PlanInput): GenerateResult {
	const plan = planWorkspaceGeneration(input);
	const recorded = readRecordedArtifacts(input.repoRoot);
	const changes = reconcile({ desired: plan, recorded, repoRoot: input.repoRoot });
	const artifacts = plan.files.map((file) => file.relativePath);

	// Until every change is applied, the receipt keeps what was on record too: a run that is
	// interrupted must not lose track of the files it had yet to delete.
	writePendingReceipt(input.repoRoot, {
		artifacts: [...new Set([...artifacts, ...recorded.paths])],
		generationFingerprint: plan.fingerprint,
		ownedRoots: [...new Set([...plan.ownedRoots, ...recorded.ownedRoots])],
		phase: "applying"
	});

	applyChanges({
		changes,
		ownedRoots: plan.ownedRoots,
		recordedOwnedRoots: recorded.ownedRoots,
		repoRoot: input.repoRoot
	});

	writePendingReceipt(input.repoRoot, {
		artifacts,
		generationFingerprint: plan.fingerprint,
		ownedRoots: plan.ownedRoots,
		phase: "applied"
	});

	return { changes };
}
