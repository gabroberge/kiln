// GENERATED CODE - DO NOT MODIFY
import type { Type } from "arktype";
import { type } from "arktype";

export interface CreateBook {
	title: string;
	isbn: string;
	format?: "hardcover" | "paperback" | "ebook";
	pages: number;
	publishedOn?: string | null;
}

export const createBookSchema: Type<CreateBook> = type({
	title: "/\\S/ & string <= 200",
	isbn: "/^97[89](-?\\d){10}$/",
	"format?": "'hardcover' | 'paperback' | 'ebook'",
	pages: "number.integer >= 1",
	"publishedOn?": "string.date.iso | null"
});

export type UpdateBook = Partial<CreateBook>;

export const updateBookSchema: Type<UpdateBook> = createBookSchema.partial();
