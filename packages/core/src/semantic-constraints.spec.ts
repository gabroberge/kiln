import { describe, expect, it } from "vitest";

import type { SemanticConstraint } from "./semantic-constraints.ts";
import { formatPredicate, isConcretePath, predicateHolds, unmetRequirements } from "./semantic-constraints.ts";

const document = { fields: { title: { label: "Title" } }, generate: { docs: true, index: false }, summary: "" };

function constraint(overrides: Partial<SemanticConstraint>): SemanticConstraint {
	return {
		description: "Documented resources describe themselves.",
		id: "fixture.docs",
		owner: "fixture",
		requires: [{ path: "description" }],
		when: { equals: true, path: "generate.docs" },
		...overrides
	};
}

describe("semantic-constraints", () => {
	describe(isConcretePath, () => {
		it.each([
			["generate.docs", true],
			["fields.<name>.label", false],
			["fields.*.label", false],
			["", false]
		])("answers for %j", (path, expected) => {
			expect.assertions(1);

			expect(isConcretePath(path)).toBe(expected);
		});
	});

	describe(predicateHolds, () => {
		it.each([
			["a present value", { path: "fields.title.label" }, true],
			["a present empty string", { path: "summary" }, true],
			["an absent key", { path: "description" }, false],
			["a path through a missing object", { path: "fields.subtitle.label" }, false],
			["a path through a scalar", { path: "summary.length" }, false],
			["an equal value", { equals: true, path: "generate.docs" }, true],
			["a different value", { equals: true, path: "generate.index" }, false],
			["an absent key compared with undefined", { equals: undefined, path: "description" }, true],
			["a placeholder path", { path: "fields.<name>.label" }, false]
		])("answers for %s", (_label, predicate, expected) => {
			expect.assertions(1);

			expect(predicateHolds(document, predicate)).toBe(expected);
		});
	});

	describe(formatPredicate, () => {
		it("prints the path alone for a presence check", () => {
			expect.assertions(1);

			expect(formatPredicate({ path: "summary" })).toBe("summary");
		});

		it("prints the expected value for an equality check", () => {
			expect.assertions(1);

			expect(formatPredicate({ equals: "kebab", path: "naming.style" })).toBe('naming.style = "kebab"');
		});
	});

	describe(unmetRequirements, () => {
		it("is empty when the condition does not hold", () => {
			expect.assertions(1);

			expect(
				unmetRequirements(document, constraint({ when: { equals: true, path: "generate.index" } }))
			).toStrictEqual([]);
		});

		it("is empty when every requirement holds", () => {
			expect.assertions(1);

			expect(unmetRequirements(document, constraint({ requires: [{ path: "summary" }] }))).toStrictEqual([]);
		});

		it("says which key is required and why", () => {
			expect.assertions(1);

			expect(unmetRequirements(document, constraint({}))).toStrictEqual([
				"description is required when generate.docs = true"
			]);
		});

		it("says which value is required", () => {
			expect.assertions(1);

			const requires = [{ equals: true, path: "generate.index" }];

			expect(unmetRequirements(document, constraint({ requires }))).toStrictEqual([
				"generate.docs = true requires generate.index = true"
			]);
		});

		it("uses the message of the requirement when it has one", () => {
			expect.assertions(1);

			const requires = [{ message: "Describe the resource before documenting it.", path: "description" }];

			expect(unmetRequirements(document, constraint({ requires }))).toStrictEqual([
				"Describe the resource before documenting it."
			]);
		});

		it("does not enforce a requirement whose path has a placeholder", () => {
			expect.assertions(1);

			expect(
				unmetRequirements(document, constraint({ requires: [{ path: "fields.<name>.help" }] }))
			).toStrictEqual([]);
		});
	});
});
