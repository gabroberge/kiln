import { describe, expect, it } from "vitest";

import { parseResourceName } from "./resource-name.ts";

describe("resource name", () => {
	describe(parseResourceName, () => {
		it.each([
			["Book", "Book", "book.yaml"],
			["book", "Book", "book.yaml"],
			["LibraryCard", "LibraryCard", "library-card.yaml"],
			["libraryCard", "LibraryCard", "library-card.yaml"],
			["library-card", "LibraryCard", "library-card.yaml"],
			["library_card", "LibraryCard", "library-card.yaml"],
			["ISBNRecord", "ISBNRecord", "isbn-record.yaml"],
			["shelf2-row", "Shelf2Row", "shelf2-row.yaml"]
		])("reads %s as entity %s in %s", (name, entity, fileName) => {
			expect.assertions(1);

			expect(parseResourceName(name)).toStrictEqual({ entity, fileName });
		});

		it.each([
			"",
			" ",
			"../book",
			"resources/book",
			String.raw`resources\book`,
			"/book",
			"book.yaml",
			".book",
			"2books",
			"-book",
			"book-",
			"book--card",
			"book card"
		])("refuses %j", (name) => {
			expect.assertions(1);

			expect(() => parseResourceName(name)).toThrow(`Invalid resource name "${name}"`);
		});
	});
});
