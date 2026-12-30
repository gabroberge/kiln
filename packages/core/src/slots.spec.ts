import { describe, expect, it } from "vitest";

import { createSlotRegistry, defineCapability, defineConcern } from "./slots.ts";

interface Naming {
	fileName: (entity: string) => string;
}

const NAMING = defineConcern<Naming>("fixture.naming");
const INDENT = defineConcern<number>("fixture.indent");
const SLUGIFY = defineCapability<(text: string) => string>("fixture.slugify");

const kebab: Naming = { fileName: (entity) => entity.toLowerCase() };
const upper: Naming = { fileName: (entity) => entity.toUpperCase() };

describe("slots", () => {
	describe(defineConcern, () => {
		it("rejects an empty id", () => {
			expect.assertions(1);

			expect(() => defineConcern("")).toThrow("Concern id must be a non-empty string");
		});
	});

	describe(defineCapability, () => {
		it("rejects an empty id", () => {
			expect.assertions(1);

			expect(() => defineCapability("")).toThrow("Capability id must be a non-empty string");
		});
	});

	describe(createSlotRegistry, () => {
		it("reads back what was provided", () => {
			expect.assertions(3);

			const registry = createSlotRegistry("concern");

			registry.provide(NAMING, kebab);
			registry.provide(INDENT, 2);

			const concerns = registry.freeze();

			expect(concerns.require(NAMING)).toBe(kebab);
			expect(concerns.get(INDENT)).toBe(2);
			expect(concerns.ids()).toStrictEqual(["fixture.indent", "fixture.naming"]);
		});

		it("keeps a falsy value", () => {
			expect.assertions(1);

			const registry = createSlotRegistry("concern");

			registry.provide(INDENT, 0);

			expect(registry.freeze().require(INDENT)).toBe(0);
		});

		it("distinguishes an absent slot when reading", () => {
			expect.assertions(2);

			const concerns = createSlotRegistry("concern").freeze();

			expect(concerns.get(NAMING)).toBeUndefined();
			expect(() => concerns.require(NAMING)).toThrow('Concern "fixture.naming" is not registered');
		});

		it("refuses a second value for the same slot", () => {
			expect.assertions(1);

			const registry = createSlotRegistry("capability");

			registry.provide(SLUGIFY, (text) => text);

			expect(() => {
				registry.provide(SLUGIFY, (text) => text.trim());
			}).toThrow('Capability "fixture.slugify" is already registered');
		});

		it("refuses an undefined value", () => {
			expect.assertions(1);

			const registry = createSlotRegistry("concern");

			expect(() => {
				registry.provide(defineConcern<unknown>("fixture.unknown"), undefined);
			}).toThrow('Concern "fixture.unknown" value cannot be undefined');
		});

		describe("replacement", () => {
			it("substitutes the value once", () => {
				expect.assertions(1);

				const registry = createSlotRegistry("concern");

				registry.provide(NAMING, kebab);
				registry.replace(NAMING, upper);

				expect(registry.freeze().require(NAMING)).toBe(upper);
			});

			it("refuses a second replacement", () => {
				expect.assertions(1);

				const registry = createSlotRegistry("concern");

				registry.provide(NAMING, kebab);
				registry.replace(NAMING, upper);

				expect(() => {
					registry.replace(NAMING, kebab);
				}).toThrow('Concern "fixture.naming" was already replaced');
			});

			it("refuses to replace a slot nobody provided", () => {
				expect.assertions(1);

				const registry = createSlotRegistry("concern");

				expect(() => {
					registry.replace(NAMING, upper);
				}).toThrow('Cannot replace unregistered concern "fixture.naming"');
			});
		});

		describe("requirements", () => {
			it("fail at freeze when nobody provided the slot, whatever the order of declaration", () => {
				expect.assertions(1);

				const registry = createSlotRegistry("capability");

				registry.require(SLUGIFY);
				registry.require(defineCapability("fixture.absent"));
				registry.provide(SLUGIFY, (text) => text);

				expect(() => registry.freeze()).toThrow('Required capability "fixture.absent" is not registered');
			});

			it("are satisfied by a slot provided later", () => {
				expect.assertions(1);

				const registry = createSlotRegistry("concern");

				registry.require(NAMING);
				registry.provide(NAMING, kebab);

				expect(registry.freeze().ids()).toStrictEqual(["fixture.naming"]);
			});
		});

		describe("after freeze", () => {
			it.each([
				[
					"provide",
					(registry: ReturnType<typeof createSlotRegistry<"concern">>): void => {
						registry.provide(INDENT, 4);
					}
				],
				[
					"replace",
					(registry: ReturnType<typeof createSlotRegistry<"concern">>): void => {
						registry.replace(INDENT, 4);
					}
				],
				[
					"require",
					(registry: ReturnType<typeof createSlotRegistry<"concern">>): void => {
						registry.require(INDENT);
					}
				],
				[
					"freeze",
					(registry: ReturnType<typeof createSlotRegistry<"concern">>): void => {
						registry.freeze();
					}
				]
			])("refuses to %s", (_label, write) => {
				expect.assertions(1);

				const registry = createSlotRegistry("concern");

				registry.freeze();

				expect(() => {
					write(registry);
				}).toThrow("Concerns are frozen");
			});
		});
	});
});
