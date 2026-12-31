import { type } from "arktype";
import { describe, expect, it } from "vitest";

import { defineConstraint, defineInterpretation, defineResourceSchema, resourceUnit } from "../plugin/index.ts";
import type { Plugin, PluginRegistry, ValidatedResource } from "../plugin/index.ts";
import type { Diagnostic, Resource } from "../resource/index.ts";
import { ResourceValidationError, createResourceCollection } from "../resource/index.ts";
import { HEADING, NAMING, namingPlugin, NOTES, notesPlugin } from "../testing/plugins.ts";
import { testResource } from "../testing/resources.ts";
import { createGenerator } from "./generator.ts";

const POSITIVE = defineConstraint({
	description: "Greater than zero.",
	fieldTypes: ["integer", "number"],
	name: "positive"
});
const WORDING = defineInterpretation<undefined, string>("fixture.wording");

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

		it("defines no constraint of its own", () => {
			expect.assertions(1);

			expect(createGenerator([]).constraints.names()).toStrictEqual([]);
		});

		it("lets one plugin define a constraint and others interpret it, each for its own output", () => {
			expect.assertions(2);

			const SIGN = defineInterpretation<undefined, string>("fixture.sign");
			const vocabulary = inline((registry) => {
				registry.constraint(POSITIVE);
			}, "vocabulary");
			const wording = inline((registry) => {
				registry.interpretConstraint(WORDING, POSITIVE, () => "greater than zero");
			}, "wording");
			const sign = inline((registry) => {
				registry.interpretConstraint(SIGN, POSITIVE, () => "> 0");
			}, "sign");

			const { constraints } = createGenerator([wording, vocabulary, sign]);

			expect(constraints.interpret(WORDING, "positive", undefined)).toBe("greater than zero");
			expect(constraints.interpret(SIGN, "positive", undefined)).toBe("> 0");
		});

		it("refuses two plugins interpreting a constraint for the same output", () => {
			expect.assertions(1);

			const first = inline((registry) => {
				registry.interpretConstraint(WORDING, POSITIVE, () => "greater than zero");
			}, "first");
			const second = inline((registry) => {
				registry.interpretConstraint(WORDING, POSITIVE, () => "positive");
			}, "second");

			expect(() => createGenerator([first, second])).toThrow(
				'Constraint "positive" already has a "fixture.wording" interpretation'
			);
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
				srcRoot: "src",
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
				srcRoot: "src",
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
				registry.constraint(POSITIVE);
			});
			const resource = testResource("Book", {
				enums: { format: { typeName: "BookFormat", values: ["hardcover"] } },
				fields: { format: { enum: "format", type: "enum" }, pages: { type: "integer", validate: ["positive"] } }
			});

			expect(createGenerator([constraints]).validate(resource).ids()).toStrictEqual([]);
		});

		it("reports a constraint declared against its definition", () => {
			expect.assertions(1);

			const constraints = inline((registry) => {
				registry.constraint(POSITIVE);
			});
			const resource = testResource("Book", {
				fields: {
					pages: { type: "integer", validate: [{ positive: 3 }] },
					title: { type: "string", validate: ["positive"] }
				}
			});

			expect(diagnosticsOf(() => createGenerator([constraints]).validate(resource))).toStrictEqual([
				{
					field: "pages",
					file: "resources/book.yaml",
					message: 'constraint "positive" takes no argument',
					resource: "Book"
				},
				{
					field: "title",
					file: "resources/book.yaml",
					message: 'constraint "positive" applies to integer, number fields, not string',
					resource: "Book"
				}
			]);
		});

		it("reports a constraint without an interpretation a plugin requires for the resource", () => {
			expect.assertions(2);

			const EVEN = defineConstraint({ description: "Divisible by two.", name: "even" });
			const plugin = inline((registry) => {
				registry.constraint(POSITIVE);
				registry.constraint(EVEN);
				registry.interpretConstraint(WORDING, POSITIVE, () => "greater than zero");
				registry.requireInterpretation(WORDING, (resource) => resource.generate["wording"] === true);
			});
			const fields = { pages: { type: "integer", validate: ["positive", "even"] } } as const;
			const requiring = createGenerator([plugin]);

			expect(
				diagnosticsOf(() => requiring.validate(testResource("Book", { fields, generate: { wording: true } })))
			).toStrictEqual([
				{
					field: "pages",
					file: "resources/book.yaml",
					message: 'constraint "even" has no "fixture.wording" interpretation',
					resource: "Book"
				}
			]);
			expect(requiring.validate(testResource("Book", { fields })).ids()).toStrictEqual([]);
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
