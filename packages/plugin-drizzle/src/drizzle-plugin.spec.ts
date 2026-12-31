import { standardConstraints } from "@gabroberge/kiln-core/constraints";
import type { ResourceDocument } from "@gabroberge/kiln-core/engine";
import { generate } from "@gabroberge/kiln-core/engine";
import type { RelationalPluginOptions } from "@gabroberge/kiln-plugin-relational";
import { relationalPlugin } from "@gabroberge/kiln-plugin-relational";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DrizzlePluginOptions } from "./drizzle-plugin.ts";
import { drizzlePlugin } from "./drizzle-plugin.ts";

interface ProjectOptions {
	drizzle?: Partial<DrizzlePluginOptions>;
	relational?: RelationalPluginOptions;
}

interface RawResource {
	readonly entity: string;
	readonly [key: string]: unknown;
}

const CATEGORY = {
	entity: "Category",
	fields: { name: { required: true, type: "string", validate: [{ maxLength: 60 }] } },
	generate: { drizzle: true },
	identity: { id: true }
};

const PRODUCT = {
	entity: "Product",
	enums: { status: { typeName: "ProductStatus", values: ["draft", "on-sale"] } },
	fields: {
		active: { default: true, type: "boolean" },
		categoryId: { references: { inverse: "products", resource: "Category" }, required: true, type: "integer" },
		discontinuedOn: { nullable: true, type: "datetime" },
		price: { required: true, type: "number" },
		sku: { required: true, type: "string", unique: true },
		status: { default: "draft", enum: "status", type: "enum" }
	},
	generate: { drizzle: true },
	identity: { id: true },
	table: "products",
	timestamps: true
};

const POSTGRESQL_PRODUCT = `// GENERATED CODE - DO NOT MODIFY
import { boolean, doublePrecision, integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { category } from "./category.table";

export const productStatus = pgEnum("products_status", ["draft", "on-sale"]);

export const product = pgTable("products", {
	id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
	active: boolean("active").notNull().default(true),
	categoryId: integer("category_id").notNull().references(() => category.id),
	discontinuedOn: timestamp("discontinued_on", { withTimezone: true }),
	price: doublePrecision("price").notNull(),
	sku: text("sku").notNull().unique(),
	status: productStatus("status").notNull().default("draft"),
	createdAt: timestamp("created_at", { withTimezone: true }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date())
});
`;

const MYSQL_PRODUCT = `// GENERATED CODE - DO NOT MODIFY
import { boolean, datetime, double, int, mysqlEnum, mysqlTable, varchar } from "drizzle-orm/mysql-core";

import { category } from "./category.table";

export const product = mysqlTable("products", {
	id: int("id").primaryKey().autoincrement(),
	active: boolean("active").notNull().default(true),
	categoryId: int("category_id").notNull().references(() => category.id),
	discontinuedOn: datetime("discontinued_on"),
	price: double("price").notNull(),
	sku: varchar("sku", { length: 255 }).notNull().unique(),
	status: mysqlEnum("status", ["draft", "on-sale"]).notNull().default("draft"),
	createdAt: datetime("created_at").notNull().$defaultFn(() => new Date()),
	updatedAt: datetime("updated_at").notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date())
});
`;

const SQLITE_PRODUCT = `// GENERATED CODE - DO NOT MODIFY
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { category } from "./category.table";

export const product = sqliteTable("products", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	active: integer("active", { mode: "boolean" }).notNull().default(true),
	categoryId: integer("category_id").notNull().references(() => category.id),
	discontinuedOn: integer("discontinued_on", { mode: "timestamp_ms" }),
	price: real("price").notNull(),
	sku: text("sku").notNull().unique(),
	status: text("status", { enum: ["draft", "on-sale"] }).notNull().default("draft"),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date())
});
`;

const RELATIONS = `// GENERATED CODE - DO NOT MODIFY
import { defineRelations } from "drizzle-orm";

import * as schema from "./schema";

export const relations = defineRelations(schema, (r) => ({
	category: {
		products: r.many.product({ from: r.category.id, to: r.product.categoryId })
	},
	product: {
		category: r.one.category({ from: r.product.categoryId, to: r.category.id })
	}
}));
`;

const SCHEMA = `// GENERATED CODE - DO NOT MODIFY
export * from "./category.table";
export * from "./product.table";
`;

function document(raw: RawResource): ResourceDocument {
	return { raw, sourceFile: `resources/${raw.entity.toLowerCase()}.yaml` };
}

describe("drizzle plugin", () => {
	let project: string;

	function generateTables(raws: readonly RawResource[], options: ProjectOptions = {}): void {
		generate({
			documents: raws.map(document),
			plugins: [
				standardConstraints(),
				relationalPlugin(options.relational),
				drizzlePlugin({ dialect: "postgresql", ...options.drizzle })
			],
			repoRoot: project,
			srcRoot: "src"
		});
	}

	function read(relativePath: string): string {
		return fs.readFileSync(path.join(project, relativePath), "utf8");
	}

	beforeEach(() => {
		project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "kiln-drizzle-")));
	});

	afterEach(() => {
		fs.rmSync(project, { force: true, recursive: true });
	});

	it("generates a PostgreSQL table", () => {
		expect.assertions(1);

		generateTables([CATEGORY, PRODUCT]);

		expect(read("src/db/product.table.ts")).toBe(POSTGRESQL_PRODUCT);
	});

	it("generates a MySQL table", () => {
		expect.assertions(1);

		generateTables([CATEGORY, PRODUCT], { drizzle: { dialect: "mysql" } });

		expect(read("src/db/product.table.ts")).toBe(MYSQL_PRODUCT);
	});

	it("generates a SQLite table", () => {
		expect.assertions(1);

		generateTables([CATEGORY, PRODUCT], { drizzle: { dialect: "sqlite" } });

		expect(read("src/db/product.table.ts")).toBe(SQLITE_PRODUCT);
	});

	it("gathers the tables in a schema and relates them in both directions", () => {
		expect.assertions(2);

		generateTables([CATEGORY, PRODUCT]);

		expect(read("src/db/schema.ts")).toBe(SCHEMA);
		expect(read("src/db/relations.ts")).toBe(RELATIONS);
	});

	it("defines relations without any when no table refers to another", () => {
		expect.assertions(1);

		generateTables([CATEGORY]);

		expect(read("src/db/relations.ts")).toContain("export const relations = defineRelations(schema);\n");
	});

	it("generates nothing when no resource asks for a table", () => {
		expect.assertions(1);

		generateTables([{ ...CATEGORY, generate: {} }]);

		expect(fs.existsSync(path.join(project, "src/db"))).toBe(false);
	});

	it.each([
		["postgresql", 'id: uuid("id").primaryKey().defaultRandom()', 'categoryId: uuid("category_id").notNull()'],
		[
			"mysql",
			'id: varchar("id", { length: 36 }).primaryKey().$defaultFn(() => crypto.randomUUID())',
			'categoryId: varchar("category_id", { length: 36 }).notNull()'
		],
		[
			"sqlite",
			'id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID())',
			'categoryId: text("category_id").notNull()'
		]
	] as const)("stores identifiers and references as UUIDs in %s", (dialect, identifier, reference) => {
		expect.assertions(2);

		const fields = { categoryId: { references: { resource: "Category" }, required: true, type: "string" } };

		generateTables([CATEGORY, { ...PRODUCT, fields }], {
			drizzle: { dialect },
			relational: { identifier: "uuid" }
		});

		const table = read("src/db/product.table.ts");

		expect(table).toContain(identifier);
		expect(table).toContain(reference);
	});

	it("annotates a reference from a table to itself", () => {
		expect.assertions(2);

		const fields = { parentId: { references: { resource: "Category" }, type: "integer" } };

		generateTables([{ ...CATEGORY, fields }]);

		const table = read("src/db/category.table.ts");

		expect(table).toContain('import type { AnyPgColumn } from "drizzle-orm/pg-core";');
		expect(table).toContain('parentId: integer("parent_id").references((): AnyPgColumn => category.id)');
	});

	it("writes the files where and how the options say", () => {
		expect.assertions(1);

		generateTables([CATEGORY, PRODUCT], { drizzle: { directory: "database", importExtension: ".js" } });

		expect(read("src/database/relations.ts")).toContain('import * as schema from "./schema.js";');
	});

	it("refuses a reference to a resource no table is generated for", () => {
		expect.assertions(1);

		expect(() => {
			generateTables([{ ...CATEGORY, generate: {} }, PRODUCT]);
		}).toThrow('references "Category", which does not set generate.drizzle');
	});
});
