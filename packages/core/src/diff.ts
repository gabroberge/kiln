import { readLockfile } from "./lockfile.ts";
import type { PlanInput } from "./planning.ts";
import { planWorkspaceGeneration } from "./planning.ts";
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
	const sealedOwnedRoots = readLockfile(input.repoRoot)?.ownedRoots ?? [];

	return { changes: reconcile({ desired: plan, repoRoot: input.repoRoot, sealedOwnedRoots }) };
}

export function formatDiffResult(result: DiffResult): string {
	const mutations = pendingMutations(result.changes);

	if (mutations.length === 0) {
		return "No changes: the working tree is up to date.\n";
	}

	const lines = mutations.map((mutation) => `  ${mutation.kind}  ${mutation.relativePath}`);

	return `Changes to generate:\n\n${lines.join("\n")}\n`;
}
