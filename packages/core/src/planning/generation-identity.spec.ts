import { describe, expect, it } from "vitest";

import type { JsonObject } from "../shared/index.ts";
import type { GenerationInputs, GenerationIntent } from "./generation-identity.ts";
import { generationFingerprint, generationInputKey } from "./generation-identity.ts";

function inputs(overrides: Partial<GenerationInputs> = {}): GenerationInputs {
	return {
		abi: 1,
		derivationIds: ["docs.heading", "types.name"],
		plugins: [
			{ identity: { version: 1 }, name: "types" },
			{ identity: { version: 3 }, name: "docs" }
		],
		schemaHandleIds: ["docs.options"],
		schemas: [
			{ schema: { entity: "Author" }, sourceFile: "resources/author.yaml" },
			{ schema: { entity: "Book" }, sourceFile: "resources/book.yaml" }
		],
		srcRoot: "src",
		templates: [
			{ checksum: "a".repeat(64), id: "docs.page" },
			{ checksum: "b".repeat(64), id: "types.interface" }
		],
		unitIds: ["docs.index", "types.interface"],
		...overrides
	};
}

function intent(overrides: Partial<GenerationIntent> = {}): GenerationIntent {
	return {
		...inputs(),
		artifacts: [
			{ checksum: "a".repeat(64), path: "docs/author.md" },
			{ checksum: "b".repeat(64), path: "docs/book.md" }
		],
		ownedRoots: ["docs", "src/generated"],
		...overrides
	};
}

function reversed<T>(values: readonly T[]): T[] {
	return [...values].reverse();
}

function withReversedKeys(value: JsonObject): JsonObject {
	return Object.fromEntries(Object.entries(value).reverse());
}

describe("generation identity", () => {
	describe(generationInputKey, () => {
		it("is a SHA-256 digest", () => {
			expect.assertions(1);

			expect(generationInputKey(inputs())).toMatch(/^[\da-f]{64}$/);
		});

		it("does not depend on the order of schemas, ids and templates", () => {
			expect.assertions(1);

			const base = inputs();

			const shuffled = inputs({
				derivationIds: reversed(base.derivationIds),
				schemas: reversed(base.schemas),
				templates: reversed(base.templates),
				unitIds: reversed(base.unitIds)
			});

			expect(generationInputKey(shuffled)).toBe(generationInputKey(base));
		});

		it("does not depend on key order inside a plugin identity", () => {
			expect.assertions(1);

			const identity = { flavor: "plain", version: 1 };
			const left = inputs({ plugins: [{ identity, name: "types" }] });
			const right = inputs({ plugins: [{ identity: withReversedKeys(identity), name: "types" }] });

			expect(generationInputKey(left)).toBe(generationInputKey(right));
		});

		it("changes with the key order of a schema, which plugins can observe", () => {
			expect.assertions(1);

			const schema = { entity: "Book", generate: {} };
			const left = inputs({ schemas: [{ schema, sourceFile: "resources/book.yaml" }] });
			const right = inputs({
				schemas: [{ schema: withReversedKeys(schema), sourceFile: "resources/book.yaml" }]
			});

			expect(generationInputKey(left)).not.toBe(generationInputKey(right));
		});

		it.each<[string, Partial<GenerationInputs>]>([
			["the ABI", { abi: 2 }],
			["the source root", { srcRoot: "lib" }],
			["a schema", { schemas: [{ schema: { entity: "Novel" }, sourceFile: "resources/book.yaml" }] }],
			["a resource file path", { schemas: [{ schema: { entity: "Book" }, sourceFile: "resources/novel.yaml" }] }],
			["a plugin identity", { plugins: [{ identity: { version: 2 }, name: "types" }] }],
			["the unit ids", { unitIds: ["docs.index"] }],
			["the derivation ids", { derivationIds: ["docs.heading"] }],
			["the schema handle ids", { schemaHandleIds: [] }],
			["a template checksum", { templates: [{ checksum: "c".repeat(64), id: "docs.page" }] }]
		])("changes with %s", (_label, overrides) => {
			expect.assertions(1);

			const base = inputs({
				plugins: [{ identity: { version: 1 }, name: "types" }],
				schemas: [{ schema: { entity: "Book" }, sourceFile: "resources/book.yaml" }],
				templates: [{ checksum: "a".repeat(64), id: "docs.page" }]
			});

			expect(generationInputKey({ ...base, ...overrides })).not.toBe(generationInputKey(base));
		});

		it("changes with the order plugins are composed in", () => {
			expect.assertions(1);

			const base = inputs();

			expect(generationInputKey(inputs({ plugins: reversed(base.plugins) }))).not.toBe(generationInputKey(base));
		});
	});

	describe(generationFingerprint, () => {
		it("differs from the input key of the same inputs", () => {
			expect.assertions(1);

			expect(generationFingerprint(intent())).not.toBe(generationInputKey(inputs()));
		});

		it("does not depend on the order of artifacts and owned roots", () => {
			expect.assertions(1);

			const base = intent();

			const shuffled = intent({
				artifacts: reversed(base.artifacts),
				ownedRoots: reversed(base.ownedRoots)
			});

			expect(generationFingerprint(shuffled)).toBe(generationFingerprint(base));
		});

		it.each<[string, Partial<GenerationIntent>]>([
			["an input", { abi: 2 }],
			["the artifact paths", { artifacts: [{ checksum: "a".repeat(64), path: "docs/author.md" }] }],
			[
				"the contents of an artifact",
				{
					artifacts: [
						{ checksum: "a".repeat(64), path: "docs/author.md" },
						{ checksum: "c".repeat(64), path: "docs/book.md" }
					]
				}
			],
			["the owned roots", { ownedRoots: ["docs"] }]
		])("changes with %s", (_label, overrides) => {
			expect.assertions(1);

			expect(generationFingerprint(intent(overrides))).not.toBe(generationFingerprint(intent()));
		});
	});
});
