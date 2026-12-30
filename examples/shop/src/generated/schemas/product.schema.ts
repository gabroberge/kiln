// GENERATED CODE - DO NOT MODIFY
import type { Type } from "arktype";
import { type } from "arktype";

export interface CreateProduct {
	name: string;
	sku: string;
	price: number;
	status?: "draft" | "on-sale" | "retired";
	stock?: number;
	discontinuedOn?: string | null;
	categoryId: number;
	version?: number;
}

export const createProductSchema: Type<CreateProduct> = type({
	name: "/\\S/ & string <= 120",
	sku: "string >= 3 & string <= 32",
	price: "number >= 0",
	"status?": "'draft' | 'on-sale' | 'retired'",
	"stock?": "number.integer >= 0",
	"discontinuedOn?": "string.date.iso | null",
	categoryId: "number.integer",
	"version?": "number.integer"
});

export interface UpdateProduct extends Partial<CreateProduct> {
	version: number;
}

export const updateProductSchema: Type<UpdateProduct> = createProductSchema.partial().merge({
	version: "number.integer"
});
