import type { Constraint, FieldType } from "@kiln/core";
import { defineConstraint } from "@kiln/core";

/** A field constraint as ArkType sees it: it contributes an expression, such as `number >= 1`. */
export type ArktypeConstraint = Constraint<ArktypeConstraintInput, string>;

/** What a field constraint receives when a schema is generated. */
export interface ArktypeConstraintInput {
	/** The argument written in the resource file; `undefined` when the constraint is named alone. */
	argument: ConstraintArgument;
	/** The ArkType expression of the field's type, such as `string` or `number.integer`. */
	base: string;
}

export type ConstraintArgument = boolean | number | string | undefined;

export interface FieldRule {
	description: string;
	expression: (input: ArktypeConstraintInput) => string;
	fieldTypes: readonly FieldType[];
	name: string;
	takesNumber: boolean;
}

export const FIELD_RULES: readonly FieldRule[] = [
	{
		description: "The value is not above the given number.",
		expression: ({ argument, base }) => `${base} <= ${String(argument)}`,
		fieldTypes: ["integer", "number"],
		name: "max",
		takesNumber: true
	},
	{
		description: "The value is not below the given number.",
		expression: ({ argument, base }) => `${base} >= ${String(argument)}`,
		fieldTypes: ["integer", "number"],
		name: "min",
		takesNumber: true
	},
	{
		description: "The value has at least the given number of characters.",
		expression: ({ argument, base }) => `${base} >= ${String(argument)}`,
		fieldTypes: ["string"],
		name: "minLength",
		takesNumber: true
	},
	{
		description: "The value contains something other than whitespace.",
		expression: () => String.raw`/\S/`,
		fieldTypes: ["string"],
		name: "notBlank",
		takesNumber: false
	}
];

/**
 * The constraint a `validate` entry named `name` stands for in a generated schema. A plugin that
 * adds a field constraint registers this handle, and returns an expression that includes the base
 * type when it needs one.
 */
export function arktypeConstraint(name: string): ArktypeConstraint {
	return defineConstraint<ArktypeConstraintInput, string>(name);
}
