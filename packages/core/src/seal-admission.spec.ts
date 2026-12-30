import { describe, expect, it } from "vitest";

import type { Lockfile } from "./lockfile.ts";
import type { PendingReceipt } from "./pending-receipt.ts";
import type { SealIntent } from "./seal-admission.ts";
import { admitSeal, receiptMatchesIntent } from "./seal-admission.ts";

const CURRENT = "c".repeat(64);
const PREVIOUS = "9".repeat(64);

const INTERRUPTED = "the last generation was interrupted while applying its changes";
const NOT_APPLIED = "no generation was applied for the current intent";
const MISMATCH = "the last applied generation does not match the current intent";

const intent: SealIntent = {
	artifacts: ["notes/author.md", "notes/book.md"],
	generationFingerprint: CURRENT,
	ownedRoots: ["notes"]
};

function lockfile(generationFingerprint: string): Lockfile {
	return { artifacts: [], generationFingerprint, ownedRoots: ["notes"], version: 1 };
}

function receipt(overrides: Partial<PendingReceipt> = {}): PendingReceipt {
	return { ...intent, phase: "applied", version: 1, ...overrides };
}

const SEALED: Readonly<Record<string, Lockfile | undefined>> = {
	"another intent": lockfile(PREVIOUS),
	nothing: undefined,
	"this intent": lockfile(CURRENT)
};

const PENDING: Readonly<Record<string, PendingReceipt | undefined>> = {
	"applied for another intent": receipt({ generationFingerprint: PREVIOUS }),
	"applied for this intent": receipt(),
	"applying another intent": receipt({ generationFingerprint: PREVIOUS, phase: "applying" }),
	"applying this intent": receipt({ phase: "applying" }),
	none: undefined
};

describe("seal admission", () => {
	describe(admitSeal, () => {
		it.each([
			["nothing", "applied for this intent", "first-seal"],
			["this intent", "none", "unchanged-intent"],
			["this intent", "applied for this intent", "unchanged-intent"],
			["this intent", "applied for another intent", "unchanged-intent"],
			["another intent", "applied for this intent", "advancing-intent"]
		])("with %s sealed and a receipt %s, admits as %s", (sealed, pending, admission) => {
			expect.assertions(1);

			expect(admitSeal({ intent, pending: PENDING[pending], sealed: SEALED[sealed] })).toBe(admission);
		});

		it.each([
			["nothing", "none", NOT_APPLIED],
			["nothing", "applied for another intent", MISMATCH],
			["nothing", "applying this intent", INTERRUPTED],
			["nothing", "applying another intent", INTERRUPTED],
			["this intent", "applying this intent", INTERRUPTED],
			["this intent", "applying another intent", INTERRUPTED],
			["another intent", "none", NOT_APPLIED],
			["another intent", "applied for another intent", MISMATCH],
			["another intent", "applying this intent", INTERRUPTED],
			["another intent", "applying another intent", INTERRUPTED]
		])("with %s sealed and a receipt %s, refuses", (sealed, pending, reason) => {
			expect.assertions(1);

			expect(() => admitSeal({ intent, pending: PENDING[pending], sealed: SEALED[sealed] })).toThrow(
				`Cannot seal: ${reason}`
			);
		});
	});

	describe(receiptMatchesIntent, () => {
		it("matches whatever the order of paths", () => {
			expect.assertions(1);

			const shuffled = receipt({ artifacts: ["notes/book.md", "notes/author.md"] });

			expect(receiptMatchesIntent(shuffled, intent)).toBe(true);
		});

		it.each<[string, Partial<PendingReceipt>]>([
			["another fingerprint", { generationFingerprint: PREVIOUS }],
			["a missing artifact", { artifacts: ["notes/book.md"] }],
			["an extra artifact", { artifacts: [...intent.artifacts, "notes/loan.md"] }],
			["another artifact", { artifacts: ["notes/author.md", "notes/loan.md"] }],
			["other owned roots", { ownedRoots: ["notes", "docs"] }]
		])("does not match a receipt with %s", (_label, overrides) => {
			expect.assertions(1);

			expect(receiptMatchesIntent(receipt(overrides), intent)).toBe(false);
		});
	});
});
