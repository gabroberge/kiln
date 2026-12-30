import { type } from "arktype";
import { describe, expect, it } from "vitest";

import { defineConstraint } from "./constraints.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { ResourceValidationError } from "./diagnostics.ts";
import { createGenerator } from "./generator.ts";
import type { Plugin, PluginRegistry } from "./plugin.ts";
import { resourceUnit } from "./plugin.ts";
import { createResourceCollection } from "./resource-collection.ts";
import type { Resource } from "./resource.ts";
import type { ValidatedResource } from "./schema-handles.ts";
import { defineResourceSchema } from "./schema-handles.ts";
import { HEADING, NAMING, namingPlugin, NOTES, notesPlugin } from "./testing/plugins.ts";
import { testResource } from "./testing/resources.ts";

const POSITIVE = defineConstraint<undefined, string>("positive");

function diagnosticsOf(run: () => unknown): readonly Diagnostic[] {
	try {
		run();
	} catch (error) {
		if (error instanceof ResourceValidationError) {
			return error.diagnostics;
		}

		throw error;
	}

	return [];
}

function inline(register: (registry: PluginRegistry) => void, name = "inline"): Plugin {
	return { generationIdentity: 1, name, register };
}

describe("generator", () => {
	describe(createGenerator, () => {
		it("exposes what the composition registered, in stable order", () => {
			expect.assertions(5);

			const generator = createGenerator([notesPlugin(), namingPlugin()]);

			expect(generator.units.map((unit) => unit.id)).toStrictEqual([
				"fixture.notes.index",
				"fixture.notes.resource"
			]);
			expect(generator.schemas).toStrictEqual([NOTES]);
			expect(generator.derivationIds()).toStrictEqual([HEADING.id]);
			expect(generator.concerns.ids()).toStrictEqual([NAMING.id]);
			expect(generator.pluginIdentities.map((identity) => identity.name)).toStrictEqual([
				"fixture-notes",
				"fixture-naming"
			]);
		});

		it("publishes semantic constraints without their validator", () => {
			expect.assertions(1);

			expect(createGenerator([notesPlugin(), namingPlugin()]).semanticConstraints).toStrictEqual([
				{
					description: "A resource that generates a note describes itself.",
					id: "fixture.notes.summary",
					owner: "fixture.notes",
					requires: [{ path: "summary" }],
					when: { equals: true, path: "generate.notes" }
				}
			]);
		});

		it("fails when a required concern is missing from the composition", () => {
			expect.assertions(1);

			expect(() => createGenerator([notesPlugin()])).toThrow(
				'Required concern "fixture.naming" is not registered'
			);
		});

		it("lets one plugin replace the concern of another", () => {
			expect.assertions(1);

			const shouting = inline((registry) => {
				registry.replaceConcern(NAMING, { fileName: (entity) => entity.toUpperCase() });
			});
			const generator = createGenerator([namingPlugin(), shouting]);

			expect(generator.concerns.require(NAMING).fileName("Book")).toBe("BOOK");
		});

		it.each([
			[
				"a unit id",
				(registry: PluginRegistry): void => {
					registry.unit(resourceUnit("fixture.notes.resource", () => []));
				},
				'Generation unit "fixture.notes.resource" is already registered'
			],
			[
				"a schema id held by another handle",
				(registry: PluginRegistry): void => {
					registry.schema(defineResourceSchema(NOTES.id, type({ "+": "ignore" })));
				},
				'Schema "fixture.notes" is already registered'
			],
			[
				"a semantic constraint id",
				(registry: PluginRegistry): void => {
					registry.semanticConstraint({
						description: "Again.",
						id: "fixture.notes.summary",
						owner: NOTES.id,
						requires: [],
						when: { path: "summary" }
					});
				},
				'Semantic constraint "fixture.notes.summary" is already registered'
			]
		])("refuses a second registration of %s", (_label, register, message) => {
			expect.assertions(1);

			expect(() => createGenerator([namingPlugin(), notesPlugin(), inline(register)])).toThrow(message);
		});

		it("accepts the same schema handle registered by two plugins", () => {
			expect.assertions(1);

			const again = inline((registry) => {
				registry.schema(NOTES);
			});

			expect(createGenerator([namingPlugin(), notesPlugin(), again]).schemas).toStrictEqual([NOTES]);
		});

		it("refuses a validation rule that documents no registered constraint", () => {
			expect.assertions(1);

			const documented = inline((registry) => {
				registry.validationRule({ description: "Greater than zero.", name: "positive", owner: "inline" });
			});

			expect(() => createGenerator([documented])).toThrow(
				'Validation rule "positive" has no registered constraint'
			);
		});

		it("publishes validation rules whose constraint is registered", () => {
			expect.assertions(1);

			const documented = inline((registry) => {
				registry.constraint(POSITIVE, () => "> 0");
				registry.validationRule({
					description: "Greater than zero.",
					fieldTypes: ["integer", "number"],
					name: "positive",
					owner: "inline"
				});
			});

			expect(createGenerator([documented]).validationRules).toStrictEqual([
				{
					description: "Greater than zero.",
					fieldTypes: ["integer", "number"],
					name: "positive",
					owner: "inline"
				}
			]);
		});

		it("resolves owned roots to sorted repository-relative paths without duplicates", () => {
			expect.assertions(1);

			const roots = inline((registry) => {
				registry.ownedRoot(({ repoRoot }) => [`${repoRoot}/src/generated`, "docs/api"]);
				registry.ownedRoot(() => ["./docs/api/"]);
			});
			const resources = createResourceCollection([]);
			const context = {
				repoRoot: "/work/project",
				resources,
				srcRoot: "/work/project/src",
				validated: undefined
			};

			expect(createGenerator([roots]).ownedRoots(context as never)).toStrictEqual(["docs/api", "src/generated"]);
		});

		it("lets an owned root follow a concern", () => {
			expect.assertions(1);

			const roots = inline((registry) => {
				registry.ownedRoot(({ concerns }) => [concerns.require(NAMING).fileName("Notes")]);
			});
			const context = {
				repoRoot: "/work/project",
				resources: createResourceCollection([]),
				srcRoot: "/work/project/src",
				validated: undefined
			};

			expect(createGenerator([namingPlugin(), roots]).ownedRoots(context as never)).toStrictEqual(["notes"]);
		});
	});

	describe("validate", () => {
		const generator = createGenerator([namingPlugin(), notesPlugin()]);

		it("stores what each schema overlay parsed", () => {
			expect.assertions(2);

			const validated = generator.validate(
				testResource("Book", { generate: { notes: true }, summary: "A book." })
			);

			expect(validated.entity).toBe("Book");
			expect(validated.require(NOTES)).toMatchObject({ generate: { notes: true }, summary: "A book." });
		});

		it("reports overlay problems and skips semantic checks until they are fixed", () => {
			expect.assertions(1);

			const resource = testResource("Book", { generate: { notes: "yes" } });

			expect(diagnosticsOf(() => generator.validate(resource))).toStrictEqual([
				{ file: "resources/book.yaml", message: "generate.notes must be boolean", resource: "Book" }
			]);
		});

		it("reports an unmet semantic requirement", () => {
			expect.assertions(1);

			const resource = testResource("Book", { generate: { notes: true } });

			expect(diagnosticsOf(() => generator.validate(resource))).toStrictEqual([
				{
					file: "resources/book.yaml",
					message: "summary is required when generate.notes = true",
					resource: "Book"
				}
			]);
		});

		it("reports every semantic problem of the resource together", () => {
			expect.assertions(1);

			const strict = inline((registry) => {
				registry.validate(({ report, resource }) => {
					report(`${resource.entity} is not allowed`);
				});
			});
			const resource = testResource("Book", {
				fields: {
					format: { enum: "format", type: "enum" },
					pages: { type: "integer", validate: ["positive", { max: 10 }] }
				}
			});

			expect(diagnosticsOf(() => createGenerator([strict]).validate(resource))).toStrictEqual([
				{
					field: "format",
					file: "resources/book.yaml",
					message: 'enum "format" is not defined on this resource',
					resource: "Book"
				},
				{
					field: "pages",
					file: "resources/book.yaml",
					message: 'constraint "positive" is not registered\nregistered: (none)',
					resource: "Book"
				},
				{
					field: "pages",
					file: "resources/book.yaml",
					message: 'constraint "max" is not registered\nregistered: (none)',
					resource: "Book"
				},
				{ file: "resources/book.yaml", message: "Book is not allowed", resource: "Book" }
			]);
		});

		it("accepts a field whose enum and constraints exist", () => {
			expect.assertions(1);

			const constraints = inline((registry) => {
				registry.constraint(POSITIVE, () => "> 0");
			});
			const resource = testResource("Book", {
				enums: { format: { typeName: "BookFormat", values: ["hardcover"] } },
				fields: { format: { enum: "format", type: "enum" }, pages: { type: "integer", validate: ["positive"] } }
			});

			expect(createGenerator([constraints]).validate(resource).ids()).toStrictEqual([]);
		});

		it("runs the validator attached to a semantic constraint", () => {
			expect.assertions(1);

			const checked = inline((registry) => {
				registry.semanticConstraint({
					description: "Titles are labelled.",
					id: "inline.label",
					owner: "inline",
					requires: [],
					validate: ({ report }) => {
						report("label is missing", "title");
					},
					when: { path: "fields.<name>.label" }
				});
			});

			expect(diagnosticsOf(() => createGenerator([checked]).validate(testResource("Book")))).toStrictEqual([
				{ field: "title", file: "resources/book.yaml", message: "label is missing", resource: "Book" }
			]);
		});
	});

	describe("derive", () => {
		const generator = createGenerator([namingPlugin(), notesPlugin()]);
		let book: Resource;
		let author: Resource;

		function validatedBook(): ValidatedResource {
			book = testResource("Book");
			author = testResource("Author");

			return generator.validate(book);
		}

		it("computes the derivations of a validated resource", () => {
			expect.assertions(1);

			const validated = validatedBook();
			const derived = generator.derive(book, createResourceCollection([book, author]), validated);

			expect(derived.require(HEADING)).toBe("Book (1 fields)");
		});

		it("refuses the validated state of another resource", () => {
			expect.assertions(1);

			const validated = validatedBook();

			expect(() => generator.derive(author, createResourceCollection([book, author]), validated)).toThrow(
				'Validated state of "Book" cannot be used for resource "Author"'
			);
		});

		it("refuses a look-alike that validation did not issue", () => {
			expect.assertions(1);

			const forged = { ...validatedBook() };

			expect(() => generator.derive(book, createResourceCollection([book]), forged)).toThrow(
				'Resource "Book" has not been validated'
			);
		});

		it("refuses a resource that is not in the generation set", () => {
			expect.assertions(1);

			const validated = validatedBook();

			expect(() => generator.derive(book, createResourceCollection([author]), validated)).toThrow(
				'Resource "Book" is not in the generation set'
			);
		});
	});
});
