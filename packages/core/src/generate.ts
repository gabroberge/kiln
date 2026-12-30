import { readLockfile } from "./lockfile.ts";
import type { PendingReceiptContent } from "./pending-receipt.ts";
import { writePendingReceipt } from "./pending-receipt.ts";
import type { PlanInput } from "./planning.ts";
import { planWorkspaceGeneration } from "./planning.ts";
import type { ArtifactChange, ArtifactMutation } from "./reconciliation.ts";
import { applyChanges, pendingMutations, reconcile } from "./reconciliation.ts";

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
	const sealedOwnedRoots = readLockfile(input.repoRoot)?.ownedRoots ?? [];
	const changes = reconcile({ desired: plan, repoRoot: input.repoRoot, sealedOwnedRoots });

	const receipt: Omit<PendingReceiptContent, "phase"> = {
		artifacts: plan.files.map((file) => file.relativePath),
		generationFingerprint: plan.fingerprint,
		ownedRoots: plan.ownedRoots
	};

	writePendingReceipt(input.repoRoot, { ...receipt, phase: "applying" });
	applyChanges({ changes, ownedRoots: plan.ownedRoots, repoRoot: input.repoRoot, sealedOwnedRoots });
	writePendingReceipt(input.repoRoot, { ...receipt, phase: "applied" });

	return { changes };
}
