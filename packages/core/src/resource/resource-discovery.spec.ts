import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "../testing/temporary-directory.ts";
import { discoverResourceDocuments, readResourceFiles } from "./resource-discovery.ts";

describe("resource-discovery", () => {
	let repo: string;

	beforeEach(() => {
		repo = createTemporaryDirectory();
	});

	afterEach(() => {
		removeTemporaryDirectory(repo);
	});

	describe(discoverResourceDocuments, () => {
		it("reads the YAML files of the directory in file-name order", () => {
			expect.assertions(1);

			writeFiles(repo, {
				"resources/author.yml": "entity: Author\n",
				"resources/book.yaml": "entity: Book\n",
				"resources/nested/loan.yaml": "entity: Loan\n",
				"resources/README.md": "# Resources\n"
			});

			expect(discoverResourceDocuments(repo, "resources")).toStrictEqual([
				{ raw: { entity: "Author" }, sourceFile: "resources/author.yml" },
				{ raw: { entity: "Book" }, sourceFile: "resources/book.yaml" }
			]);
		});

		it("accepts an absolute directory", () => {
			expect.assertions(1);

			writeFiles(repo, { "resources/book.yaml": "entity: Book\n" });

			const documents = discoverResourceDocuments(repo, path.join(repo, "resources"));

			expect(documents.map((document) => document.sourceFile)).toStrictEqual(["resources/book.yaml"]);
		});

		it("fails when the directory does not exist", () => {
			expect.assertions(1);

			expect(() => discoverResourceDocuments(repo, "resources")).toThrow(
				`Resource schema directory not found: ${path.join(repo, "resources")}`
			);
		});

		it("fails when the directory holds no resource file", () => {
			expect.assertions(1);

			fs.mkdirSync(path.join(repo, "resources"));

			expect(() => discoverResourceDocuments(repo, "resources")).toThrow(
				`No resource YAML files found in ${path.join(repo, "resources")}`
			);
		});

		it("names the file whose YAML cannot be parsed", () => {
			expect.assertions(1);

			writeFiles(repo, { "resources/book.yaml": "entity: [unclosed\n" });

			expect(() => discoverResourceDocuments(repo, "resources")).toThrow(/^resources\/book\.yaml: /);
		});
	});

	describe(readResourceFiles, () => {
		it("returns a file whose YAML cannot be parsed with its error, next to the others", () => {
			expect.assertions(3);

			writeFiles(repo, {
				"resources/author.yaml": "entity: Author\n",
				"resources/book.yaml": "entity: [unclosed\n"
			});

			const [author, book] = readResourceFiles(repo, "resources");

			expect(author).toStrictEqual({ raw: { entity: "Author" }, sourceFile: "resources/author.yaml" });
			expect(book?.sourceFile).toBe("resources/book.yaml");
			expect(Object.keys(book ?? {})).toContain("error");
		});

		it("has no files when the directory does not exist", () => {
			expect.assertions(1);

			expect(readResourceFiles(repo, "resources")).toStrictEqual([]);
		});
	});
});
