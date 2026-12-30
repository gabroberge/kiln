import { describe, expect, it } from "vitest";

import type { JsonValue } from "../shared/index.ts";
import type { Plugin } from "./plugin.ts";
import { collectPluginIdentities, composePlugins } from "./plugin.ts";

function plugin(name: string, generationIdentity: JsonValue = { version: 1 }): Plugin {
	return { generationIdentity, name, register: () => undefined };
}

describe("plugin", () => {
	describe(collectPluginIdentities, () => {
		it("lists declared identities in registration order, a composition before its children", () => {
			expect.assertions(1);

			const plugins = [
				plugin("naming", { style: "kebab" }),
				composePlugins("docs", [plugin("markdown", 2), plugin("index", "a")])
			];

			expect(collectPluginIdentities(plugins)).toStrictEqual([
				{ identity: { style: "kebab" }, name: "naming" },
				{ identity: { version: 1 }, name: "docs" },
				{ identity: 2, name: "markdown" },
				{ identity: "a", name: "index" }
			]);
		});

		it.each([
			["at the top level", [plugin("naming"), plugin("naming")]],
			["inside a composition", [plugin("naming"), composePlugins("docs", [plugin("naming")])]],
			["as the composition itself", [composePlugins("docs", [plugin("docs")])]]
		])("rejects a name used twice %s", (_label, plugins) => {
			expect.assertions(1);

			expect(() => collectPluginIdentities(plugins)).toThrow(/^Plugin "(?:naming|docs)" is already registered$/);
		});

		it("rejects a plugin without a declared identity", () => {
			expect.assertions(1);

			const undeclared = { name: "naming", register: () => undefined } as unknown as Plugin;

			expect(() => collectPluginIdentities([undeclared])).toThrow(
				'Plugin "naming" must declare generationIdentity'
			);
		});

		it("rejects an identity that is not JSON", () => {
			expect.assertions(1);

			const invalid = plugin("naming", { render: () => "" } as unknown as JsonValue);

			expect(() => collectPluginIdentities([invalid])).toThrow(
				'Plugin "naming" generationIdentity: expected JSON data, found a value of type function at $.render'
			);
		});
	});

	describe(composePlugins, () => {
		it("registers its children in the order given", () => {
			expect.assertions(1);

			const registered: string[] = [];
			const recording = (name: string): Plugin => ({
				generationIdentity: 1,
				name,
				register(): void {
					registered.push(name);
				}
			});

			composePlugins("docs", [recording("second"), recording("first")]).register({} as never);

			expect(registered).toStrictEqual(["second", "first"]);
		});
	});
});
