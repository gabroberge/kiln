import type { ArkErrors, Type } from "arktype";
import { type } from "arktype";

import type { Diagnostic } from "./diagnostics.ts";
import { ResourceValidationError } from "./diagnostics.ts";

/** An enum owned by a resource. Plugins may add keys of their own. */
export interface EnumSpec {
	readonly [extension: string]: unknown;
	readonly typeName: string;
	readonly values: readonly string[];
}

/** A field of a resource. Plugins may add keys of their own. */
export interface FieldSpec {
	readonly default?: boolean | number | string;
	readonly enum?: string;
	readonly maxLength?: number;
	readonly nullable?: boolean;
	readonly [extension: string]: unknown;
	readonly required?: boolean;
	readonly type: FieldType;
	readonly validate?: readonly ValidatorSpec[];
}

export type FieldType = "boolean" | "datetime" | "enum" | "integer" | "number" | "string";

export interface ResourceIdentity {
	readonly id: boolean;
	readonly [extension: string]: unknown;
}

/**
 * A resource document. The core vocabulary is closed; every other key belongs to the plugin that
 * declares it, and `generate` is an open bag of plugin-owned flags.
 */
export interface ResourceSchema {
	readonly entity: string;
	readonly enums?: Readonly<Record<string, EnumSpec>>;
	readonly fields: Readonly<Record<string, FieldSpec>>;
	readonly generate: Readonly<Record<string, unknown>>;
	readonly identity: ResourceIdentity;
	readonly [extension: string]: unknown;
	readonly schemaVersion?: 1;
}

export interface SchemaFailure {
	diagnostics: Diagnostic[];
	ok: false;
}

export interface SchemaOrigin {
	file: string;
	resource: string;
}

export type SchemaOutcome<T> = SchemaFailure | SchemaSuccess<T>;

export interface SchemaSuccess<T> {
	ok: true;
	value: T;
}

/** A constraint on a field: its name, or a single-key object giving the name and its argument. */
export type ValidatorSpec = Readonly<Record<string, boolean | number | string>> | string;

const validatorType = type("string > 0").or(
	type({ "[string]": "boolean | number | string" }).narrow(
		(value, context) => Object.keys(value).length === 1 || context.mustBe("an object with a single key")
	)
);

export const fieldSpecType: Type<object> = type({
	"+": "ignore",
	"default?": "boolean | number | string",
	"enum?": type("string > 0").describe("the name of an entry of the resource's enums; used when type is enum"),
	"maxLength?": "number",
	"nullable?": type("boolean").describe("whether null is an accepted value"),
	"required?": type("boolean").describe("whether a value must be provided when the resource is created"),
	type: "'boolean' | 'datetime' | 'enum' | 'integer' | 'number' | 'string'",
	"validate?": validatorType.array()
});

export const enumSpecType: Type<object> = type({
	"+": "ignore",
	typeName: "string > 0",
	values: "string[]"
});

export const resourceIdentityType: Type<object> = type({
	"+": "ignore",
	id: type("boolean").describe("whether the resource has a primary identifier")
});

export const resourceSchemaType: Type<object> = type({
	"+": "ignore",
	entity: "string > 0",
	"enums?": { "[string]": enumSpecType },
	fields: { "[string]": fieldSpecType },
	generate: { "[string]": "unknown" },
	identity: resourceIdentityType,
	"schemaVersion?": "1"
});

/** Applies an ArkType schema and turns its errors into diagnostics for the resource at `origin`. */
export function applySchema<T>(schema: Type<T>, data: unknown, origin: SchemaOrigin): SchemaOutcome<T> {
	const out = schema(data);

	if (out instanceof type.errors) {
		return { diagnostics: schemaDiagnostics(out, origin), ok: false };
	}

	return { ok: true, value: out as T };
}

/** The validator's constraint name: the string itself, or the key of its single-key object. */
export function constraintNameOf(validator: ValidatorSpec): string {
	if (typeof validator === "string") {
		return validator;
	}

	return Object.keys(validator)[0] ?? "";
}

/**
 * Checks a raw document against the core vocabulary. Unknown keys are kept: they belong to plugins.
 * `file` names the document in diagnostics.
 */
export function parseResourceSchema(raw: unknown, file: string): ResourceSchema {
	const outcome = applySchema(resourceSchemaType, raw, { file, resource: entityNameOf(raw) });

	if (!outcome.ok) {
		throw new ResourceValidationError(outcome.diagnostics);
	}

	return outcome.value as ResourceSchema;
}

function entityNameOf(raw: unknown): string {
	if (
		typeof raw === "object" &&
		raw !== null &&
		"entity" in raw &&
		typeof raw.entity === "string" &&
		raw.entity !== ""
	) {
		return raw.entity;
	}

	return "(unknown)";
}

function schemaDiagnostics(errors: ArkErrors, origin: SchemaOrigin): Diagnostic[] {
	return [...errors].map((error) => {
		const segments = error.path.map(String);
		const message = [error.propString, error.message].filter((part) => part !== "").join(" ");
		const diagnostic: Diagnostic = { file: origin.file, message, resource: origin.resource };
		const [container, field] = segments;

		if (container === "fields" && field !== undefined) {
			diagnostic.field = field;
		}

		return diagnostic;
	});
}
