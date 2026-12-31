import { type } from "arktype";
import { describe, expect, it } from "vitest";

import { createGenerator } from "../generator/index.ts";
import { defineConstraint, defineResourceSchema } from "../plugin/index.ts";
import type { Plugin } from "../plugin/index.ts";
import { namingPlugin, notesPlugin } from "../testing/plugins.ts";
import { describeAuthoring } from "./authoring-contract.ts";

function shelvingPlugin(shelfDescription: string): Plugin {
	const SHELVING = defineResourceSchema(
		"fixture.shelving",
		type({ "+": "ignore", "shelf?": type("string > 0").describe(shelfDescription) })
	);

	return {
		generationIdentity: 1,
		name: "fixture-shelving",
		register(registry): void {
			registry.schema(SHELVING);
		}
	};
}

describe("authoring contract", () => {
	describe(describeAuthoring, () => {
		it("describes the core vocabulary as JSON Schema", () => {
			expect.assertions(2);

			const { core } = describeAuthoring(createGenerator([]));

			expect(core).toMatchObject({
				properties: {
					entity: { minLength: 1, type: "string" },
					fields: {
						additionalProperties: {
							properties: {
								nullable: { description: "whether null is an accepted value", type: "boolean" },
								type: { enum: ["boolean", "datetime", "enum", "integer", "number", "string"] }
							},
							required: ["type"]
						}
					},
					identity: { required: ["id"] }
				},
				type: "object"
			});
			expect(core["required"]).toStrictEqual(["entity", "fields", "generate", "identity"]);
		});

		it("lists the schema of every registered handle in id order", () => {
			expect.assertions(2);

			const contract = describeAuthoring(
				createGenerator([shelvingPlugin("where the resource is shelved"), namingPlugin(), notesPlugin()])
			);

			expect(contract.extensions.map((extension) => extension.id)).toStrictEqual([
				"fixture.notes",
				"fixture.shelving"
			]);
			expect(contract.extensions[0]?.schema).toMatchObject({
				properties: {
					generate: { properties: { notes: { type: "boolean" } } },
					summary: { type: "string" }
				}
			});
		});

		it("follows the schema: there is no second description to keep in step", () => {
			expect.assertions(2);

			const before = describeAuthoring(createGenerator([shelvingPlugin("where the resource is shelved")]));
			const after = describeAuthoring(createGenerator([shelvingPlugin("the aisle and row of the resource")]));

			expect(before.extensions[0]?.schema).toMatchObject({
				properties: { shelf: { description: "where the resource is shelved", minLength: 1 } }
			});
			expect(after.extensions[0]?.schema).toMatchObject({
				properties: { shelf: { description: "the aisle and row of the resource" } }
			});
		});

		it("lists semantic constraints and the definitions of field constraints", () => {
			expect.assertions(2);

			const ISBN = defineConstraint({
				argument: type("10 | 13"),
				description: "The value is an ISBN of that many digits.",
				fieldTypes: ["string"],
				name: "isbn"
			});

			const rules: Plugin = {
				generationIdentity: 1,
				name: "fixture-rules",
				register(registry): void {
					registry.constraint(ISBN);
				}
			};

			const contract = describeAuthoring(createGenerator([namingPlugin(), notesPlugin(), rules]));

			expect(contract.semanticConstraints).toStrictEqual([
				{
					description: "A resource that generates a note describes itself.",
					id: "fixture.notes.summary",
					owner: "fixture.notes",
					requires: [{ path: "summary" }],
					when: { equals: true, path: "generate.notes" }
				}
			]);
			expect(contract.constraints).toStrictEqual([
				{
					argument: "10 or 13",
					description: "The value is an ISBN of that many digits.",
					fieldTypes: ["string"],
					name: "isbn"
				}
			]);
		});

		it("is plain JSON", () => {
			expect.assertions(1);

			const contract = describeAuthoring(createGenerator([namingPlugin(), notesPlugin()]));

			expect(JSON.parse(JSON.stringify(contract))).toStrictEqual(contract);
		});
	});
});
