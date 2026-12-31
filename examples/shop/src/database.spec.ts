import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { relations } from "./generated/db/relations.ts";
import { product } from "./generated/db/schema.ts";

// A mock database builds queries without a connection: nothing here reaches a database.
const database = drizzle.mock({ relations });

describe("generated tables", () => {
	it("map a resource to its table and each field to its column", () => {
		expect.assertions(2);

		const { columns, name } = getTableConfig(product);

		expect(name).toBe("products");
		expect(columns.map((column) => column.name)).toStrictEqual([
			"id",
			"name",
			"sku",
			"price",
			"status",
			"stock",
			"discontinued_on",
			"category_id",
			"version",
			"created_at",
			"updated_at"
		]);
	});

	it("carry the constraints of a column", () => {
		expect.assertions(3);

		expect(product.sku).toMatchObject({ isUnique: true, notNull: true });
		expect(product.status).toMatchObject({ default: "draft", enumValues: ["draft", "on-sale", "retired"] });
		expect(product.discontinuedOn).toMatchObject({ notNull: false });
	});

	it("insert a row from what a creation provides", () => {
		expect.assertions(1);

		const insert = database
			.insert(product)
			.values({ categoryId: 2, name: "Kettle", price: 24.5, sku: "KET-01" })
			.toSQL();

		expect(insert.sql).toContain('insert into "products"');
	});
});

describe("generated relations", () => {
	it("join a product with its category", () => {
		expect.assertions(1);

		const query = database.query.product.findMany({ with: { category: true } }).toSQL();

		expect(query.sql).toContain('from "categories" as "d1" where "d0"."category_id" = "d1"."id"');
	});

	it("join a category with its products", () => {
		expect.assertions(1);

		const query = database.query.category.findMany({ with: { products: true } }).toSQL();

		expect(query.sql).toContain('from "products" as "d1" where "d0"."id" = "d1"."category_id"');
	});
});
