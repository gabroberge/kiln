import { describe, expect, it } from "vitest";

import { createConstraintRegistry, defineConstraint } from "./constraints.ts";

const MAX = defineConstraint<number, string[]>("max");
const POSITIVE = defineConstraint<undefined, string[]>("positive");

describe("constraints", () => {
	describe(defineConstraint, () => {
		it("rejects an empty name", () => {
			expect.assertions(1);

			expect(() => defineConstraint("")).toThrow("Constraint name must be a non-empty string");
		});
	});

	describe(createConstraintRegistry, () => {
		it("contributes the output of the registered constraint", () => {
			expect.assertions(1);

			const registry = createConstraintRegistry();

			registry.register(MAX, (limit) => [`at most ${limit}`]);

			expect(registry.freeze().contribute(MAX, 10)).toStrictEqual(["at most 10"]);
		});

		it("applies amendments in registration order, even when they were registered first", () => {
			expect.assertions(1);

			const registry = createConstraintRegistry();

			registry.amend(MAX, (output) => [...output, "first"]);
			registry.register(MAX, (limit) => [`at most ${limit}`]);
			registry.amend(MAX, (output) => [...output, "second"]);

			expect(registry.freeze().contribute(MAX, 3)).toStrictEqual(["at most 3", "first", "second"]);
		});

		it("lists names in code-unit order and answers membership", () => {
			expect.assertions(3);

			const registry = createConstraintRegistry();

			registry.register(POSITIVE, () => ["greater than zero"]);
			registry.register(MAX, (limit) => [`at most ${limit}`]);

			const constraints = registry.freeze();

			expect(constraints.names()).toStrictEqual(["max", "positive"]);
			expect(constraints.has("max")).toBe(true);
			expect(constraints.has("min")).toBe(false);
		});

		it("names the registered constraints when an unknown one is requested", () => {
			expect.assertions(1);

			const registry = createConstraintRegistry();

			registry.register(MAX, (limit) => [`at most ${limit}`]);

			expect(() => registry.freeze().contribute(POSITIVE, undefined)).toThrow(
				'Constraint "positive" is not registered\nregistered: max'
			);
		});

		it("refuses a second registration under the same name", () => {
			expect.assertions(1);

			const registry = createConstraintRegistry();

			registry.register(MAX, (limit) => [`at most ${limit}`]);

			expect(() => {
				registry.register(MAX, () => []);
			}).toThrow('Constraint "max" is already registered');
		});

		it("fails at freeze when an amendment targets a constraint nobody registered", () => {
			expect.assertions(1);

			const registry = createConstraintRegistry();

			registry.amend(MAX, (output) => output);

			expect(() => registry.freeze()).toThrow('Cannot amend unregistered constraint "max"');
		});

		it("refuses writes after freeze", () => {
			expect.assertions(2);

			const registry = createConstraintRegistry();

			registry.freeze();

			expect(() => {
				registry.register(MAX, () => []);
			}).toThrow("Constraints are frozen");
			expect(() => {
				registry.amend(MAX, (output) => output);
			}).toThrow("Constraints are frozen");
		});
	});
});
