// GENERATED CODE - DO NOT MODIFY
import type { Type } from "arktype";
import { type } from "arktype";

export interface CreateCategory {
	name: string;
	position?: number;
}

export const createCategorySchema: Type<CreateCategory> = type({
	name: "/\\S/ & string <= 60",
	"position?": "number.integer >= 0"
});

export type UpdateCategory = Partial<CreateCategory>;

export const updateCategorySchema: Type<UpdateCategory> = createCategorySchema.partial();
