import { describe, expect, it } from "vitest";

import { markedFile } from "../testing/plugins.ts";
import { admitDesiredState } from "./desired-state.ts";

const REPO = "/work/project";

describe("desired state", () => {
	describe(admitDesiredState, () => {
		it("returns files in path order and owned roots sorted without duplicates", () => {
			expect.assertions(2);

			const desired = admitDesiredState(REPO, {
				files: [markedFile("notes/book.md", "b"), markedFile("docs/../notes/author.md", "a")],
				ownedRoots: ["notes", `${REPO}/docs`, "./notes"]
			});

			expect(desired.files.map((file) => file.relativePath)).toStrictEqual(["notes/author.md", "notes/book.md"]);
			expect(desired.ownedRoots).toStrictEqual(["docs", "notes"]);
		});

		it("accepts an owned root that is a single file", () => {
			expect.assertions(1);

			const desired = admitDesiredState(REPO, {
				files: [markedFile("docs/index.md", "")],
				ownedRoots: ["docs/index.md"]
			});

			expect(desired.files).toHaveLength(1);
		});

		it("refuses an artifact outside every owned root", () => {
			expect.assertions(1);

			const candidate = { files: [markedFile("notes-archive/book.md", "")], ownedRoots: ["notes"] };

			expect(() => admitDesiredState(REPO, candidate)).toThrow(
				'Generated path "notes-archive/book.md" is outside Kiln-owned output roots'
			);
		});

		it("refuses an artifact without the ownership marker", () => {
			expect.assertions(1);

			const candidate = {
				files: [{ contents: "# Book\n", relativePath: "notes/book.md" }],
				ownedRoots: ["notes"]
			};

			expect(() => admitDesiredState(REPO, candidate)).toThrow(
				'Generated artifact "notes/book.md" does not carry the ownership marker "GENERATED CODE - DO NOT MODIFY"'
			);
		});

		it("refuses two artifacts with the same canonical path", () => {
			expect.assertions(1);

			const candidate = {
				files: [markedFile("notes/book.md", ""), markedFile("notes/./book.md", "")],
				ownedRoots: ["notes"]
			};

			expect(() => admitDesiredState(REPO, candidate)).toThrow('Duplicate generated path "notes/book.md"');
		});

		it.each([".kiln", ".kiln/cache", "kiln.lock"])("refuses %s as an owned root", (root) => {
			expect.assertions(1);

			expect(() => admitDesiredState(REPO, { files: [], ownedRoots: ["notes", root] })).toThrow(
				`Owned root "${root}" is reserved for Kiln's own files`
			);
		});

		it("refuses two artifacts whose paths differ only by case", () => {
			expect.assertions(1);

			const candidate = {
				files: [markedFile("notes/book.md", ""), markedFile("notes/Book.md", "")],
				ownedRoots: ["notes"]
			};

			expect(() => admitDesiredState(REPO, candidate)).toThrow(
				'Generated paths "notes/book.md" and "notes/Book.md" differ only by case'
			);
		});

		it("refuses an artifact whose path is a directory of another", () => {
			expect.assertions(1);

			const candidate = {
				files: [markedFile("notes/book/index.md", ""), markedFile("notes/book", "")],
				ownedRoots: ["notes"]
			};

			expect(() => admitDesiredState(REPO, candidate)).toThrow(
				'Generated path "notes/book" is also a directory of "notes/book/index.md"'
			);
		});

		it.each([
			["an artifact", { files: [markedFile("../outside.md", "")], ownedRoots: ["notes"] }],
			["an owned root", { files: [], ownedRoots: ["../outside"] }]
		])("refuses %s that leaves the repository", (_label, candidate) => {
			expect.assertions(1);

			expect(() => admitDesiredState(REPO, candidate)).toThrow("escapes the repository root");
		});
	});
});
