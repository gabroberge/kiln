import { describe, expect, it } from "vitest";

import { defineDerivation } from "./derivations.ts";
import { ResourceValidationError } from "./diagnostics.ts";
import { createGenerator } from "./generator.ts";
import type { PipelineResult } from "./pipeline.ts";
import { runPipeline } from "./pipeline.ts";
import type { Plugin, PluginRegistry } from "./plugin.ts";
import { generationUnit, resourceUnit } from "./plugin.ts";
import { createResourceCollection } from "./resource-collection.ts";
import type { Resource } from "./resource.ts";
import { markedFile, namingPlugin, notesPlugin } from "./testing/plugins.ts";
import { testResource } from "./testing/resources.ts";

const REPO = "/work/project";

function inline(register: (registry: PluginRegistry) => void): Plugin {
	return { generationIdentity: 1, name: "inline", register };
}

function run(plugins: readonly Plugin[], resources: readonly Resource[]): PipelineResult {
	return runPipeline(createGenerator(plugins), {
		repoRoot: REPO,
		resources: createResourceCollection(resources),
		srcRoot: `${REPO}/src`
	});
}

const noted = { generate: { notes: true }, summary: "Described." };

describe("pipeline", () => {
	describe(runPipeline, () => {
		it("runs resource-scoped units once per resource and generation-scoped units once", () => {
			expect.assertions(2);

			const result = run(
				[namingPlugin(), notesPlugin()],
				[testResource("Book", noted), testResource("Author", noted), testResource("Loan")]
			);

			expect(result.files.map((file) => file.relativePath)).toStrictEqual([
				"notes/index.md",
				"notes/author.md",
				"notes/book.md"
			]);
			expect(result.ownedRoots).toStrictEqual(["notes"]);
		});

		it("gives a generation-scoped unit every resource and its derivations", () => {
			expect.assertions(1);

			const result = run([namingPlugin(), notesPlugin()], [testResource("Book"), testResource("Author")]);

			expect(result.files[0]?.contents).toContain("- Author (1 fields)\n- Book (1 fields)\n");
		});

		it("gives a resource-scoped unit the validated state and derivations of its own resource", () => {
			expect.assertions(1);

			const result = run([namingPlugin(), notesPlugin()], [testResource("Book", noted)]);

			expect(result.files[1]?.contents).toContain("# Book (1 fields)\n\nDescribed.\n");
		});

		it("runs units in id order and canonicalizes their paths", () => {
			expect.assertions(1);

			const units = inline((registry) => {
				registry.unit(generationUnit("z.last", () => [markedFile("out/./z.md", "")]));
				registry.unit(generationUnit("a.first", () => [markedFile(String.raw`out\a.md`, "")]));
			});

			expect(run([units], [testResource("Book")]).files.map((file) => file.relativePath)).toStrictEqual([
				"out/a.md",
				"out/z.md"
			]);
		});

		it("is deterministic: the input order of resources does not change the output", () => {
			expect.assertions(1);

			const plugins = [namingPlugin(), notesPlugin()];
			const forward = run(plugins, [testResource("Author", noted), testResource("Book", noted)]);
			const backward = run(plugins, [testResource("Book", noted), testResource("Author", noted)]);

			expect(backward.files).toStrictEqual(forward.files);
		});

		it("fails when two units emit the same path", () => {
			expect.assertions(1);

			const clash = inline((registry) => {
				registry.unit(resourceUnit("a.one", () => [markedFile("out/same.md", "")]));
			});

			expect(() => run([clash], [testResource("Book"), testResource("Author")])).toThrow(
				'Duplicate generated path "out/same.md" (emitted again by unit "a.one")'
			);
		});

		it("fails when a unit emits a path outside the repository", () => {
			expect.assertions(1);

			const escaping = inline((registry) => {
				registry.unit(generationUnit("a.escape", () => [markedFile("../outside.md", "")]));
			});

			expect(() => run([escaping], [testResource("Book")])).toThrow("escapes the repository root");
		});

		describe("unit requirements", () => {
			const requiring = inline((registry) => {
				registry.requireUnit("docs.page", (resource) => resource.generate["docs"] === true);
			});

			it("fail the run when a resource needs a unit nobody registered", () => {
				expect.assertions(1);

				expect(() => run([requiring], [testResource("Book", { generate: { docs: true } })])).toThrow(
					'Resource "Book" requires generation unit "docs.page", which is not registered'
				);
			});

			it("are ignored when no resource needs the unit", () => {
				expect.assertions(1);

				expect(run([requiring], [testResource("Book")]).files).toStrictEqual([]);
			});
		});

		describe("when a resource is invalid", () => {
			const calls: string[] = [];
			const recording = inline((registry) => {
				registry.derivation(defineDerivation<string>("inline.recorded"), {
					compute: ({ resource }) => {
						calls.push(`derive ${resource.entity}`);

						return resource.entity;
					}
				});
				registry.unit(
					resourceUnit("inline.recorded", ({ resource }) => {
						calls.push(`emit ${resource.entity}`);

						return [];
					})
				);
			});
			const resources = [
				testResource("Author", { generate: { notes: true } }),
				testResource("Book"),
				testResource("Loan", { generate: { notes: true } })
			];

			it("reports the diagnostics of every invalid resource in one error", () => {
				expect.assertions(1);

				const error = (() => {
					try {
						return run([namingPlugin(), notesPlugin(), recording], resources);
					} catch (caught) {
						return caught;
					}
				})();

				expect(
					(error as ResourceValidationError).diagnostics.map((diagnostic) => diagnostic.resource)
				).toStrictEqual(["Author", "Loan"]);
			});

			it("derives and emits nothing, not even for the valid resources", () => {
				expect.assertions(2);

				calls.length = 0;

				expect(() => run([namingPlugin(), notesPlugin(), recording], resources)).toThrow(
					ResourceValidationError
				);
				expect(calls).toStrictEqual([]);
			});
		});
	});
});
