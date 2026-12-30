import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SealedStateInput } from "./check.ts";
import { checkSealedState } from "./check.ts";
import { sha256 } from "./checksum.ts";
import type { Lockfile } from "./lockfile.ts";
import type { SealIntent } from "./seal-admission.ts";
import { markedFile } from "./testing/plugins.ts";
import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "./testing/temporary-directory.ts";

const FINGERPRINT = "f".repeat(64);
const book = markedFile("notes/book.md", "# Book\n");
const author = markedFile("notes/author.md", "# Author\n");

const intent: SealIntent = {
	artifacts: [author.relativePath, book.relativePath],
	generationFingerprint: FINGERPRINT,
	ownedRoots: ["notes"]
};

function lockfile(overrides: Partial<Lockfile> = {}): Lockfile {
	return {
		artifacts: [author, book].map((file) => ({ checksum: sha256(file.contents), path: file.relativePath })),
		generationFingerprint: FINGERPRINT,
		ownedRoots: ["notes"],
		version: 1,
		...overrides
	};
}

describe("check", () => {
	let repo: string;

	function state(overrides: Partial<SealedStateInput> = {}): SealedStateInput {
		return { intent, repoRoot: repo, sealed: lockfile(), ...overrides };
	}

	beforeEach(() => {
		repo = createTemporaryDirectory();
		writeFiles(repo, { [author.relativePath]: author.contents, [book.relativePath]: book.contents });
	});

	afterEach(() => {
		removeTemporaryDirectory(repo);
	});

	describe(checkSealedState, () => {
		it("passes when the intent, the lockfile and the disk agree", () => {
			expect.assertions(1);

			expect(checkSealedState(state())).toStrictEqual({ findings: [], ok: true });
		});

		it("reports only the missing lockfile when nothing is sealed", () => {
			expect.assertions(1);

			expect(checkSealedState(state({ sealed: undefined }))).toStrictEqual({
				findings: [{ kind: "not-sealed" }],
				ok: false
			});
		});

		it("reports owned roots that differ from the sealed ones", () => {
			expect.assertions(1);

			const sealed = lockfile({ ownedRoots: ["docs", "notes"] });

			expect(checkSealedState(state({ sealed })).findings).toStrictEqual([{ kind: "owned-roots-changed" }]);
		});

		it("reports a sealed artifact that is no longer desired, and still verifies it on disk", () => {
			expect.assertions(1);

			writeFiles(repo, { [author.relativePath]: `${author.contents}edited\n` });

			const result = checkSealedState(state({ intent: { ...intent, artifacts: [book.relativePath] } }));

			expect(result.findings).toStrictEqual([
				{ kind: "obsolete-artifact", path: "notes/author.md" },
				{ kind: "modified-file", path: "notes/author.md" }
			]);
		});

		it("does not report as leftover a file that is desired but not sealed yet", () => {
			expect.assertions(1);

			const loan = markedFile("notes/loan.md", "# Loan\n");

			writeFiles(repo, { [loan.relativePath]: loan.contents });

			const result = checkSealedState(
				state({ intent: { ...intent, artifacts: [...intent.artifacts, loan.relativePath] } })
			);

			expect(result.findings).toStrictEqual([{ kind: "unsealed-artifact", path: "notes/loan.md" }]);
		});

		it("looks for leftovers under roots only the lockfile still owns", () => {
			expect.assertions(1);

			writeFiles(repo, { "docs/loan.md": markedFile("", "").contents, "docs/README.md": "Written by hand.\n" });

			const sealed = lockfile({ ownedRoots: ["docs", "notes"] });

			expect(checkSealedState(state({ sealed })).findings).toStrictEqual([
				{ kind: "owned-roots-changed" },
				{ kind: "leftover-file", path: "docs/loan.md" }
			]);
		});

		it("orders findings: state, unsealed artifacts, sealed artifacts by path, leftovers", () => {
			expect.assertions(1);

			writeFiles(repo, {
				[author.relativePath]: "# Author\n",
				[book.relativePath]: `${book.contents}edited\n`,
				"notes/a-leftover.md": markedFile("", "").contents
			});

			const result = checkSealedState(
				state({
					intent: {
						artifacts: [...intent.artifacts, "notes/reader.md"],
						generationFingerprint: "0".repeat(64),
						ownedRoots: ["notes"]
					}
				})
			);

			expect(result.findings).toStrictEqual([
				{ kind: "intent-changed" },
				{ kind: "unsealed-artifact", path: "notes/reader.md" },
				{ kind: "unmarked-file", path: "notes/author.md" },
				{ kind: "modified-file", path: "notes/book.md" },
				{ kind: "leftover-file", path: "notes/a-leftover.md" }
			]);
		});
	});
});
