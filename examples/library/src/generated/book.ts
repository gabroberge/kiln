// GENERATED CODE - DO NOT MODIFY
import type { Author } from "./author.ts";

export type BookFormat = "hardcover" | "paperback" | "ebook";

export interface Book {
	id: string;
	title: string;
	isbn: string;
	format: BookFormat;
	pages: number;
	publishedOn: string | null;
	author: Author["id"];
}
