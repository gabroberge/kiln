import type { Plugin } from "@gabroberge/kiln-core";
import { GENERATED_CODE_MARKER, generationUnit } from "@gabroberge/kiln-core";
import { standardConstraints } from "@gabroberge/kiln-core/constraints";
import type { ResourceDocument } from "@gabroberge/kiln-core/engine";
import { generate } from "@gabroberge/kiln-core/engine";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { RelationalPluginOptions } from "./relational-plugin.ts";
import { relationalPlugin } from "./relational-plugin.ts";
import type { RelationalTable } from "./relational-table.ts";
import { inverseReferencesOf, relationalTablesOf } from "./relational-table.ts";

interface Probe {
	inverses: Record<string, string[]>;
	tables: RelationalTable[];
}

interface RawResource {
	readonly entity: string;
	readonly [key: string]: unknown;
}

const CATEGORY = {
	entity: "Category",
	fields: { name: { required: true, type: "string" } },
	generate: {},
	identity: { id: true }
};

const PRODUCT = {
	entity: "Product",
	enums: { status: { typeName: "ProductStatus", values: ["draft", "on-sale"] } },
	fields: {
		categoryId: { references: { inverse: "products", resource: "Category" }, required: true, type: "integer" },
		discontinuedOn: { nullable: true, type: "datetime" },
		sku: { required: true, type: "string", unique: true, validate: [{ maxLength: 32 }] },
		status: { default: "draft", enum: "status", type: "enum" }
	},
	generate: {},
	identity: { id: true }
};

function document(raw: RawResource): ResourceDocument {
	return { raw, sourceFile: `resources/${raw.entity.toLowerCase()}.yaml` };
}

/** Writes what the relational plugin derived, so that a test can read it. */
function probePlugin(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "probe",
		register(registry): void {
			registry.unit(
				generationUnit("probe.tables", (context) => {
					const tables = relationalTablesOf(context);

					const inverses = Object.fromEntries(
						tables.map((table) => [
							table.entity,
							inverseReferencesOf(tables, table.entity).map(
								(inverse) => `${inverse.property}: ${inverse.table.entity}.${inverse.column.field}`
							)
						])
					);

					const probe: Probe = { inverses, tables };

					return [
						{
							contents: `// ${GENERATED_CODE_MARKER}\n${JSON.stringify(probe)}`,
							relativePath: "probe/tables.txt"
						}
					];
				})
			);
			registry.ownedRoot(() => ["probe"]);
		}
	};
}

describe("relational plugin", () => {
	let project: string;

	function describeTables(raws: readonly RawResource[], options?: RelationalPluginOptions): Probe {
		generate({
			documents: raws.map(document),
			plugins: [standardConstraints(), relationalPlugin(options), probePlugin()],
			repoRoot: project,
			srcRoot: "src"
		});

		const [, json = ""] = fs.readFileSync(path.join(project, "probe/tables.txt"), "utf8").split("\n");

		return JSON.parse(json) as Probe;
	}

	function tableOf(raw: RawResource, options?: RelationalPluginOptions): RelationalTable | undefined {
		return describeTables([CATEGORY, raw], options).tables.find((table) => table.entity === raw.entity);
	}

	beforeEach(() => {
		project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "kiln-relational-")));
	});

	afterEach(() => {
		fs.rmSync(project, { force: true, recursive: true });
	});

	it("describes a resource as a table", () => {
		expect.assertions(1);

		expect(tableOf(PRODUCT)).toStrictEqual({
			columns: [
				{
					field: "categoryId",
					name: "category_id",
					nullable: false,
					reference: { entity: "Category", inverse: "products", property: "category" },
					type: "integer",
					unique: false
				},
				{ field: "discontinuedOn", name: "discontinued_on", nullable: true, type: "datetime", unique: false },
				{ field: "sku", maxLength: 32, name: "sku", nullable: false, type: "string", unique: true },
				{
					default: "draft",
					enumValues: ["draft", "on-sale"],
					field: "status",
					name: "status",
					nullable: false,
					type: "enum",
					unique: false
				}
			],
			entity: "Product",
			identifier: "integer",
			name: "product"
		});
	});

	it("takes the table name and the timestamps from the resource", () => {
		expect.assertions(2);

		const table = tableOf({ ...CATEGORY, entity: "GiftCard", table: "gift_cards", timestamps: true });

		expect(table?.name).toBe("gift_cards");
		expect(table?.timestamps).toStrictEqual({ createdAt: "created_at", updatedAt: "updated_at" });
	});

	it("lets a column be null when a row can be created without a value for it", () => {
		expect.assertions(1);

		const fields = {
			notes: { type: "string" },
			position: { default: 0, type: "integer" },
			title: { required: true, type: "string" }
		};

		const nullable = tableOf({ ...CATEGORY, entity: "Shelf", fields })?.columns.map(
			(column) => `${column.field}: ${String(column.nullable)}`
		);

		expect(nullable).toStrictEqual(["notes: true", "position: false", "title: false"]);
	});

	it("derives the table name from the entity", () => {
		expect.assertions(1);

		expect(tableOf({ ...CATEGORY, entity: "GiftCard" })?.name).toBe("gift_card");
	});

	it("gives no identifier to a resource without one", () => {
		expect.assertions(1);

		expect(tableOf({ ...CATEGORY, entity: "Tag", identity: { id: false } })).not.toHaveProperty("identifier");
	});

	it("stores identifiers as configured", () => {
		expect.assertions(1);

		const fields = { categoryId: { references: { resource: "Category" }, type: "string" } };

		expect(tableOf({ ...PRODUCT, fields }, { identifier: "uuid" })?.identifier).toBe("uuid");
	});

	it("names a reference with as", () => {
		expect.assertions(1);

		const fields = { parent: { references: { as: "parentCategory", resource: "Category" }, type: "integer" } };

		expect(tableOf({ ...PRODUCT, fields })?.columns[0]?.reference).toStrictEqual({
			entity: "Category",
			property: "parentCategory"
		});
	});

	it("lists the inverse of each reference on the resource it points to", () => {
		expect.assertions(1);

		expect(describeTables([CATEGORY, PRODUCT]).inverses).toStrictEqual({
			Category: ["products: Product.categoryId"],
			Product: []
		});
	});

	describe("validation", () => {
		function refuses(fields: object, extras: object = {}): string {
			try {
				describeTables([CATEGORY, { ...PRODUCT, ...extras, fields }]);
			} catch (error) {
				return String(error);
			}

			return "accepted";
		}

		it("refuses a field named after the identifier", () => {
			expect.assertions(1);

			expect(refuses({ id: { type: "integer" } })).toContain('"id" is the name of the identifier');
		});

		it("refuses a field that timestamps already record", () => {
			expect.assertions(1);

			expect(refuses({ createdAt: { type: "datetime" } }, { timestamps: true })).toContain(
				'"createdAt" is recorded by timestamps'
			);
		});

		it("refuses a reference it cannot name", () => {
			expect.assertions(1);

			expect(refuses({ parent: { references: { resource: "Category" }, type: "integer" } })).toContain(
				'references needs "as": the field name does not end with "Id"'
			);
		});

		it("refuses a reference to something that is not a resource", () => {
			expect.assertions(1);

			expect(refuses({ shelfId: { references: { resource: "Shelf" }, type: "integer" } })).toContain(
				'references "Shelf", which is not a resource'
			);
		});

		it("refuses a reference whose type is not the type of identifiers", () => {
			expect.assertions(1);

			expect(refuses({ categoryId: { references: { resource: "Category" }, type: "string" } })).toContain(
				"references an identifier and must be of type integer"
			);
		});

		it("refuses a reference reachable under a name the resource already uses", () => {
			expect.assertions(1);

			const fields = {
				category: { type: "string" },
				categoryId: { references: { resource: "Category" }, type: "integer" }
			};

			expect(refuses(fields)).toContain('is reachable as "category", a name already used on "Product"');
		});

		it("refuses an inverse the referenced resource already uses", () => {
			expect.assertions(1);

			const fields = { categoryId: { references: { inverse: "name", resource: "Category" }, type: "integer" } };

			expect(refuses(fields)).toContain('names the inverse "name", already used on "Category"');
		});
	});
});
