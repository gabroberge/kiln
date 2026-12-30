import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { CheckResult } from "./check.ts";
import { check, formatCheckResult } from "./check.ts";
import { ResourceValidationError } from "./diagnostics.ts";
import { diff, formatDiffResult } from "./diff.ts";
import { formatGenerateResult, generate } from "./generate.ts";
import { readLockfile } from "./lockfile.ts";
import { readPendingReceipt } from "./pending-receipt.ts";
import type { PlanInput } from "./planning.ts";
import type { Plugin } from "./plugin.ts";
import { resourceUnit } from "./plugin.ts";
import type { ArtifactChange } from "./reconciliation.ts";
import type { ResourceDocument } from "./resource-discovery.ts";
import { formatSealResult, seal } from "./seal.ts";
import { markedFile, namingPlugin, notesPlugin } from "./testing/plugins.ts";
import { resourceDocument } from "./testing/resources.ts";
import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "./testing/temporary-directory.ts";

const noted = { generate: { notes: true }, summary: "Described." };
const book = resourceDocument("Book", noted);
const author = resourceDocument("Author", noted);

function findings(result: CheckResult): string[] {
	return result.findings.map((finding) => {
		if ("path" in finding) {
			return `${finding.kind} ${finding.path}`;
		}

		return finding.kind;
	});
}

function kinds(changes: readonly ArtifactChange[]): string[] {
	return changes.map((change) => `${change.kind} ${change.relativePath}`);
}

/** Generates one file per resource under `root`, so that tests can move the owned root. */
function rooted(root: string): Plugin {
	return {
		generationIdentity: { root },
		name: "rooted",
		register(registry): void {
			registry.unit(resourceUnit("rooted", ({ resource }) => [markedFile(`${root}/${resource.entity}.md`, "")]));
			registry.ownedRoot(() => [root]);
		}
	};
}

describe("generation lifecycle", () => {
	let repo: string;

	function project(documents: readonly ResourceDocument[], plugins?: readonly Plugin[]): PlanInput {
		return { documents, plugins: plugins ?? [namingPlugin(), notesPlugin()], repoRoot: repo, srcRoot: "src" };
	}

	function read(relativePath: string): string {
		return fs.readFileSync(path.join(repo, relativePath), "utf8");
	}

	function exists(relativePath: string): boolean {
		return fs.existsSync(path.join(repo, relativePath));
	}

	function tree(directory: string): string[] {
		return fs.readdirSync(path.join(repo, directory), { recursive: true, withFileTypes: true }).flatMap((entry) => {
			if (entry.isDirectory()) {
				return [];
			}

			return [path.relative(repo, path.join(entry.parentPath, entry.name))];
		});
	}

	beforeEach(() => {
		repo = createTemporaryDirectory();
	});

	afterEach(() => {
		removeTemporaryDirectory(repo);
	});

	describe("a fresh project", () => {
		it("is clean after generate, seal and check", () => {
			expect.assertions(4);

			const input = project([book, author]);
			const generated = generate(input);
			const sealed = seal(input);

			expect(kinds(generated.changes)).toStrictEqual([
				"create notes/author.md",
				"create notes/book.md",
				"create notes/index.md"
			]);
			expect(sealed.admission).toBe("first-seal");
			expect(sealed.lockfile.artifacts.map((artifact) => artifact.path)).toStrictEqual([
				"notes/author.md",
				"notes/book.md",
				"notes/index.md"
			]);
			expect(check(input)).toStrictEqual({ findings: [], ok: true });
		});

		it("is not sealed until seal runs", () => {
			expect.assertions(2);

			const input = project([book]);

			generate(input);

			expect(exists("kiln.lock")).toBe(false);
			expect(findings(check(input))).toStrictEqual(["not-sealed"]);
		});

		it("cannot be sealed before anything was generated", () => {
			expect.assertions(2);

			expect(() => seal(project([book]))).toThrow(
				"Cannot seal: no generation was applied for the current intent"
			);
			expect(exists("kiln.lock")).toBe(false);
		});

		it("cannot be sealed from files that were put in place by hand", () => {
			expect.assertions(1);

			const input = project([book]);

			generate(input);
			fs.rmSync(path.join(repo, ".kiln"), { recursive: true });

			expect(() => seal(input)).toThrow("Cannot seal: no generation was applied for the current intent");
		});
	});

	describe(generate, () => {
		it("does nothing to the output tree when it is up to date, and still records the generation", () => {
			expect.assertions(3);

			const input = project([book]);

			generate(input);
			seal(input);

			const again = generate(input);

			expect(kinds(again.changes)).toStrictEqual(["unchanged notes/book.md", "unchanged notes/index.md"]);
			expect(readPendingReceipt(repo)?.phase).toBe("applied");
			expect(check(input).ok).toBe(true);
		});

		it("deletes the files of a resource that was removed", () => {
			expect.assertions(2);

			generate(project([book, author]));

			const result = generate(project([book]));

			expect(kinds(result.changes)).toStrictEqual([
				"unchanged notes/book.md",
				"update notes/index.md",
				"delete notes/author.md"
			]);
			expect(exists("notes/author.md")).toBe(false);
		});

		it("deletes marked files under a root that only the sealed state still owns", () => {
			expect.assertions(2);

			writeFiles(repo, { "docs/README.md": "Written by hand.\n" });
			generate(project([book], [rooted("docs")]));
			seal(project([book], [rooted("docs")]));

			const moved = generate(project([book], [rooted("pages")]));

			expect(kinds(moved.changes)).toStrictEqual(["create pages/Book.md", "delete docs/Book.md"]);
			expect(tree("docs")).toStrictEqual(["docs/README.md"]);
		});

		it("deletes the files of the last generation even when it was never sealed", () => {
			expect.assertions(1);

			generate(project([book], [rooted("docs")]));
			generate(project([book], [rooted("pages")]));

			expect(exists("docs/Book.md")).toBe(false);
		});

		it("never deletes a marked file it did not generate, even inside an owned root", () => {
			expect.assertions(2);

			const template = markedFile("", "A template for generated notes.\n").contents;

			generate(project([book, author]));
			seal(project([book, author]));
			writeFiles(repo, { "notes/template.md": template });

			const shrunk = generate(project([book]));

			expect(kinds(shrunk.changes)).toStrictEqual([
				"unchanged notes/book.md",
				"update notes/index.md",
				"delete notes/author.md"
			]);
			expect(read("notes/template.md")).toBe(template);
		});

		it("leaves the receipt untouched when the plan fails", () => {
			expect.assertions(2);

			generate(project([book]));

			const before = read(".kiln/pending.json");

			expect(() => generate(project([resourceDocument("Book", { generate: { notes: true } })]))).toThrow(
				ResourceValidationError
			);
			expect(read(".kiln/pending.json")).toBe(before);
		});

		it("leaves the receipt untouched when a desired path is taken by a hand-written file", () => {
			expect.assertions(3);

			generate(project([book]));

			const before = read(".kiln/pending.json");

			writeFiles(repo, { "notes/author.md": "Written by hand.\n" });

			expect(() => generate(project([book, author]))).toThrow(
				'Cannot generate: "notes/author.md" exists and was not generated by Kiln'
			);
			expect(read(".kiln/pending.json")).toBe(before);
			expect(read("notes/author.md")).toBe("Written by hand.\n");
		});

		it("fails on a lockfile it cannot trust", () => {
			expect.assertions(1);

			writeFiles(repo, { "kiln.lock": "{}\n" });

			expect(() => generate(project([book]))).toThrow("kiln.lock:");
		});
	});

	describe("an interrupted generate", () => {
		function interrupt(input: PlanInput): void {
			fs.mkdirSync(path.join(repo, "notes"));
			fs.chmodSync(path.join(repo, "notes"), 0o555);

			try {
				generate(input);
			} catch {
				return;
			} finally {
				fs.chmodSync(path.join(repo, "notes"), 0o755);
			}
		}

		it("leaves a receipt that says so", () => {
			expect.assertions(2);

			interrupt(project([book]));

			expect(readPendingReceipt(repo)?.phase).toBe("applying");
			expect(tree("notes")).toStrictEqual([]);
		});

		it("cannot be sealed until generate succeeds", () => {
			expect.assertions(2);

			const input = project([book]);

			interrupt(input);

			expect(() => seal(input)).toThrow("Cannot seal: the last generation was interrupted");

			generate(input);

			expect(seal(input).admission).toBe("first-seal");
		});

		it("cannot be sealed even when the sealed intent has not changed", () => {
			expect.assertions(1);

			const input = project([book]);

			generate(input);
			seal(input);
			fs.rmSync(path.join(repo, "notes"), { recursive: true });
			interrupt(input);

			expect(() => seal(input)).toThrow("Cannot seal: the last generation was interrupted");
		});
	});

	describe(diff, () => {
		it("lists exactly what generate then does", () => {
			expect.assertions(2);

			generate(project([book, author]));
			writeFiles(repo, { "notes/book.md": markedFile("", "edited\n").contents });

			const input = project([book]);
			const preview = diff(input);

			expect(kinds(preview.changes)).toStrictEqual([
				"update notes/book.md",
				"update notes/index.md",
				"delete notes/author.md"
			]);
			expect(generate(input).changes).toStrictEqual(preview.changes);
		});

		it("changes neither the output tree, the receipt nor the lockfile", () => {
			expect.assertions(3);

			diff(project([book]));

			expect(exists("notes")).toBe(false);
			expect(exists(".kiln/pending.json")).toBe(false);
			expect(exists("kiln.lock")).toBe(false);
		});

		it("is empty once generate ran", () => {
			expect.assertions(1);

			const input = project([book]);

			generate(input);

			expect(formatDiffResult(diff(input))).toBe("No changes: the working tree is up to date.\n");
		});
	});

	describe(seal, () => {
		it("records the checksum of the bytes on disk and clears the receipt", () => {
			expect.assertions(3);

			const input = project([book]);

			generate(input);
			fs.appendFileSync(path.join(repo, "notes/book.md"), "\nReformatted.\n");

			const { lockfile } = seal(input);

			expect(lockfile).toStrictEqual(readLockfile(repo));
			expect(read("kiln.lock")).not.toContain("Reformatted");
			expect(readPendingReceipt(repo)).toBeUndefined();
		});

		it("accepts a formatter-only edit without a new generate", () => {
			expect.assertions(4);

			const input = project([book]);

			generate(input);
			seal(input);
			fs.appendFileSync(path.join(repo, "notes/book.md"), "\nReformatted.\n");

			expect(findings(check(input))).toStrictEqual(["modified-file notes/book.md"]);
			expect(seal(input).admission).toBe("unchanged-intent");
			expect(check(input).ok).toBe(true);
			expect(read("notes/book.md")).toContain("Reformatted.");
		});

		it("needs a new generate once the intent changed", () => {
			expect.assertions(3);

			generate(project([book]));
			seal(project([book]));

			const changed = project([book, author]);

			expect(() => seal(changed)).toThrow("Cannot seal: no generation was applied for the current intent");

			generate(changed);

			expect(seal(changed).admission).toBe("advancing-intent");
			expect(check(changed).ok).toBe(true);
		});

		it("refuses a generation applied for another intent", () => {
			expect.assertions(1);

			generate(project([book]));

			expect(() => seal(project([book, author]))).toThrow(
				"Cannot seal: the last applied generation does not match the current intent"
			);
		});

		it("refuses a tree generated for another intent after the resources went back to the sealed one", () => {
			expect.assertions(3);

			const sealed = project([book]);

			generate(sealed);
			seal(sealed);
			generate(project([resourceDocument("Book", { ...noted, summary: "Rewritten." })]));

			expect(() => seal(sealed)).toThrow(
				"Cannot seal: the last applied generation does not match the current intent"
			);

			generate(sealed);

			expect(seal(sealed).admission).toBe("unchanged-intent");
			expect(check(sealed).ok).toBe(true);
		});

		it("refuses a generation whose files are not the ones a fresh plan emits", () => {
			expect.assertions(1);

			const input = project([book]);

			generate(input);

			const [entry = ""] = fs.readdirSync(path.join(repo, ".kiln/cache"));
			const entryPath = path.join(repo, ".kiln/cache", entry);

			fs.writeFileSync(entryPath, fs.readFileSync(entryPath, "utf8").replace("Described.", "Tampered."));
			fs.rmSync(path.join(repo, "notes"), { recursive: true });
			generate(input);

			expect(() => seal(input)).toThrow(
				"Cannot seal: the last applied generation does not match the current intent"
			);
		});

		it.each([
			[
				"is missing",
				(file: string): void => {
					fs.rmSync(file);
				},
				'Cannot seal: generated file "notes/book.md" is missing'
			],
			[
				"lost its marker",
				(file: string): void => {
					fs.writeFileSync(file, "# Book\n");
				},
				'Cannot seal: "notes/book.md" no longer carries the ownership marker'
			],
			[
				"became a symlink",
				(file: string): void => {
					fs.renameSync(file, `${file}.moved`);
					fs.symlinkSync(`${file}.moved`, file);
				},
				'Cannot seal: "notes/book.md" is a symbolic link'
			],
			[
				"became a directory",
				(file: string): void => {
					fs.rmSync(file);
					fs.mkdirSync(file);
				},
				'Cannot seal: "notes/book.md" is not a regular file'
			]
		])("refuses when a desired file %s", (_label, damage, message) => {
			expect.assertions(2);

			const input = project([book]);

			generate(input);
			damage(path.join(repo, "notes/book.md"));

			expect(() => seal(input)).toThrow(message);
			expect(exists("kiln.lock")).toBe(false);
		});

		it("refuses while a generated file that is no longer desired is still there", () => {
			expect.assertions(1);

			const input = project([book]);

			generate(input);
			writeFiles(repo, { "notes/loan.md": markedFile("", "# Loan\n").contents });

			expect(() => seal(input)).toThrow(
				'Cannot seal: "notes/loan.md" carries the ownership marker but is not part of the generation'
			);
		});

		it("ignores hand-written files inside an owned root", () => {
			expect.assertions(1);

			const input = project([book]);

			generate(input);
			writeFiles(repo, { "notes/README.md": "Written by hand.\n" });

			expect(seal(input).lockfile.artifacts).toHaveLength(2);
		});
	});

	describe(check, () => {
		it.each([
			[
				"edited",
				(file: string): void => {
					fs.appendFileSync(file, "edited\n");
				},
				"modified-file notes/book.md"
			],
			[
				"deleted",
				(file: string): void => {
					fs.rmSync(file);
				},
				"missing-file notes/book.md"
			],
			[
				"stripped of its marker",
				(file: string): void => {
					fs.writeFileSync(file, "# Book\n");
				},
				"unmarked-file notes/book.md"
			],
			[
				"replaced with a symlink",
				(file: string): void => {
					fs.renameSync(file, `${file}.moved`);
					fs.symlinkSync(`${file}.moved`, file);
				},
				"not-a-file notes/book.md"
			]
		])("reports a sealed file that was %s", (_label, damage, finding) => {
			expect.assertions(1);

			const input = project([book]);

			generate(input);
			seal(input);
			damage(path.join(repo, "notes/book.md"));

			expect(findings(check(input))).toContain(finding);
		});

		it("reports an intent that changed since the seal", () => {
			expect.assertions(1);

			generate(project([book]));
			seal(project([book]));

			expect(findings(check(project([book, author])))).toStrictEqual([
				"intent-changed",
				"unsealed-artifact notes/author.md"
			]);
		});

		it("reports a generated file that is no longer accounted for", () => {
			expect.assertions(1);

			const input = project([book]);

			generate(input);
			seal(input);
			writeFiles(repo, { "notes/loan.md": markedFile("", "# Loan\n").contents });

			expect(findings(check(input))).toStrictEqual(["leftover-file notes/loan.md"]);
		});

		it("ignores the receipt and writes nothing", () => {
			expect.assertions(2);

			const input = project([book]);

			generate(input);
			seal(input);
			fs.rmSync(path.join(repo, ".kiln"), { recursive: true });

			expect(check(input).ok).toBe(true);
			expect(exists(".kiln")).toBe(false);
		});

		it("fails on a lockfile it cannot trust", () => {
			expect.assertions(1);

			writeFiles(repo, { "kiln.lock": '{ "version": 7 }\n' });

			expect(() => check(project([book]))).toThrow("kiln.lock: unsupported version 7, expected 1");
		});
	});

	describe("reports", () => {
		it("summarizes what generate did", () => {
			expect.assertions(2);

			generate(project([book, author]));
			writeFiles(repo, { "notes/book.md": markedFile("", "edited\n").contents });

			const input = project([book, resourceDocument("Loan", noted)]);

			expect(formatGenerateResult(generate(input))).toBe("Generated: 1 created, 2 updated, 1 deleted.\n");
			expect(formatGenerateResult(generate(input))).toBe(
				"Nothing to generate: the working tree is up to date.\n"
			);
		});

		it("lists the changes of a diff", () => {
			expect.assertions(1);

			generate(project([book, author]));

			expect(formatDiffResult(diff(project([book])))).toBe(
				["Changes to generate:", "", "  update  notes/index.md", "  delete  notes/author.md", ""].join("\n")
			);
		});

		it("says how many artifacts were sealed", () => {
			expect.assertions(1);

			const input = project([book]);

			generate(input);

			expect(formatSealResult(seal(input))).toBe("Sealed 2 artifacts in kiln.lock.\n");
		});

		it("lists the findings of a check", () => {
			expect.assertions(2);

			const input = project([book]);

			expect(formatCheckResult(check(input))).toBe(
				["Check failed:", "", "  nothing is sealed yet: kiln.lock is missing", ""].join("\n")
			);

			generate(input);
			seal(input);
			fs.rmSync(path.join(repo, "notes/book.md"));

			expect(formatCheckResult(check(input))).toBe(
				["Check failed:", "", "  notes/book.md: sealed file is missing", ""].join("\n")
			);
		});

		it("says when a check passes", () => {
			expect.assertions(1);

			const input = project([book]);

			generate(input);
			seal(input);

			expect(formatCheckResult(check(input))).toBe("Check passed: the working tree matches kiln.lock.\n");
		});
	});
});
