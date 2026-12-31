import { type } from "arktype";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import type { CreateBook } from "./generated/schemas/book.schema.ts";
import { createBookSchema } from "./generated/schemas/book.schema.ts";

const DUNE: CreateBook = { isbn: "978-0-441-17271-9", pages: 412, title: "Dune" };

describe("generated book schema", () => {
	it("accepts what creates a book", () => {
		expect.assertions(1);

		expect(createBookSchema(DUNE)).toStrictEqual(DUNE);
	});

	it.each<[string, Partial<CreateBook>]>([
		["a standard constraint", { pages: 0 }],
		["the constraint the library defines", { isbn: "0-441-17271-7" }]
	])("refuses a value against %s", (_label, change) => {
		expect.assertions(1);

		expect(createBookSchema({ ...DUNE, ...change })).toBeInstanceOf(type.errors);
	});

	it("comes from the constraints the documentation words", () => {
		expect.assertions(1);

		const page = fs.readFileSync(path.resolve(import.meta.dirname, "../docs/resources/book.md"), "utf8");

		expect(page).toContain("| `isbn` | string | yes | an ISBN-13 |\n| `format`");
	});
});
