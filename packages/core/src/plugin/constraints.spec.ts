import { type } from "arktype";
import { describe, expect, it } from "vitest";

import type { FieldSpec } from "../resource/index.ts";
import {
	constraintArgumentOf,
	createConstraintRegistry,
	defineConstraint,
	defineInterpretation
} from "./constraints.ts";
import type { Constraints } from "./constraints.ts";

const MAX = defineConstraint({
	argument: type("number"),
	description: "At most the argument.",
	fieldTypes: ["integer", "number"],
	name: "max"
});
const POSITIVE = defineConstraint({ description: "Greater than zero.", name: "positive" });

const EXPRESSION = defineInterpretation<string, string>("fixture.expression");
const WORDING = defineInterpretation<undefined, string>("fixture.wording");

function defined(): Constraints {
	const registry = createConstraintRegistry();

	registry.define(MAX);
	registry.define(POSITIVE);

	return registry.freeze();
}

describe("constraints", () => {
	describe(defineConstraint, () => {
		it("rejects an empty name", () => {
			expect.assertions(1);

			expect(() => defineConstraint({ description: "Anything.", name: "" })).toThrow(
				"Constraint name must be a non-empty string"
			);
		});

		it("rejects an empty description", () => {
			expect.assertions(1);

			expect(() => defineConstraint({ description: "", name: "max" })).toThrow(
				'Constraint "max" description must be a non-empty string'
			);
		});
	});

	describe(defineInterpretation, () => {
		it("rejects an empty id", () => {
			expect.assertions(1);

			expect(() => defineInterpretation("")).toThrow("Interpretation id must be a non-empty string");
		});
	});

	describe("definitions", () => {
		it("accepts the same definition twice and rejects another one of the same name", () => {
			expect.assertions(2);

			const registry = createConstraintRegistry();
			const other = defineConstraint({ description: "Another meaning.", name: "max" });

			registry.define(MAX);
			registry.define(MAX);

			expect(() => {
				registry.define(other);
			}).toThrow('Constraint "max" is already defined');
			expect(registry.freeze().names()).toStrictEqual(["max"]);
		});

		it("describes the definitions in name order, from the types that validate arguments", () => {
			expect.assertions(1);

			expect(defined().describe()).toStrictEqual([
				{
					argument: "a number",
					description: "At most the argument.",
					fieldTypes: ["integer", "number"],
					name: "max"
				},
				{ description: "Greater than zero.", name: "positive" }
			]);
		});

		it("rejects changes once frozen", () => {
			expect.assertions(2);

			const registry = createConstraintRegistry();

			registry.freeze();

			expect(() => {
				registry.define(MAX);
			}).toThrow("Constraints are frozen");
			expect(() => {
				registry.interpret(WORDING, MAX, (limit) => `at most ${limit}`);
			}).toThrow("Constraints are frozen");
		});
	});

	describe("violations", () => {
		it.each<[string, FieldSpec, string[]]>([
			["a valid declaration", { type: "integer", validate: [{ max: 10 }, "positive"] }, []],
			[
				"an unknown constraint",
				{ type: "integer", validate: ["even"] },
				['constraint "even" is not registered\nregistered: max, positive']
			],
			[
				"a field type the constraint does not apply to",
				{ type: "string", validate: [{ max: 10 }] },
				['constraint "max" applies to integer, number fields, not string']
			],
			[
				"a missing argument",
				{ type: "integer", validate: ["max"] },
				['constraint "max" requires an argument: a number']
			],
			[
				"an argument of the wrong type",
				{ type: "integer", validate: [{ max: "ten" }] },
				['constraint "max" argument must be a number (was "ten")']
			],
			[
				"an argument the constraint does not take",
				{ type: "integer", validate: [{ positive: true }] },
				['constraint "positive" takes no argument']
			]
		])("reports %s", (_label, field, violations) => {
			expect.assertions(1);

			expect(defined().violations(field)).toStrictEqual(violations);
		});
	});

	describe("interpretations", () => {
		it("translates a validator with the interpreter of its constraint", () => {
			expect.assertions(2);

			const registry = createConstraintRegistry();

			registry.define(MAX);
			registry.define(POSITIVE);
			registry.interpret(EXPRESSION, MAX, (limit, base) => `${base} <= ${limit}`);
			registry.interpret(EXPRESSION, POSITIVE, (_argument, base) => `${base} > 0`);

			const constraints = registry.freeze();

			expect(constraints.interpret(EXPRESSION, { max: 10 }, "number")).toBe("number <= 10");
			expect(constraints.interpret(EXPRESSION, "positive", "number")).toBe("number > 0");
		});

		it("lets two interpretations translate the same constraint independently", () => {
			expect.assertions(2);

			const registry = createConstraintRegistry();

			registry.define(MAX);
			registry.interpret(EXPRESSION, MAX, (limit, base) => `${base} <= ${limit}`);
			registry.interpret(WORDING, MAX, (limit) => `at most ${limit}`);

			const constraints = registry.freeze();

			expect(constraints.interpret(EXPRESSION, { max: 10 }, "number")).toBe("number <= 10");
			expect(constraints.interpret(WORDING, { max: 10 }, undefined)).toBe("at most 10");
		});

		it("rejects a second interpreter of a constraint in the same interpretation", () => {
			expect.assertions(1);

			const registry = createConstraintRegistry();

			registry.interpret(WORDING, MAX, (limit) => `at most ${limit}`);

			expect(() => {
				registry.interpret(WORDING, MAX, (limit) => `no more than ${limit}`);
			}).toThrow('Constraint "max" already has a "fixture.wording" interpretation');
		});

		it("rejects an interpreter of another constraint than the one defined under its name", () => {
			expect.assertions(1);

			const registry = createConstraintRegistry();
			const other = defineConstraint({ description: "Another meaning.", name: "max" });

			registry.define(MAX);
			registry.interpret(WORDING, other, () => "something else");

			expect(() => registry.freeze()).toThrow(
				'Interpretation "fixture.wording" of "max" targets another constraint than the one defined'
			);
		});

		it("accepts an interpreter of a constraint that is not defined", () => {
			expect.assertions(1);

			const registry = createConstraintRegistry();

			registry.interpret(WORDING, MAX, (limit) => `at most ${limit}`);

			expect(registry.freeze().has("max")).toBe(false);
		});

		it("tells which constraints an interpretation translates, and fails on the others", () => {
			expect.assertions(3);

			const registry = createConstraintRegistry();

			registry.define(MAX);
			registry.define(POSITIVE);
			registry.interpret(WORDING, MAX, (limit) => `at most ${limit}`);

			const constraints = registry.freeze();

			expect(constraints.interprets(WORDING, "max")).toBe(true);
			expect(constraints.interprets(WORDING, "positive")).toBe(false);
			expect(() => constraints.interpret(WORDING, "positive", undefined)).toThrow(
				'Constraint "positive" has no "fixture.wording" interpretation'
			);
		});
	});

	describe(constraintArgumentOf, () => {
		it("reads the argument a field gives to a constraint", () => {
			expect.assertions(2);

			expect(constraintArgumentOf({ type: "integer", validate: ["positive", { max: 10 }] }, MAX)).toBe(10);
			expect(constraintArgumentOf({ type: "integer", validate: ["positive"] }, MAX)).toBeUndefined();
		});
	});
});
