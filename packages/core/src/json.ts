import { compareText } from "./text-order.ts";

export interface JsonObject {
	readonly [key: string]: JsonValue;
}

export type JsonPrimitive = boolean | number | string | null;

export type JsonValue = JsonObject | JsonPrimitive | readonly JsonValue[];

/**
 * Serializes a JSON value with object keys in code-unit order and no insignificant whitespace,
 * so that two values that differ only in key order produce the same text.
 */
export function canonicalJson(value: JsonValue): string {
	return JSON.stringify(sortKeys(value));
}

/**
 * Checks that `value` is plain JSON data: no functions, class instances, non-finite numbers,
 * `undefined` or cycles. `origin` names the value in the error message.
 */
export function toJsonValue(value: unknown, origin: string): JsonValue {
	assertJson(value, "$", origin, new Set<object>());

	return value as JsonValue;
}

function assertJson(value: unknown, location: string, origin: string, ancestors: Set<object>): void {
	if (value === null || typeof value === "string" || typeof value === "boolean") {
		return;
	}

	if (typeof value === "number") {
		if (!Number.isFinite(value)) {
			throw notJson(origin, location, "a non-finite number");
		}

		return;
	}

	if (typeof value !== "object") {
		throw notJson(origin, location, `a value of type ${typeof value}`);
	}

	if (ancestors.has(value)) {
		throw notJson(origin, location, "a cyclic reference");
	}

	ancestors.add(value);

	if (Array.isArray(value)) {
		value.forEach((item: unknown, index) => {
			assertJson(item, `${location}[${index}]`, origin, ancestors);
		});
	} else {
		assertPlainObject(value, location, origin);

		for (const [key, nested] of Object.entries(value)) {
			assertJson(nested, `${location}.${key}`, origin, ancestors);
		}
	}

	ancestors.delete(value);
}

function assertPlainObject(value: object, location: string, origin: string): void {
	const prototype: unknown = Object.getPrototypeOf(value);

	if (prototype !== Object.prototype && prototype !== null) {
		throw notJson(origin, location, "an object that is not a plain object");
	}
}

function isJsonArray(value: JsonObject | readonly JsonValue[]): value is readonly JsonValue[] {
	return Array.isArray(value);
}

function notJson(origin: string, location: string, found: string): Error {
	return new Error(`${origin}: expected JSON data, found ${found} at ${location}`);
}

function sortKeys(value: JsonValue): JsonValue {
	if (value === null || typeof value !== "object") {
		return value;
	}

	if (isJsonArray(value)) {
		return value.map(sortKeys);
	}

	const sorted: Record<string, JsonValue> = {};

	for (const key of Object.keys(value).sort(compareText)) {
		const nested = value[key];

		if (nested !== undefined) {
			sorted[key] = sortKeys(nested);
		}
	}

	return sorted;
}
