import { describe, expect, it } from "vitest";

import { resourceSchema, testResource } from "../testing/resources.ts";
import { createResourceCollection } from "./resource-collection.ts";
import { normalizeResource } from "./resource.ts";

describe("resource", () => {
	describe(normalizeResource, () => {
		it("adds the schema version and the source file", () => {
			expect.assertions(1);

			expect(normalizeResource(resourceSchema("Book"), "resources/book.yaml")).toStrictEqual({
				entity: "Book",
				fields: { title: { type: "string" } },
				generate: {},
				identity: { id: true },
				schemaVersion: 1,
				source: { file: "resources/book.yaml" }
			});
		});

		it("is frozen at every depth", () => {
			expect.assertions(3);

			const resource = normalizeResource(
				resourceSchema("Book", { shelf: { tags: ["a"] } }),
				"resources/book.yaml"
			);

			expect(Object.isFrozen(resource)).toBe(true);
			expect(Object.isFrozen(resource.fields["title"])).toBe(true);
			expect(Object.isFrozen((resource["shelf"] as Record<string, unknown>)["tags"])).toBe(true);
		});

		it("leaves the schema it was given untouched", () => {
			expect.assertions(1);

			const schema = resourceSchema("Book");

			normalizeResource(schema, "resources/book.yaml");

			expect(Object.isFrozen(schema.fields)).toBe(false);
		});
	});

	describe(createResourceCollection, () => {
		it("lists resources in entity order, whatever the input order", () => {
			expect.assertions(2);

			const collection = createResourceCollection([
				testResource("Loan"),
				testResource("Author"),
				testResource("Book")
			]);

			expect(collection.entities()).toStrictEqual(["Author", "Book", "Loan"]);
			expect(collection.all().map((resource) => resource.entity)).toStrictEqual(["Author", "Book", "Loan"]);
		});

		it("finds a resource by entity", () => {
			expect.assertions(2);

			const book = testResource("Book");
			const collection = createResourceCollection([book]);

			expect(collection.get("Book")).toBe(book);
			expect(collection.get("Author")).toBeUndefined();
		});

		it("fails when a required resource is absent", () => {
			expect.assertions(1);

			const collection = createResourceCollection([testResource("Book")]);

			expect(() => collection.require("Author")).toThrow('Resource "Author" is not in the generation set');
		});

		it("rejects two files that declare the same entity", () => {
			expect.assertions(1);

			const first = normalizeResource(resourceSchema("Book"), "resources/novel.yaml");
			const second = normalizeResource(resourceSchema("Book"), "resources/book.yaml");

			expect(() => createResourceCollection([first, second])).toThrow(
				'Duplicate resource entity "Book" (resources/book.yaml, resources/novel.yaml)'
			);
		});
	});
});
