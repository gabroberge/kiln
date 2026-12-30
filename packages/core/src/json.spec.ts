import { describe, expect, it } from "vitest";

import { canonicalJson, toJsonValue } from "./json.ts";

class Shelf {
	public readonly label = "fiction";
}

describe("json", () => {
	describe(canonicalJson, () => {
		it("serializes objects that differ only in key order to the same text", () => {
			expect.assertions(1);

			const reordered = toJsonValue(JSON.parse('{"b":{"d":"x","c":[true,null]},"a":1}'), "fixture");

			expect(canonicalJson(reordered)).toBe(canonicalJson({ a: 1, b: { c: [true, null], d: "x" } }));
		});

		it("orders keys by code unit", () => {
			expect.assertions(1);

			expect(canonicalJson({ a: 1, B: 2, é: 3, z: 4 })).toBe('{"B":2,"a":1,"z":4,"é":3}');
		});

		it("keeps array order", () => {
			expect.assertions(1);

			expect(canonicalJson([3, 1, 2])).toBe("[3,1,2]");
		});
	});

	describe(toJsonValue, () => {
		it("returns plain JSON data unchanged", () => {
			expect.assertions(1);

			const value = { list: [1, "two", false, null], nested: { ok: true } };

			expect(toJsonValue(value, "fixture")).toBe(value);
		});

		it("accepts the same object referenced twice without a cycle", () => {
			expect.assertions(1);

			const shared = { id: 1 };

			expect(toJsonValue({ first: shared, second: shared }, "fixture")).toStrictEqual({
				first: { id: 1 },
				second: { id: 1 }
			});
		});

		it.each([
			["a function", { run: (): void => undefined }, "a value of type function at $.run"],
			["undefined", { missing: undefined }, "a value of type undefined at $.missing"],
			["NaN", [0, Number.NaN], "a non-finite number at $[1]"],
			["Infinity", Number.POSITIVE_INFINITY, "a non-finite number at $"],
			["a class instance", { shelf: new Shelf() }, "an object that is not a plain object at $.shelf"],
			["a Date", [new Date(0)], "an object that is not a plain object at $[0]"]
		])("rejects %s", (_label, value, found) => {
			expect.assertions(1);

			expect(() => toJsonValue(value, "fixture")).toThrow(`fixture: expected JSON data, found ${found}`);
		});

		it("rejects a cycle", () => {
			expect.assertions(1);

			const node: Record<string, unknown> = { name: "loop" };
			node["self"] = node;

			expect(() => toJsonValue(node, "fixture")).toThrow(
				"fixture: expected JSON data, found a cyclic reference at $.self"
			);
		});
	});
});
