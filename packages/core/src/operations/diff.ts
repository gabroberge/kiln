import type { PlanInput } from "../planning/index.ts";
import { planWorkspaceGeneration } from "../planning/index.ts";
import { readRecordedArtifacts } from "../sealed-state/index.ts";
import type { ArtifactChange } from "./reconciliation.ts";
import { pendingMutations, reconcile } from "./reconciliation.ts";

export interface DiffResult {
	changes: ArtifactChange[];
}

/**
 * Previews `generate`: the same plan and the same reconciliation, with nothing applied. The
 * output tree, the receipt and `kiln.lock` are left untouched.
 */
export function diff(input: PlanInput): DiffResult {
	const plan = planWorkspaceGeneration(input);
	const recorded = readRecordedArtifacts(input.repoRoot);

	return { changes: reconcile({ desired: plan, recorded, repoRoot: input.repoRoot }) };
}

export function formatDiffResult(result: DiffResult): string {
	const mutations = pendingMutations(result.changes);

	if (mutations.length === 0) {
		return "No changes: the working tree is up to date.\n";
	}

	const lines = mutations.map((mutation) => `  ${mutation.kind}  ${mutation.relativePath}`);

	return `Changes to generate:\n\n${lines.join("\n")}\n`;
}
