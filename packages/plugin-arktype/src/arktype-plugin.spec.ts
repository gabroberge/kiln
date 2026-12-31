import type { Plugin } from "@gabroberge/kiln-core";
import { defineConstraint } from "@gabroberge/kiln-core";
import { standardConstraints } from "@gabroberge/kiln-core/constraints";
import type { ResourceDocument } from "@gabroberge/kiln-core/engine";
import { createGenerator, generate } from "@gabroberge/kiln-core/engine";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ArktypePluginOptions } from "./arktype-plugin.ts";
import { ARKTYPE_EXPRESSION, arktypePlugin } from "./arktype-plugin.ts";

type Schema = (data: unknown) => unknown;

const PACKAGE_ROOT = path.resolve(import.meta.dirname, "..");

const PRODUCT = {
	arktype: { update: { required: ["version"] } },
	entity: "Product",
	enums: { status: { typeName: "ProductStatus", values: ["draft", "on-sale"] } },
	fields: {
		discontinuedOn: { nullable: true, type: "datetime" },
		name: { required: true, type: "string", validate: ["notBlank", { maxLength: 80 }] },
		price: { required: true, type: "number", validate: [{ min: 0 }] },
		status: { enum: "status", type: "enum" },
		stock: { type: "integer", validate: [{ min: 0 }, { max: 500 }] },
		version: { type: "integer" }
	},
	generate: { arktype: true },
	identity: { id: true }
};

const PRODUCT_SCHEMA = `// GENERATED CODE - DO NOT MODIFY
import type { Type } from "arktype";
import { type } from "arktype";

export interface CreateProduct {
	discontinuedOn?: string | null;
	name: string;
	price: number;
	status?: "draft" | "on-sale";
	stock?: number;
	version?: number;
}

export const createProductSchema: Type<CreateProduct> = type({
	"discontinuedOn?": "string.date.iso | null",
	name: "/\\\\S/ & string <= 80",
	price: "number >= 0",
	"status?": "'draft' | 'on-sale'",
	"stock?": "number.integer >= 0 & number.integer <= 500",
	"version?": "number.integer"
});

export interface UpdateProduct extends Partial<CreateProduct> {
	version: number;
}

export const updateProductSchema: Type<UpdateProduct> = createProductSchema.partial().merge({
	version: "number.integer"
});
`;

function document(raw: object): ResourceDocument {
	return { raw, sourceFile: "resources/product.yaml" };
}

describe("arktype plugin", () => {
	let project: string;

	function generateProduct(raw: object, options?: ArktypePluginOptions, plugins: readonly Plugin[] = []): void {
		generate({
			documents: [document(raw)],
			plugins: [standardConstraints(), arktypePlugin(options), ...plugins],
			repoRoot: project,
			srcRoot: "src"
		});
	}

	async function schemaOf(name: string): Promise<Schema> {
		const module = (await import(path.join(project, "src/schemas/product.schema.ts"))) as Record<string, Schema>;
		const schema = module[name];

		if (schema === undefined) {
			throw new Error(`The generated module does not export "${name}"`);
		}

		return (data) => String(schema(data));
	}

	// The project stays inside the package so that the generated module resolves arktype.
	beforeEach(() => {
		project = fs.mkdtempSync(path.join(PACKAGE_ROOT, ".tmp-arktype-"));
	});

	afterEach(() => {
		fs.rmSync(project, { force: true, recursive: true });
	});

	it("generates the create and update schemas of a resource", () => {
		expect.assertions(1);

		generateProduct(PRODUCT);

		expect(fs.readFileSync(path.join(project, "src/schemas/product.schema.ts"), "utf8")).toBe(PRODUCT_SCHEMA);
	});

	it("generates nothing for a resource that does not ask for schemas", () => {
		expect.assertions(1);

		generateProduct({ ...PRODUCT, generate: {} });

		expect(fs.existsSync(path.join(project, "src/schemas"))).toBe(false);
	});

	it("names the file after the entity, in the configured directory", () => {
		expect.assertions(1);

		generateProduct({ ...PRODUCT, arktype: {}, entity: "GiftCard" }, { directory: "validation" });

		expect(fs.existsSync(path.join(project, "src/validation/gift-card.schema.ts"))).toBe(true);
	});

	describe("the create schema", () => {
		it("accepts the required fields alone", async () => {
			expect.assertions(1);

			generateProduct(PRODUCT);

			const create = await schemaOf("createProductSchema");

			expect(create({ name: "Kettle", price: 24.5 })).toBe("[object Object]");
		});

		it("refuses a missing required field", async () => {
			expect.assertions(1);

			generateProduct(PRODUCT);

			const create = await schemaOf("createProductSchema");

			expect(create({ price: 24.5 })).toBe("name must be a string (was missing)");
		});

		it("applies the constraints of each field", async () => {
			expect.assertions(4);

			generateProduct(PRODUCT);

			const create = await schemaOf("createProductSchema");
			const valid = { name: "Kettle", price: 24.5 };

			expect(create({ ...valid, name: "   " })).toMatch(/^name must be matched by/);
			expect(create({ ...valid, name: "k".repeat(81) })).toMatch(/^name must be at most 80 characters/);
			expect(create({ ...valid, stock: 501 })).toMatch(/^stock must be at most 500/);
			expect(create({ ...valid, status: "sold" })).toMatch(/^status must be "draft" or "on-sale"/);
		});

		it("accepts null only for a nullable field", async () => {
			expect.assertions(2);

			generateProduct(PRODUCT);

			const create = await schemaOf("createProductSchema");
			const valid = { name: "Kettle", price: 24.5 };

			expect(create({ ...valid, discontinuedOn: null })).toBe("[object Object]");
			expect(create({ ...valid, stock: null })).toMatch(/^stock must be a number/);
		});
	});

	describe("the update schema", () => {
		it("accepts any subset of the fields", async () => {
			expect.assertions(1);

			generateProduct({ ...PRODUCT, arktype: {} });

			const update = await schemaOf("updateProductSchema");

			expect(update({ stock: 3 })).toBe("[object Object]");
		});

		it("keeps the constraints of the fields it receives", async () => {
			expect.assertions(1);

			generateProduct({ ...PRODUCT, arktype: {} });

			const update = await schemaOf("updateProductSchema");

			expect(update({ price: -1 })).toMatch(/^price must be non-negative/);
		});

		it("requires the fields listed in arktype.update.required", async () => {
			expect.assertions(2);

			generateProduct(PRODUCT);

			const update = await schemaOf("updateProductSchema");

			expect(update({ stock: 3 })).toBe("version must be a number (was missing)");
			expect(update({ stock: 3, version: 2 })).toBe("[object Object]");
		});
	});

	describe("validation", () => {
		it("refuses an update requirement that is not a field", () => {
			expect.assertions(1);

			expect(() => {
				generateProduct({ ...PRODUCT, arktype: { update: { required: ["sku"] } } });
			}).toThrow('arktype.update.required names "sku", which is not a field');
		});

		it("leaves a constraint declared against its definition to Kiln", () => {
			expect.assertions(1);

			const fields = { name: { type: "string", validate: [{ min: 1 }] } };

			expect(() => {
				generateProduct({ ...PRODUCT, arktype: {}, fields });
			}).toThrow('constraint "min" applies to integer, number fields, not string');
		});

		it("refuses an enum field without an enum when schemas are generated", () => {
			expect.assertions(1);

			const fields = { status: { type: "enum" } };

			expect(() => {
				generateProduct({ ...PRODUCT, arktype: {}, fields });
			}).toThrow("an enum field names an entry of the resource's enums");
		});
	});

	describe("constraints", () => {
		const EVEN = defineConstraint({ description: "Divisible by two.", fieldTypes: ["integer"], name: "even" });
		const fields = { stock: { required: true, type: "integer", validate: ["even"] } };

		function vocabulary(register: Plugin["register"]): Plugin {
			return { generationIdentity: 1, name: "fixture-vocabulary", register };
		}

		it("defines none: the vocabulary comes from other plugins", () => {
			expect.assertions(1);

			expect(createGenerator([arktypePlugin()]).constraints.names()).toStrictEqual([]);
		});

		it("refuses a constraint without an expression on a resource that generates schemas", () => {
			expect.assertions(2);

			const defined = vocabulary((registry) => {
				registry.constraint(EVEN);
			});

			expect(() => {
				generateProduct({ ...PRODUCT, arktype: {}, fields }, {}, [defined]);
			}).toThrow('constraint "even" has no "arktype.expression" interpretation');
			expect(() => {
				generateProduct({ ...PRODUCT, arktype: {}, fields, generate: {} }, {}, [defined]);
			}).not.toThrow();
		});

		it("uses the expression another plugin gives to a constraint of its own", async () => {
			expect.assertions(2);

			const interpreted = vocabulary((registry) => {
				registry.constraint(EVEN);
				registry.interpretConstraint(ARKTYPE_EXPRESSION, EVEN, (_argument, { base }) => `${base} % 2`);
			});

			generateProduct({ ...PRODUCT, arktype: {}, fields }, {}, [interpreted]);

			const create = await schemaOf("createProductSchema");

			expect(create({ stock: 4 })).not.toMatch(/must be/);
			expect(create({ stock: 3 })).toMatch(/^stock must be even/);
		});
	});
});
