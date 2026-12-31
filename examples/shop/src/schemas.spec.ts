import { type } from "arktype";
import { describe, expect, it } from "vitest";

import type { CreateProduct, UpdateProduct } from "./generated/schemas/product.schema.ts";
import { createProductSchema, updateProductSchema } from "./generated/schemas/product.schema.ts";

const KETTLE: CreateProduct = { categoryId: 2, name: "Kettle", price: 24.5, sku: "KET-01" };

describe("generated product schemas", () => {
	it("accept what creates a product", () => {
		expect.assertions(1);

		expect(createProductSchema(KETTLE)).toStrictEqual(KETTLE);
	});

	it("refuse a creation that leaves a required field out", () => {
		expect.assertions(1);

		const { sku: _sku, ...incomplete } = KETTLE;

		expect(createProductSchema(incomplete)).toBeInstanceOf(type.errors);
	});

	it("accept a partial update that carries the version", () => {
		expect.assertions(1);

		const update: UpdateProduct = { stock: 12, version: 3 };

		expect(updateProductSchema(update)).toStrictEqual(update);
	});

	it("refuse an update without the version", () => {
		expect.assertions(1);

		expect(updateProductSchema({ stock: 12 })).toBeInstanceOf(type.errors);
	});
});
