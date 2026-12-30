// GENERATED CODE - DO NOT MODIFY
import { doublePrecision, integer, pgEnum, pgTable, timestamp, varchar } from "drizzle-orm/pg-core";

import { category } from "./category.table.ts";

export const productStatus = pgEnum("products_status", ["draft", "on-sale", "retired"]);

export const product = pgTable("products", {
	id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
	name: varchar("name", { length: 120 }).notNull(),
	sku: varchar("sku", { length: 32 }).notNull().unique(),
	price: doublePrecision("price").notNull(),
	status: productStatus("status").notNull().default("draft"),
	stock: integer("stock").notNull().default(0),
	discontinuedOn: timestamp("discontinued_on", { withTimezone: true }),
	categoryId: integer("category_id").notNull().references(() => category.id),
	version: integer("version").notNull().default(1),
	createdAt: timestamp("created_at", { withTimezone: true }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date())
});
