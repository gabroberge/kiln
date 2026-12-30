import { describe, expect, it } from "vitest";

import type { DerivationRegistry } from "./derivations.ts";
import { createDerivationRegistry, defineDerivation } from "./derivations.ts";

interface Context {
	entity: string;
}

const SLUG = defineDerivation<string>("fixture.slug");
const FILE_NAME = defineDerivation<string>("fixture.fileName");
const TITLE = defineDerivation<string>("fixture.title");

function registryWithSlug(): DerivationRegistry<Context> {
	const registry = createDerivationRegistry<Context>();

	registry.register(SLUG, { compute: ({ entity }) => entity.toLowerCase() });

	return registry;
}

describe("derivations", () => {
	describe(defineDerivation, () => {
		it("rejects an empty id", () => {
			expect.assertions(1);

			expect(() => defineDerivation("")).toThrow("Derivation id must be a non-empty string");
		});
	});

	describe(createDerivationRegistry, () => {
		it("computes each derivation from the context", () => {
			expect.assertions(2);

			const derived = registryWithSlug().freeze().derive({ entity: "Book" });

			expect(derived.require(SLUG)).toBe("book");
			expect(derived.ids()).toStrictEqual(["fixture.slug"]);
		});

		it("computes dependencies first, whatever the registration order", () => {
			expect.assertions(1);

			const registry = createDerivationRegistry<Context>();

			registry.register(FILE_NAME, {
				compute: ({ derivations }) => `${derivations.require(SLUG)}.ts`,
				dependsOn: [SLUG]
			});
			registry.register(SLUG, { compute: ({ entity }) => entity.toLowerCase() });

			expect(registry.freeze().derive({ entity: "Book" }).require(FILE_NAME)).toBe("book.ts");
		});

		it("evaluates independent derivations in id order", () => {
			expect.assertions(1);

			const evaluated: string[] = [];
			const registry = createDerivationRegistry<Context>();

			for (const id of ["c", "a", "b"]) {
				registry.register(defineDerivation<string>(id), {
					compute: () => {
						evaluated.push(id);

						return id;
					}
				});
			}

			registry.freeze().derive({ entity: "Book" });

			expect(evaluated).toStrictEqual(["a", "b", "c"]);
		});

		it("hides derivations that were not declared as dependencies", () => {
			expect.assertions(1);

			const registry = registryWithSlug();

			registry.register(TITLE, { compute: ({ derivations }) => derivations.require(SLUG) });

			expect(() => registry.freeze().derive({ entity: "Book" })).toThrow(
				'Derivation "fixture.title" cannot use "fixture.slug" without declaring it in dependsOn'
			);
		});

		it("returns undefined from get for an undeclared dependency", () => {
			expect.assertions(1);

			const registry = registryWithSlug();

			registry.register(TITLE, { compute: ({ derivations }) => derivations.get(SLUG) ?? "hidden" });

			expect(registry.freeze().derive({ entity: "Book" }).require(TITLE)).toBe("hidden");
		});

		it("fails when a derivation that was never registered is read from the result", () => {
			expect.assertions(2);

			const derived = registryWithSlug().freeze().derive({ entity: "Book" });

			expect(derived.get(TITLE)).toBeUndefined();
			expect(() => derived.require(TITLE)).toThrow('Derivation "fixture.title" is not registered');
		});

		it("spells out a dependency cycle", () => {
			expect.assertions(1);

			const registry = createDerivationRegistry<Context>();

			registry.register(SLUG, { compute: () => "", dependsOn: [TITLE] });
			registry.register(TITLE, { compute: () => "", dependsOn: [FILE_NAME] });
			registry.register(FILE_NAME, { compute: () => "", dependsOn: [SLUG] });

			expect(() => registry.freeze()).toThrow(
				"Derivation cycle: fixture.fileName -> fixture.slug -> fixture.title -> fixture.fileName"
			);
		});

		it("fails at freeze on a dependency nobody registered", () => {
			expect.assertions(1);

			const registry = createDerivationRegistry<Context>();

			registry.register(FILE_NAME, { compute: () => "", dependsOn: [SLUG] });

			expect(() => registry.freeze()).toThrow(
				'Derivation "fixture.fileName" depends on unregistered derivation "fixture.slug"'
			);
		});

		it("refuses an undefined value", () => {
			expect.assertions(1);

			const registry = createDerivationRegistry<Context>();

			registry.register(defineDerivation<unknown>("fixture.empty"), { compute: () => undefined });

			expect(() => registry.freeze().derive({ entity: "Book" })).toThrow(
				'Derivation "fixture.empty" value cannot be undefined'
			);
		});

		it("refuses a second registration under the same id", () => {
			expect.assertions(1);

			const registry = registryWithSlug();

			expect(() => {
				registry.register(SLUG, { compute: () => "" });
			}).toThrow('Derivation "fixture.slug" is already registered');
		});

		it("refuses writes after freeze", () => {
			expect.assertions(2);

			const registry = registryWithSlug();

			registry.freeze();

			expect(() => {
				registry.register(TITLE, { compute: () => "" });
			}).toThrow("Derivations are frozen");
			expect(() => registry.freeze()).toThrow("Derivations are frozen");
		});
	});
});
