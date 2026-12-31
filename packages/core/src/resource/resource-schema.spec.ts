import { type } from "arktype";
import { describe, expect, it } from "vitest";

import { ResourceValidationError } from "./diagnostics.ts";
import { applySchema, constraintNameOf, parseResourceSchema } from "./resource-schema.ts";

const FILE = "resources/book.yaml";

function diagnosticsOf(raw: unknown): unknown {
	try {
		parseResourceSchema(raw, FILE);
	} catch (error) {
		if (error instanceof ResourceValidationError) {
			return error.diagnostics;
		}
	}

	return undefined;
}

describe("resource-schema", () => {
	describe(parseResourceSchema, () => {
		it("accepts a document that uses the whole core vocabulary", () => {
			expect.assertions(1);

			const document = {
				entity: "Book",
				enums: { format: { typeName: "BookFormat", values: ["hardcover", "paperback"] } },
				fields: {
					format: { enum: "format", type: "enum" },
					pages: { default: 1, nullable: true, type: "integer", validate: ["positive", { max: 5000 }] },
					title: { required: true, type: "string", validate: [{ maxLength: 200 }] }
				},
				generate: { docs: true },
				identity: { id: true },
				schemaVersion: 1
			};

			expect(parseResourceSchema(document, FILE)).toStrictEqual(document);
		});

		it("keeps the keys it does not know, for plugins to interpret", () => {
			expect.assertions(1);

			const document = {
				entity: "Book",
				enums: { format: { typeName: "BookFormat", values: ["hardcover"], verbose: true } },
				fields: { title: { label: "Title", type: "string" } },
				generate: {},
				identity: { id: false, strategy: "isbn" },
				shelf: "fiction"
			};

			expect(parseResourceSchema(document, FILE)).toStrictEqual(document);
		});

		it("reports every problem of the document, each with its location", () => {
			expect.assertions(1);

			const document = { entity: "Book", fields: { title: { type: "text" } }, generate: {} };

			expect(diagnosticsOf(document)).toStrictEqual([
				{
					field: "title",
					file: FILE,
					message: 'fields.title.type must be "boolean", "datetime", "enum", "integer", "number" or "string"',
					resource: "Book"
				},
				{ file: FILE, message: "identity must be an object (was missing)", resource: "Book" }
			]);
		});

		it.each([
			[
				"a validator object with two keys",
				{ fields: { title: { type: "string", validate: [{ max: 1, min: 0 }] } } }
			],
			["an empty validator name", { fields: { title: { type: "string", validate: [""] } } }],
			["an unsupported schema version", { schemaVersion: 2 }],
			["an empty entity", { entity: "" }],
			["a generate bag that is not an object", { generate: true }]
		])("rejects %s", (_label, overrides) => {
			expect.assertions(1);

			const document = { entity: "Book", fields: {}, generate: {}, identity: { id: true }, ...overrides };

			expect(() => parseResourceSchema(document, FILE)).toThrow(ResourceValidationError);
		});

		it.each([[undefined], ["Book"], [{ entity: 42 }]])("names the resource (unknown) for %j", (raw) => {
			expect.assertions(1);

			expect(diagnosticsOf(raw)).toStrictEqual(
				expect.arrayContaining([expect.objectContaining({ resource: "(unknown)" })])
			);
		});
	});

	describe(applySchema, () => {
		const shelf = type({ label: "string" });

		it("returns the parsed value", () => {
			expect.assertions(1);

			expect(applySchema(shelf, { label: "fiction" }, { file: FILE, resource: "Book" })).toStrictEqual({
				ok: true,
				value: { label: "fiction" }
			});
		});

		it("returns diagnostics for the given resource", () => {
			expect.assertions(1);

			expect(applySchema(shelf, {}, { file: FILE, resource: "Book" })).toStrictEqual({
				diagnostics: [{ file: FILE, message: "label must be a string (was missing)", resource: "Book" }],
				ok: false
			});
		});
	});

	describe(constraintNameOf, () => {
		it.each([
			["positive", "positive"],
			[{ max: 5000 }, "max"]
		])("names the constraint of %j", (validator, expected) => {
			expect.assertions(1);

			expect(constraintNameOf(validator)).toBe(expected);
		});
	});
});
