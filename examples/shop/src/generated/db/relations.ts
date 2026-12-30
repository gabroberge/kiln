// GENERATED CODE - DO NOT MODIFY
import { defineRelations } from "drizzle-orm";

import * as schema from "./schema.ts";

export const relations = defineRelations(schema, (r) => ({
	category: {
		products: r.many.product({ from: r.category.id, to: r.product.categoryId })
	},
	product: {
		category: r.one.category({ from: r.product.categoryId, to: r.category.id })
	}
}));
