import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";

import { createGenerator } from "../generator/index.ts";
import type { Plugin } from "../plugin/index.ts";
import { namingPlugin, notesPlugin } from "../testing/plugins.ts";
import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "../testing/temporary-directory.ts";
import type { AuthoringInput } from "./resource-authoring.ts";
import { createResource, formatResourceReports, inspectResource, validateResources } from "./resource-authoring.ts";

const BOOK = `
entity: Book
identity:
  id: true
fields:
  title:
    type: string
generate:
  notes: true
summary: A book.
`;

const AUTHOR = `
entity: Author
identity:
  id: true
fields:
  name:
    type: string
    requird: true
generate: {}
`;

const LOAN = `
entity: Loan
identity:
  id: true
fields: {}
generate:
  notes: true
`;

const borrowing: Plugin = {
	generationIdentity: 1,
	name: "borrowing",
	register(registry): void {
		registry.validateSet(({ report, resources }) => {
			for (const resource of resources.all()) {
				const target = resource["borrows"];

				if (typeof target === "string" && resources.get(target) === undefined) {
					report(resource, `borrows "${target}", which is not a resource`, "borrows");
				}
			}
		});
	}
};

describe("resource authoring", () => {
	let repo: string;

	function authoring(): AuthoringInput {
		return {
			generator: createGenerator([namingPlugin(), notesPlugin()]),
			repoRoot: repo,
			schemasDirectory: "resources"
		};
	}

	beforeEach(() => {
		repo = createTemporaryDirectory();
	});

	afterEach(() => {
		removeTemporaryDirectory(repo);
	});

	describe(validateResources, () => {
		it("reports each file as valid, unregistered or invalid", () => {
			expect.assertions(1);

			writeFiles(repo, {
				"resources/author.yaml": AUTHOR,
				"resources/book.yaml": BOOK,
				"resources/loan.yaml": LOAN
			});

			const reports = validateResources(authoring());

			expect(reports.map((report) => [report.file, report.resource, report.status])).toStrictEqual([
				["resources/author.yaml", "Author", "unregistered"],
				["resources/book.yaml", "Book", "valid"],
				["resources/loan.yaml", "Loan", "invalid"]
			]);
		});

		it("gives the unregistered keys and the diagnostics of the real validation", () => {
			expect.assertions(2);

			writeFiles(repo, { "resources/author.yaml": AUTHOR, "resources/loan.yaml": LOAN });

			const [author, loan] = validateResources(authoring());

			expect(author?.unregistered).toStrictEqual(["fields.name.requird"]);
			expect(loan?.diagnostics).toStrictEqual([
				{
					file: "resources/loan.yaml",
					message: "summary is required when generate.notes = true",
					resource: "Loan"
				}
			]);
		});

		it("reports a file that is not YAML without giving up on the others", () => {
			expect.assertions(3);

			writeFiles(repo, { "resources/book.yaml": BOOK, "resources/broken.yaml": "entity: [unclosed\n" });

			const [book, broken] = validateResources(authoring());

			expect(book?.status).toBe("valid");
			expect(broken?.status).toBe("invalid");
			expect(broken?.diagnostics[0]?.file).toBe("resources/broken.yaml");
		});

		it("reports a document the core vocabulary rejects", () => {
			expect.assertions(2);

			writeFiles(repo, { "resources/empty.yaml": "", "resources/list.yaml": "- entity\n" });

			const reports = validateResources(authoring());

			expect(reports.map((report) => report.status)).toStrictEqual(["invalid", "invalid"]);
			expect(reports.map((report) => report.resource)).toStrictEqual(["(unknown)", "(unknown)"]);
		});

		it("validates only the named resource", () => {
			expect.assertions(1);

			writeFiles(repo, { "resources/book.yaml": BOOK, "resources/loan.yaml": LOAN });

			expect(validateResources(authoring(), "book").map((report) => report.file)).toStrictEqual([
				"resources/book.yaml"
			]);
		});

		it("finds a resource by its entity before its file name", () => {
			expect.assertions(2);

			writeFiles(repo, {
				"resources/author.yaml": BOOK,
				"resources/people.yaml": AUTHOR
			});

			expect(validateResources(authoring(), "Author")[0]?.file).toBe("resources/people.yaml");
			expect(validateResources(authoring(), "people")[0]?.file).toBe("resources/people.yaml");
		});

		it("finds a file that is not YAML by its file name", () => {
			expect.assertions(1);

			writeFiles(repo, { "resources/library-card.yaml": "entity: [unclosed\n" });

			expect(validateResources(authoring(), "LibraryCard")[0]?.status).toBe("invalid");
		});

		it("fails when the named resource does not exist", () => {
			expect.assertions(1);

			writeFiles(repo, { "resources/book.yaml": BOOK });

			expect(() => validateResources(authoring(), "Loan")).toThrow('Resource "Loan" was not found in resources');
		});

		it("fails when several files declare the named entity", () => {
			expect.assertions(1);

			writeFiles(repo, { "resources/book.yaml": BOOK, "resources/novel.yaml": BOOK });

			expect(() => validateResources(authoring(), "Book")).toThrow(
				'Resource entity "Book" is declared in several files: resources/book.yaml, resources/novel.yaml'
			);
		});

		it("has nothing to report when there is no resource directory", () => {
			expect.assertions(1);

			expect(validateResources(authoring())).toStrictEqual([]);
		});

		it("writes nothing", () => {
			expect.assertions(1);

			writeFiles(repo, { "resources/book.yaml": BOOK });

			validateResources(authoring());

			expect(fs.readdirSync(repo)).toStrictEqual(["resources"]);
		});

		describe("checks across resources", () => {
			const BORROWED = `${LOAN}summary: A loan.\nborrows: Magazine\n`;

			function linked(): AuthoringInput {
				return { ...authoring(), generator: createGenerator([namingPlugin(), notesPlugin(), borrowing]) };
			}

			it("are reported on the resource they concern", () => {
				expect.assertions(2);

				writeFiles(repo, { "resources/book.yaml": BOOK, "resources/loan.yaml": BORROWED });

				const [book, loan] = validateResources(linked());

				expect(book?.status).toBe("valid");
				expect(loan?.diagnostics).toStrictEqual([
					{
						field: "borrows",
						file: "resources/loan.yaml",
						message: 'borrows "Magazine", which is not a resource',
						resource: "Loan"
					}
				]);
			});

			it("read the whole set when one resource is named", () => {
				expect.assertions(2);

				writeFiles(repo, { "resources/book.yaml": BOOK, "resources/loan.yaml": BORROWED });

				expect(validateResources(linked(), "Loan").map((report) => report.status)).toStrictEqual(["invalid"]);
				expect(validateResources(linked(), "Book").map((report) => report.status)).toStrictEqual(["valid"]);
			});

			it("wait until every file validates on its own", () => {
				expect.assertions(1);

				writeFiles(repo, { "resources/broken.yaml": "entity: [unclosed\n", "resources/loan.yaml": BORROWED });

				expect(validateResources(linked(), "Loan").map((report) => report.diagnostics)).toStrictEqual([[]]);
			});

			it("fail when two files declare the same entity", () => {
				expect.assertions(1);

				writeFiles(repo, { "resources/book.yaml": BOOK, "resources/novel.yaml": BOOK });

				expect(() => validateResources(linked())).toThrow(
					'Duplicate resource entity "Book" (resources/book.yaml, resources/novel.yaml)'
				);
			});
		});
	});

	describe(inspectResource, () => {
		it("classifies the keys of the named resource", () => {
			expect.assertions(3);

			writeFiles(repo, { "resources/author.yaml": AUTHOR });

			const inspection = inspectResource(authoring(), "author");

			expect(inspection.file).toBe("resources/author.yaml");
			expect(inspection.resource).toBe("Author");
			expect(inspection.unregistered).toStrictEqual(["fields.name.requird"]);
		});

		it("inspects a resource that does not validate", () => {
			expect.assertions(1);

			writeFiles(repo, { "resources/loan.yaml": LOAN });

			expect(inspectResource(authoring(), "Loan").registered).toContainEqual({
				owner: "fixture.notes",
				path: "generate.notes"
			});
		});

		it("fails on a file that is not YAML", () => {
			expect.assertions(1);

			writeFiles(repo, { "resources/book.yaml": "entity: [unclosed\n" });

			expect(() => inspectResource(authoring(), "book")).toThrow("resources/book.yaml:");
		});
	});

	describe(createResource, () => {
		it("writes a scaffold that passes validation", () => {
			expect.assertions(3);

			const created = createResource(authoring(), "library-card");

			expect(created).toStrictEqual({ entity: "LibraryCard", relativePath: "resources/library-card.yaml" });
			expect(parse(fs.readFileSync(path.join(repo, created.relativePath), "utf8"))).toStrictEqual({
				entity: "LibraryCard",
				fields: {},
				generate: {},
				identity: { id: true }
			});
			expect(validateResources(authoring(), "LibraryCard")[0]?.status).toBe("valid");
		});

		it("creates the resource directory when it is missing", () => {
			expect.assertions(1);

			createResource({ ...authoring(), schemasDirectory: "config/resources" }, "Book");

			expect(fs.existsSync(path.join(repo, "config/resources/book.yaml"))).toBe(true);
		});

		it("refuses to replace an existing file", () => {
			expect.assertions(2);

			writeFiles(repo, { "resources/book.yaml": "# notes\n" });

			expect(() => createResource(authoring(), "Book")).toThrow(
				"Cannot create resource: resources/book.yaml already exists"
			);
			expect(fs.readFileSync(path.join(repo, "resources/book.yaml"), "utf8")).toBe("# notes\n");
		});

		it("refuses an entity another file already declares", () => {
			expect.assertions(2);

			writeFiles(repo, { "resources/novel.yaml": BOOK });

			expect(() => createResource(authoring(), "Book")).toThrow(
				'Cannot create resource: entity "Book" is already declared in resources/novel.yaml'
			);
			expect(fs.existsSync(path.join(repo, "resources/book.yaml"))).toBe(false);
		});

		it.each(["../book", "resources/book", "book.yaml"])("refuses the name %s", (name) => {
			expect.assertions(2);

			expect(() => createResource(authoring(), name)).toThrow(`Invalid resource name "${name}"`);
			expect(fs.readdirSync(repo)).toStrictEqual([]);
		});

		it("refuses a destination that is a symlink", () => {
			expect.assertions(2);

			writeFiles(repo, { "resources/keep": "" });
			fs.symlinkSync(path.join(repo, "elsewhere.yaml"), path.join(repo, "resources/book.yaml"));

			expect(() => createResource(authoring(), "Book")).toThrow(
				'Cannot create resource: "resources/book.yaml" is a symbolic link'
			);
			expect(fs.existsSync(path.join(repo, "elsewhere.yaml"))).toBe(false);
		});

		it("refuses a resource directory that is a symlink", () => {
			expect.assertions(2);

			fs.mkdirSync(path.join(repo, "elsewhere"));
			fs.symlinkSync(path.join(repo, "elsewhere"), path.join(repo, "resources"));

			expect(() => createResource(authoring(), "Book")).toThrow(
				'Cannot create resource: "resources/book.yaml" passes through a symbolic link at "resources"'
			);
			expect(fs.readdirSync(path.join(repo, "elsewhere"))).toStrictEqual([]);
		});
	});

	describe(formatResourceReports, () => {
		it("lists each file with its status, diagnostics and unregistered keys", () => {
			expect.assertions(1);

			writeFiles(repo, {
				"resources/author.yaml": AUTHOR,
				"resources/book.yaml": BOOK,
				"resources/loan.yaml": LOAN
			});

			expect(formatResourceReports(validateResources(authoring()))).toBe(
				[
					"unregistered  resources/author.yaml",
					"  unregistered key: fields.name.requird",
					"valid  resources/book.yaml",
					"invalid  resources/loan.yaml",
					"",
					"  resources/loan.yaml",
					'    Resource "Loan":',
					"      summary is required when generate.notes = true",
					""
				].join("\n")
			);
		});
	});
});
