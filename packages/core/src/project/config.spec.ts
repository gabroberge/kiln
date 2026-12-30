import { describe, expect, it } from "vitest";

import { namingPlugin } from "../testing/plugins.ts";
import type { KilnConfig } from "./config.ts";
import { defineKilnConfig, parseKilnConfig } from "./config.ts";

function config(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
	return { plugins: [namingPlugin()], schemas: "resources", srcRoot: "src", ...overrides };
}

describe("config", () => {
	describe(defineKilnConfig, () => {
		it("returns the configuration it was given", () => {
			expect.assertions(1);

			const declared: KilnConfig = { plugins: [namingPlugin()], schemas: "resources", srcRoot: "src" };

			expect(defineKilnConfig(declared)).toStrictEqual(declared);
		});

		it("rejects an invalid configuration where it is declared", () => {
			expect.assertions(1);

			expect(() => defineKilnConfig({ plugins: [], schemas: "", srcRoot: "src" })).toThrow(
				"Kiln configuration: schemas must be non-empty"
			);
		});
	});

	describe(parseKilnConfig, () => {
		it("accepts a configuration without plugins", () => {
			expect.assertions(1);

			expect(parseKilnConfig(config({ plugins: [] }), "kiln.config.mts").plugins).toStrictEqual([]);
		});

		it.each([
			["an unknown key", { output: "generated" }, "kiln.config.mts: output must be removed"],
			["a missing schemas directory", { schemas: undefined }, "kiln.config.mts: schemas must be a string"],
			["a missing source root", { srcRoot: undefined }, "kiln.config.mts: srcRoot must be a string"],
			["plugins that are not a list", { plugins: namingPlugin() }, "kiln.config.mts: plugins must be an array"],
			[
				"a plugin without a name",
				{ plugins: [{ register: (): void => undefined }] },
				"kiln.config.mts: plugins[0].name must be a string"
			],
			[
				"a plugin without a register function",
				{ plugins: [{ name: "broken" }] },
				"kiln.config.mts: plugins[0].register must be a function"
			]
		])("rejects %s", (_label, overrides, message) => {
			expect.assertions(1);

			expect(() => parseKilnConfig(config(overrides), "kiln.config.mts")).toThrow(message);
		});

		it("rejects a value that is not an object", () => {
			expect.assertions(1);

			expect(() => parseKilnConfig(undefined, "kiln.config.mts")).toThrow("kiln.config.mts: must be an object");
		});
	});
});
