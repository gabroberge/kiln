import { describe, expect, it } from "vitest";

import { MAX, MAX_LENGTH, standardConstraints } from "./constraints.ts";
import { createGenerator, describeAuthoring, ResourceValidationError } from "./engine.ts";
import { testResource } from "./testing/resources.ts";

import { constraintArgumentOf, defineConstraint, defineInterpretation } from "./index.ts";
import type { Plugin } from "./index.ts";

function messagesOf(run: () => unknown): string[] {
	try {
		run();
	} catch (error) {
		if (error instanceof ResourceValidationError) {
			return error.diagnostics.map((diagnostic) => `${diagnostic.field}: ${diagnostic.message}`);
		}

		throw error;
	}

	return [];
}

describe("standard constraints", () => {
	describe(standardConstraints, () => {
		it("defines the standard vocabulary through the plugin registry", () => {
			expect.assertions(1);

			expect(describeAuthoring(createGenerator([standardConstraints()])).constraints).toStrictEqual([
				{
					argument: "a number",
					description: "The value is at most the argument.",
					fieldTypes: ["integer", "number"],
					name: "max"
				},
				{
					argument: "an integer and at least 1",
					description: "The text has at most as many characters as the argument.",
					fieldTypes: ["string"],
					name: "maxLength"
				},
				{
					argument: "a number",
					description: "The value is at least the argument.",
					fieldTypes: ["integer", "number"],
					name: "min"
				},
				{
					argument: "an integer and non-negative",
					description: "The text has at least as many characters as the argument.",
					fieldTypes: ["string"],
					name: "minLength"
				},
				{
					description: "The text has at least one character that is not white space.",
					fieldTypes: ["string"],
					name: "notBlank"
				}
			]);
		});

		it("validates the declarations of a resource against the definitions", () => {
			expect.assertions(2);

			const generator = createGenerator([standardConstraints()]);
			const valid = testResource("Book", {
				fields: {
					pages: { type: "integer", validate: [{ min: 1 }, { max: 5000 }] },
					title: { type: "string", validate: ["notBlank", { minLength: 2 }, { maxLength: 200 }] }
				}
			});
			const invalid = testResource("Book", {
				fields: {
					pages: { type: "integer", validate: [{ maxLength: 4 }, "min"] },
					title: { type: "string", validate: [{ notBlank: true }, { maxLength: 0 }, { minLength: "2" }] }
				}
			});

			expect(generator.validate(valid).ids()).toStrictEqual([]);
			expect(messagesOf(() => generator.validate(invalid))).toStrictEqual([
				'pages: constraint "maxLength" applies to string fields, not integer',
				'pages: constraint "min" requires an argument: a number',
				'title: constraint "notBlank" takes no argument',
				'title: constraint "maxLength" argument must be an integer and at least 1 (was 0)',
				'title: constraint "minLength" argument must be an integer and non-negative (was "2")'
			]);
		});

		it("gives its constraints no interpretation: each consumer brings its own", () => {
			expect.assertions(2);

			const WORDING = defineInterpretation<undefined, string>("fixture.wording");
			const wording: Plugin = {
				generationIdentity: 1,
				name: "fixture-wording",
				register(registry): void {
					registry.interpretConstraint(WORDING, MAX, (limit) => `at most ${limit}`);
				}
			};

			const alone = createGenerator([standardConstraints()]).constraints;
			const interpreted = createGenerator([wording, standardConstraints()]).constraints;

			expect(alone.interprets(WORDING, "max")).toBe(false);
			expect(interpreted.interpret(WORDING, { max: 10 }, undefined)).toBe("at most 10");
		});

		it("can be left out for another vocabulary that reuses its names", () => {
			expect.assertions(1);

			const OWN_MAX = defineConstraint({ description: "Capped, whatever the limit.", name: "max" });
			const own: Plugin = {
				generationIdentity: 1,
				name: "fixture-own",
				register(registry): void {
					registry.constraint(OWN_MAX);
				}
			};

			expect(createGenerator([own]).constraints.describe()).toStrictEqual([
				{ description: "Capped, whatever the limit.", name: "max" }
			]);
		});

		it("lets a plugin read the argument of a standard constraint from a field", () => {
			expect.assertions(1);

			const { fields } = testResource("Book", {
				fields: { title: { type: "string", validate: [{ maxLength: 200 }] } }
			});

			expect(Object.values(fields).map((field) => constraintArgumentOf(field, MAX_LENGTH))).toStrictEqual([200]);
		});
	});
});
