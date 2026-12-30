import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "../testing/temporary-directory.ts";
import type { PendingReceiptContent } from "./pending-receipt.ts";
import {
	clearPendingReceipt,
	parsePendingReceipt,
	PENDING_RECEIPT_PATH,
	readPendingReceipt,
	writePendingReceipt
} from "./pending-receipt.ts";

const FINGERPRINT = "f".repeat(64);

function content(overrides: Partial<PendingReceiptContent> = {}): PendingReceiptContent {
	return {
		artifacts: ["notes/author.md", "notes/book.md"],
		generationFingerprint: FINGERPRINT,
		ownedRoots: ["notes"],
		phase: "applied",
		...overrides
	};
}

function document(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
	return { ...content(), version: 1, ...overrides };
}

describe("pending receipt", () => {
	let repo: string;

	beforeEach(() => {
		repo = createTemporaryDirectory();
	});

	afterEach(() => {
		removeTemporaryDirectory(repo);
	});

	describe(parsePendingReceipt, () => {
		it("returns the receipt with canonical, sorted paths", () => {
			expect.assertions(1);

			const raw = document({
				artifacts: ["notes/book.md", "./notes/author.md"],
				ownedRoots: ["notes", "notes/"]
			});

			expect(parsePendingReceipt(raw, repo)).toStrictEqual({ ...content(), version: 1 });
		});

		it.each([
			["an unsupported version", { version: 2 }, ".kiln/pending.json: unsupported version 2, expected 1"],
			["an unknown key", { extra: true }, ".kiln/pending.json: extra must be removed"],
			["a missing phase", { phase: undefined }, ".kiln/pending.json: phase must be"],
			["an unknown phase", { phase: "started" }, ".kiln/pending.json: phase must be"],
			[
				"a malformed fingerprint",
				{ generationFingerprint: "abc" },
				".kiln/pending.json: generationFingerprint: expected a SHA-256 hex digest"
			],
			[
				"an artifact that leaves the repository",
				{ artifacts: ["../book.md"] },
				'.kiln/pending.json: artifacts: Generated path "../book.md" escapes the repository root'
			],
			[
				"an owned root that leaves the repository",
				{ ownedRoots: ["/etc"] },
				'.kiln/pending.json: ownedRoots: Generated path "/etc" must be relative to the repository root'
			],
			[
				"an artifact listed twice",
				{ artifacts: ["notes/book.md", "notes/./book.md"] },
				'.kiln/pending.json: artifacts: duplicate path "notes/book.md"'
			],
			[
				"an artifact outside the owned roots",
				{ artifacts: ["docs/book.md"] },
				'.kiln/pending.json: artifact "docs/book.md" is outside Kiln-owned output roots'
			]
		])("rejects %s", (_label, overrides, message) => {
			expect.assertions(1);

			expect(() => parsePendingReceipt(document(overrides), repo)).toThrow(message);
		});

		it("rejects a document that is not an object", () => {
			expect.assertions(1);

			expect(() => parsePendingReceipt("applied", repo)).toThrow(".kiln/pending.json: must be an object");
		});
	});

	describe(writePendingReceipt, () => {
		it("writes the same bytes whatever the order of the paths", () => {
			expect.assertions(1);

			writePendingReceipt(repo, content());

			const first = fs.readFileSync(path.join(repo, PENDING_RECEIPT_PATH), "utf8");

			writePendingReceipt(repo, content({ artifacts: ["notes/book.md", "notes/author.md"] }));

			expect(fs.readFileSync(path.join(repo, PENDING_RECEIPT_PATH), "utf8")).toBe(first);
		});

		it("writes indented JSON ending with a line feed", () => {
			expect.assertions(1);

			writePendingReceipt(repo, content({ artifacts: [], phase: "applying" }));

			expect(fs.readFileSync(path.join(repo, PENDING_RECEIPT_PATH), "utf8")).toBe(
				[
					"{",
					'\t"artifacts": [],',
					`\t"generationFingerprint": "${FINGERPRINT}",`,
					'\t"ownedRoots": [',
					'\t\t"notes"',
					"\t],",
					'\t"phase": "applying",',
					'\t"version": 1',
					"}",
					""
				].join("\n")
			);
		});

		it("refuses to write a receipt that would not be read back", () => {
			expect.assertions(2);

			expect(() => {
				writePendingReceipt(repo, content({ generationFingerprint: "abc" }));
			}).toThrow("expected a SHA-256 hex digest");
			expect(fs.existsSync(path.join(repo, ".kiln"))).toBe(false);
		});

		it("does not write through a symlinked metadata directory", () => {
			expect.assertions(2);

			fs.mkdirSync(path.join(repo, "elsewhere"));
			fs.symlinkSync(path.join(repo, "elsewhere"), path.join(repo, ".kiln"));

			expect(() => {
				writePendingReceipt(repo, content());
			}).toThrow("symbolic link");
			expect(fs.readdirSync(path.join(repo, "elsewhere"))).toStrictEqual([]);
		});
	});

	describe(readPendingReceipt, () => {
		it("returns nothing when there is no receipt", () => {
			expect.assertions(1);

			expect(readPendingReceipt(repo)).toBeUndefined();
		});

		it("returns the receipt that was written", () => {
			expect.assertions(1);

			writePendingReceipt(repo, content({ phase: "applying" }));

			expect(readPendingReceipt(repo)).toStrictEqual({ ...content({ phase: "applying" }), version: 1 });
		});

		it("fails on a receipt that is not JSON", () => {
			expect.assertions(1);

			writeFiles(repo, { [PENDING_RECEIPT_PATH]: "{" });

			expect(() => readPendingReceipt(repo)).toThrow(".kiln/pending.json: invalid JSON");
		});

		it("fails on a receipt that is a symlink", () => {
			expect.assertions(1);

			writeFiles(repo, { ".kiln/keep": "", "elsewhere.json": JSON.stringify(document()) });
			fs.symlinkSync(path.join(repo, "elsewhere.json"), path.join(repo, PENDING_RECEIPT_PATH));

			expect(() => readPendingReceipt(repo)).toThrow(
				'.kiln/pending.json: ".kiln/pending.json" is a symbolic link'
			);
		});

		it("fails on a receipt that is a directory", () => {
			expect.assertions(1);

			writeFiles(repo, { ".kiln/pending.json/keep": "" });

			expect(() => readPendingReceipt(repo)).toThrow(".kiln/pending.json: not a regular file");
		});
	});

	describe(clearPendingReceipt, () => {
		it("removes the receipt", () => {
			expect.assertions(1);

			writePendingReceipt(repo, content());
			clearPendingReceipt(repo);

			expect(readPendingReceipt(repo)).toBeUndefined();
		});

		it("does nothing when there is no receipt", () => {
			expect.assertions(1);

			expect(() => {
				clearPendingReceipt(repo);
			}).not.toThrow();
		});
	});
});
