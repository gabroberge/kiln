import "reflect-metadata";

import { Sequelize } from "sequelize-typescript";
import { beforeEach, describe, expect, it } from "vitest";

import { Category } from "./generated/models/category.model.ts";
import { models } from "./generated/models/index.ts";
import { Product } from "./generated/models/product.model.ts";

describe("generated models", () => {
	// Registering the models needs no connection: nothing here reaches a database.
	beforeEach(() => {
		new Sequelize({ dialect: "postgres", models });
	});

	it("map a resource to its table", () => {
		expect.assertions(2);

		expect(Product.tableName).toBe("products");
		expect(Category.tableName).toBe("categories");
	});

	it("map each field to its column", () => {
		expect.assertions(1);

		const columns = Object.values(Product.getAttributes()).map((attribute) => attribute.field);

		expect(columns).toStrictEqual([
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

		const { discontinuedOn, sku, status } = Product.getAttributes();

		expect(sku).toMatchObject({ allowNull: false, unique: true });
		expect(status).toMatchObject({ allowNull: false, defaultValue: "draft" });
		expect(discontinuedOn).toMatchObject({ allowNull: true });
	});

	it("associate a product with its category, and a category with its products", () => {
		expect.assertions(2);

		expect(Product.associations["category"]?.target).toBe(Category);
		expect(Category.associations["products"]?.target).toBe(Product);
	});

	it("build a row with the defaults of its columns", () => {
		expect.assertions(1);

		const kettle = Product.build({ categoryId: 2, name: "Kettle", price: 24.5, sku: "KET-01" });

		expect(kettle.toJSON()).toMatchObject({ sku: "KET-01", status: "draft", stock: 0, version: 1 });
	});
});
