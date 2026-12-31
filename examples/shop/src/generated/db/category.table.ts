// GENERATED CODE - DO NOT MODIFY
import { integer, pgTable, varchar } from "drizzle-orm/pg-core";

export const category = pgTable("categories", {
	id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
	name: varchar("name", { length: 60 }).notNull(),
	position: integer("position").notNull().default(0)
});
