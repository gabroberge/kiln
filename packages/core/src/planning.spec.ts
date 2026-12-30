import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { defineDerivation } from "./derivations.ts";
import { ResourceValidationError } from "./diagnostics.ts";
import type { JsonValue } from "./json.ts";
import type { GenerationPlan } from "./planning.ts";
import { planGeneration } from "./planning.ts";
import type { Plugin, PluginRegistry } from "./plugin.ts";
import { resourceUnit } from "./plugin.ts";
import type { ResourceDocument } from "./resource-discovery.ts";
import { markedFile, namingPlugin, notesPlugin } from "./testing/plugins.ts";
import { resourceDocument } from "./testing/resources.ts";
import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "./testing/temporary-directory.ts";

const REPO = "/work/project";

const noted = { generate: { notes: true }, summary: "Described." };

function inline(register: (registry: PluginRegistry) => void, identity: JsonValue = 1): Plugin {
	return { generationIdentity: identity, name: "inline", register };
}

function pages(templateFile: string): Plugin {
	return inline((registry) => {
		registry.template("page", { file: templateFile });
		registry.unit(
			resourceUnit("pages", ({ resource, templates }) => [
				markedFile(`pages/${resource.entity}.md`, templates.render("page", { entity: resource.entity }))
			])
		);
		registry.ownedRoot(() => ["pages"]);
	});
}

function plan(plugins: readonly Plugin[], documents: readonly ResourceDocument[], srcRoot = "src"): GenerationPlan {
	return planGeneration({ documents, plugins, repoRoot: REPO, srcRoot });
}

describe("planning", () => {
	describe(planGeneration, () => {
		let directory: string;

		beforeEach(() => {
			directory = createTemporaryDirectory();
		});

		afterEach(() => {
			removeTemporaryDirectory(directory);
		});

		it("returns the admitted desired state of the resource set", () => {
			expect.assertions(3);

			const result = plan(
				[namingPlugin(), notesPlugin()],
				[resourceDocument("Book", noted), resourceDocument("Author")]
			);

			expect(result.files.map((file) => file.relativePath)).toStrictEqual(["notes/book.md", "notes/index.md"]);
			expect(result.ownedRoots).toStrictEqual(["notes"]);
			expect(result.fingerprint).toMatch(/^[\da-f]{64}$/);
		});

		it("exposes the resources and their validated state", () => {
			expect.assertions(2);

			const result = plan([namingPlugin(), notesPlugin()], [resourceDocument("Book", noted)]);

			expect(result.resources.require("Book").source.file).toBe("resources/book.yaml");
			expect(result.validated.require("Book").entity).toBe("Book");
		});

		it("produces the same desired state and fingerprint whatever the discovery order", () => {
			expect.assertions(2);

			const documents = [
				resourceDocument("Book", noted),
				resourceDocument("Author", noted),
				resourceDocument("Loan")
			];
			const forward = plan([namingPlugin(), notesPlugin()], documents);
			const backward = plan([namingPlugin(), notesPlugin()], [...documents].reverse());

			expect(backward.files).toStrictEqual(forward.files);
			expect(backward.fingerprint).toBe(forward.fingerprint);
		});

		it("is deterministic across runs", () => {
			expect.assertions(2);

			const documents = [resourceDocument("Book", noted), resourceDocument("Author")];
			const first = plan([namingPlugin(), notesPlugin()], documents);
			const second = plan([namingPlugin(), notesPlugin()], documents);

			expect(second.files).toStrictEqual(first.files);
			expect(second.fingerprint).toBe(first.fingerprint);
		});

		it("changes the fingerprint when a resource changes without changing the artifact set", () => {
			expect.assertions(2);

			const before = plan([namingPlugin(), notesPlugin()], [resourceDocument("Book", noted)]);

			const after = plan(
				[namingPlugin(), notesPlugin()],
				[resourceDocument("Book", { ...noted, summary: "Rewritten." })]
			);

			expect(after.files.map((file) => file.relativePath)).toStrictEqual(
				before.files.map((file) => file.relativePath)
			);
			expect(after.fingerprint).not.toBe(before.fingerprint);
		});

		it("changes the fingerprint when a plugin declares another identity", () => {
			expect.assertions(1);

			const register = (registry: PluginRegistry): void => {
				registry.ownedRoot(() => ["out"]);
			};

			const before = plan([inline(register, { version: 1 })], [resourceDocument("Book")]);
			const after = plan([inline(register, { version: 2 })], [resourceDocument("Book")]);

			expect(after.fingerprint).not.toBe(before.fingerprint);
		});

		it("changes the fingerprint when the source root changes", () => {
			expect.assertions(1);

			const before = plan([namingPlugin(), notesPlugin()], [resourceDocument("Book")], "src");
			const after = plan([namingPlugin(), notesPlugin()], [resourceDocument("Book")], "lib");

			expect(after.fingerprint).not.toBe(before.fingerprint);
		});

		it("identifies the same source root given as absolute, relative or the repository root", () => {
			expect.assertions(2);

			const relative = plan([namingPlugin(), notesPlugin()], [resourceDocument("Book")], "src");
			const absolute = plan([namingPlugin(), notesPlugin()], [resourceDocument("Book")], `${REPO}/src`);
			const root = plan([namingPlugin(), notesPlugin()], [resourceDocument("Book")], ".");

			expect(absolute.fingerprint).toBe(relative.fingerprint);
			expect(root.fingerprint).not.toBe(relative.fingerprint);
		});

		it("changes the fingerprint when the contents of a template change", () => {
			expect.assertions(2);

			const templateFile = path.join(directory, "page.hbs");

			writeFiles(directory, { "page.hbs": "# {{entity}}\n" });

			const before = plan([pages(templateFile)], [resourceDocument("Book")]);

			writeFiles(directory, { "page.hbs": "## {{entity}}\n" });

			const after = plan([pages(templateFile)], [resourceDocument("Book")]);

			expect(after.files[0]?.contents).toContain("## Book\n");
			expect(after.fingerprint).not.toBe(before.fingerprint);
		});

		it("refuses an artifact outside every owned root", () => {
			expect.assertions(1);

			const stray = inline((registry) => {
				registry.unit(resourceUnit("stray", () => [markedFile("elsewhere/book.md", "")]));
				registry.ownedRoot(() => ["out"]);
			});

			expect(() => plan([stray], [resourceDocument("Book")])).toThrow(
				'Generated path "elsewhere/book.md" is outside Kiln-owned output roots'
			);
		});

		it("refuses an artifact without the ownership marker", () => {
			expect.assertions(1);

			const unmarked = inline((registry) => {
				registry.unit(resourceUnit("unmarked", () => [{ contents: "# Book\n", relativePath: "out/book.md" }]));
				registry.ownedRoot(() => ["out"]);
			});

			expect(() => plan([unmarked], [resourceDocument("Book")])).toThrow(
				'Generated artifact "out/book.md" does not carry the ownership marker'
			);
		});

		it("reports every document the core vocabulary rejects, before registering any plugin", () => {
			expect.assertions(2);

			let registered = false;

			const observer = inline(() => {
				registered = true;
			});

			const documents = [
				resourceDocument("Book", { fields: "none" }),
				resourceDocument("Author", { identity: "none" }),
				resourceDocument("Loan")
			];

			let files: string[] = [];

			try {
				plan([observer], documents);
			} catch (error) {
				if (error instanceof ResourceValidationError) {
					files = error.diagnostics.map((diagnostic) => diagnostic.file);
				}
			}

			expect([...new Set(files)]).toStrictEqual(["resources/book.yaml", "resources/author.yaml"]);
			expect(registered).toBe(false);
		});

		it("derives and emits nothing while a resource is invalid", () => {
			expect.assertions(2);

			const calls: string[] = [];
			const LENGTH = defineDerivation<number>("inline.length");

			const observer = inline((registry) => {
				registry.derivation(LENGTH, {
					compute({ resource }) {
						calls.push(`derive ${resource.entity}`);

						return resource.entity.length;
					}
				});
				registry.unit(
					resourceUnit("observer", ({ resource }) => {
						calls.push(`emit ${resource.entity}`);

						return [];
					})
				);
			});

			const documents = [
				resourceDocument("Author", noted),
				resourceDocument("Book", { generate: { notes: true } })
			];

			expect(() => plan([namingPlugin(), notesPlugin(), observer], documents)).toThrow(ResourceValidationError);
			expect(calls).toStrictEqual([]);
		});

		it("refuses two documents that declare the same entity", () => {
			expect.assertions(1);

			const documents = [
				resourceDocument("Book"),
				{ ...resourceDocument("Book"), sourceFile: "resources/novel.yaml" }
			];

			expect(() => plan([], documents)).toThrow(
				'Duplicate resource entity "Book" (resources/book.yaml, resources/novel.yaml)'
			);
		});
	});
});
