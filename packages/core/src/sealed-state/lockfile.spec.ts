import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "../testing/temporary-directory.ts";
import type { LockfileContent } from "./lockfile.ts";
import { KILN_LOCK_PATH, parseLockfile, readLockfile, writeLockfile } from "./lockfile.ts";

const FINGERPRINT = "f".repeat(64);
const AUTHOR = { checksum: "a".repeat(64), path: "notes/author.md" };
const BOOK = { checksum: "b".repeat(64), path: "notes/book.md" };

function content(overrides: Partial<LockfileContent> = {}): LockfileContent {
	return { artifacts: [AUTHOR, BOOK], generationFingerprint: FINGERPRINT, ownedRoots: ["notes"], ...overrides };
}

function document(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
	return { ...content(), version: 1, ...overrides };
}

describe("lockfile", () => {
	let repo: string;

	beforeEach(() => {
		repo = createTemporaryDirectory();
	});

	afterEach(() => {
		removeTemporaryDirectory(repo);
	});

	describe(parseLockfile, () => {
		it("returns the lockfile with canonical paths, artifacts in path order", () => {
			expect.assertions(1);

			const raw = document({
				artifacts: [BOOK, { ...AUTHOR, path: "./notes/author.md" }],
				ownedRoots: ["notes/", "notes"]
			});

			expect(parseLockfile(raw, repo)).toStrictEqual({ ...content(), version: 1 });
		});

		it("accepts a lockfile that seals nothing", () => {
			expect.assertions(1);

			expect(parseLockfile(document({ artifacts: [], ownedRoots: [] }), repo).artifacts).toStrictEqual([]);
		});

		it.each([
			["an unsupported version", { version: 2 }, "kiln.lock: unsupported version 2, expected 1"],
			["an unknown key", { contents: {} }, "kiln.lock: contents must be removed"],
			[
				"an unknown artifact key",
				{ artifacts: [{ ...BOOK, contents: "# Book" }] },
				"kiln.lock: artifacts[0].contents must be removed"
			],
			["missing owned roots", { ownedRoots: undefined }, "kiln.lock: ownedRoots must be"],
			[
				"a malformed fingerprint",
				{ generationFingerprint: "F".repeat(64) },
				"kiln.lock: generationFingerprint: expected a SHA-256 hex digest"
			],
			[
				"a malformed checksum",
				{ artifacts: [{ ...BOOK, checksum: "abc" }] },
				'kiln.lock: artifacts["notes/book.md"].checksum: expected a SHA-256 hex digest'
			],
			[
				"an artifact that leaves the repository",
				{ artifacts: [{ ...BOOK, path: "notes/../../book.md" }] },
				'kiln.lock: artifacts: Generated path "notes/../../book.md" escapes the repository root'
			],
			[
				"an owned root that leaves the repository",
				{ ownedRoots: [".."] },
				'kiln.lock: ownedRoots: Generated path ".." escapes the repository root'
			],
			[
				"an artifact listed twice",
				{ artifacts: [BOOK, { ...BOOK, path: "notes/./book.md" }] },
				'kiln.lock: artifacts: duplicate path "notes/book.md"'
			],
			[
				"an artifact outside the owned roots",
				{ ownedRoots: ["docs"] },
				'kiln.lock: artifact "notes/author.md" is outside Kiln-owned output roots'
			]
		])("rejects %s", (_label, overrides, message) => {
			expect.assertions(1);

			expect(() => parseLockfile(document(overrides), repo)).toThrow(message);
		});

		it("names the given origin in errors", () => {
			expect.assertions(1);

			expect(() => parseLockfile(document({ version: 3 }), repo, "HEAD:kiln.lock")).toThrow(
				"HEAD:kiln.lock: unsupported version 3, expected 1"
			);
		});
	});

	describe(writeLockfile, () => {
		it("writes the same bytes whatever the order of artifacts and roots", () => {
			expect.assertions(1);

			writeLockfile(repo, content({ ownedRoots: ["docs", "notes"] }));

			const first = fs.readFileSync(path.join(repo, KILN_LOCK_PATH), "utf8");

			writeLockfile(repo, content({ artifacts: [BOOK, AUTHOR], ownedRoots: ["notes", "docs"] }));

			expect(fs.readFileSync(path.join(repo, KILN_LOCK_PATH), "utf8")).toBe(first);
		});

		it("writes indented JSON ending with a line feed", () => {
			expect.assertions(1);

			writeLockfile(repo, content({ artifacts: [BOOK] }));

			expect(fs.readFileSync(path.join(repo, KILN_LOCK_PATH), "utf8")).toBe(
				[
					"{",
					'\t"artifacts": [',
					"\t\t{",
					`\t\t\t"checksum": "${BOOK.checksum}",`,
					'\t\t\t"path": "notes/book.md"',
					"\t\t}",
					"\t],",
					`\t"generationFingerprint": "${FINGERPRINT}",`,
					'\t"ownedRoots": [',
					'\t\t"notes"',
					"\t],",
					'\t"version": 1',
					"}",
					""
				].join("\n")
			);
		});

		it("refuses to write a lockfile that would not be read back", () => {
			expect.assertions(2);

			expect(() => {
				writeLockfile(repo, content({ ownedRoots: [] }));
			}).toThrow("is outside Kiln-owned output roots");
			expect(fs.existsSync(path.join(repo, KILN_LOCK_PATH))).toBe(false);
		});

		it("replaces a symlinked lockfile without writing through it", () => {
			expect.assertions(2);

			writeFiles(repo, { "elsewhere.json": "untouched\n" });
			fs.symlinkSync(path.join(repo, "elsewhere.json"), path.join(repo, KILN_LOCK_PATH));

			writeLockfile(repo, content());

			expect(fs.readFileSync(path.join(repo, "elsewhere.json"), "utf8")).toBe("untouched\n");
			expect(readLockfile(repo)?.generationFingerprint).toBe(FINGERPRINT);
		});
	});

	describe(readLockfile, () => {
		it("returns nothing when nothing was sealed", () => {
			expect.assertions(1);

			expect(readLockfile(repo)).toBeUndefined();
		});

		it("returns the lockfile that was written", () => {
			expect.assertions(1);

			writeLockfile(repo, content());

			expect(readLockfile(repo)).toStrictEqual({ ...content(), version: 1 });
		});

		it("fails on a lockfile that is not JSON", () => {
			expect.assertions(1);

			writeFiles(repo, { [KILN_LOCK_PATH]: "<<<<<<< HEAD\n" });

			expect(() => readLockfile(repo)).toThrow("kiln.lock: invalid JSON");
		});

		it("fails on a lockfile that is a symlink", () => {
			expect.assertions(1);

			writeFiles(repo, { "elsewhere.json": JSON.stringify(document()) });
			fs.symlinkSync(path.join(repo, "elsewhere.json"), path.join(repo, KILN_LOCK_PATH));

			expect(() => readLockfile(repo)).toThrow('kiln.lock: "kiln.lock" is a symbolic link');
		});
	});
});
