import { sameMembers } from "../shared/index.ts";
import type { Lockfile } from "./lockfile.ts";
import type { PendingReceipt } from "./pending-receipt.ts";

/**
 * - `first-seal`: nothing was sealed yet.
 * - `unchanged-intent`: the sealed fingerprint is the current one; only disk bytes may differ.
 * - `advancing-intent`: the sealed fingerprint is replaced by the current one.
 */
export type SealAdmission = "advancing-intent" | "first-seal" | "unchanged-intent";

export interface SealAdmissionInput {
	intent: SealIntent;
	pending: PendingReceipt | undefined;
	sealed: Lockfile | undefined;
}

/** What a seal is about to record, as planned from scratch. */
export interface SealIntent {
	artifacts: readonly string[];
	generationFingerprint: string;
	ownedRoots: readonly string[];
}

/**
 * Decides whether the current intent may be sealed. Sealing records disk bytes as accepted, so
 * a new intent is accepted only on proof that a generation for exactly that intent ran to
 * completion: a matching `applied` receipt. Resealing an unchanged intent needs no receipt,
 * which is what lets a formatter run between `generate` and `seal`; but a receipt for another
 * intent means the tree was generated for something else since, and refuses it.
 *
 * A receipt still `applying` refuses every seal: the tree may be half-written.
 */
export function admitSeal(input: SealAdmissionInput): SealAdmission {
	if (input.pending?.phase === "applying") {
		throw new Error(
			'Cannot seal: the last generation was interrupted while applying its changes. Run "kiln generate" again.'
		);
	}

	if (input.sealed === undefined) {
		requireMatchingReceipt(input.pending, input.intent);

		return "first-seal";
	}

	if (input.sealed.generationFingerprint === input.intent.generationFingerprint) {
		if (input.pending !== undefined) {
			requireReceiptFor(input.pending, input.intent);
		}

		return "unchanged-intent";
	}

	requireMatchingReceipt(input.pending, input.intent);

	return "advancing-intent";
}

/** True when the receipt records exactly this intent: same fingerprint, artifact paths and owned roots. */
export function receiptMatchesIntent(pending: PendingReceipt, intent: SealIntent): boolean {
	return (
		pending.generationFingerprint === intent.generationFingerprint &&
		sameMembers(pending.artifacts, intent.artifacts) &&
		sameMembers(pending.ownedRoots, intent.ownedRoots)
	);
}

function requireMatchingReceipt(pending: PendingReceipt | undefined, intent: SealIntent): void {
	if (pending === undefined) {
		throw new Error('Cannot seal: no generation was applied for the current intent. Run "kiln generate" first.');
	}

	requireReceiptFor(pending, intent);
}

function requireReceiptFor(pending: PendingReceipt, intent: SealIntent): void {
	if (!receiptMatchesIntent(pending, intent)) {
		throw new Error(
			'Cannot seal: the last applied generation does not match the current intent. Run "kiln generate" again.'
		);
	}
}
