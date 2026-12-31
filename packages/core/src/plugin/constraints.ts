import type { Type } from "arktype";
import { type } from "arktype";

import type { FieldSpec, FieldType, ValidatorSpec } from "../resource/index.ts";
import { constraintNameOf } from "../resource/index.ts";
import { compareText } from "../shared/index.ts";

declare const inputType: unique symbol;
declare const outputType: unique symbol;

/**
 * What a field constraint means: its name in a field's `validate` list, the field types it applies
 * to and the argument it takes. Resources are validated against it, and authoring tools describe
 * it. How it shows in an artifact is not part of it: that is an {@link Interpretation}.
 */
export interface Constraint<TArgument> {
	/** The type of the argument written with the name. Without it, the constraint takes none. */
	readonly argument?: Type<TArgument>;
	readonly description: string;
	/** The field types the constraint applies to. Without it, all of them. */
	readonly fieldTypes?: readonly FieldType[];
	readonly name: string;
}

/** A constraint as authoring tools show it. `argument` describes the type of its argument. */
export interface ConstraintDescription {
	readonly argument?: string;
	readonly description: string;
	readonly fieldTypes?: readonly FieldType[];
	readonly name: string;
}

export interface ConstraintRegistry {
	define<TArgument>(constraint: Constraint<TArgument>): void;
	freeze(): Constraints;
	interpret<TArgument, TInput, TOutput>(
		interpretation: Interpretation<TInput, TOutput>,
		constraint: Constraint<TArgument>,
		interpreter: Interpreter<TArgument, TInput, TOutput>
	): void;
}

/** The frozen constraints of a generator. */
export interface Constraints {
	/** The defined constraints, in name order. */
	describe(): ConstraintDescription[];
	has(name: string): boolean;
	/**
	 * Translates a `validate` entry of a valid resource. Fails when the constraint has no such
	 * interpretation: check with {@link Constraints.interprets}, or require the interpretation for the
	 * resources that need it.
	 */
	interpret<TInput, TOutput>(
		interpretation: Interpretation<TInput, TOutput>,
		validator: ValidatorSpec,
		input: TInput
	): TOutput;
	/** Whether constraint `name` has an interpretation in `interpretation`. */
	interprets(interpretation: Interpretation<never, unknown>, name: string): boolean;
	names(): string[];
	/** What is wrong with the `validate` entries of a field, one message each. */
	violations(field: FieldSpec): string[];
}

/**
 * One way of translating constraints, owned by the plugin that consumes the translations: an
 * expression of a validation library, a sentence of a documentation page. Any plugin may give a
 * constraint its interpretation in it.
 */
export interface Interpretation<TInput, TOutput> {
	readonly id: string;
	readonly [inputType]?: (input: TInput) => void;
	readonly [outputType]?: TOutput;
}

/** Translates one constraint, given its argument and what the consumer knows about the field. */
export type Interpreter<TArgument, TInput, TOutput> = (argument: TArgument, input: TInput) => TOutput;

type Definition = Constraint<unknown>;

interface Interpreted {
	constraint: Definition;
	interpreter: Interpreter<unknown, unknown, unknown>;
}

/**
 * The argument a field gives to `constraint`, or `undefined` when the field does not declare it.
 * Meant for a resource that passed validation: the argument is not checked again.
 */
export function constraintArgumentOf<TArgument>(
	field: FieldSpec,
	constraint: Constraint<TArgument>
): TArgument | undefined {
	const declared = (field.validate ?? []).find((validator) => constraintNameOf(validator) === constraint.name);

	if (declared === undefined) {
		return undefined;
	}

	return argumentOf(declared) as TArgument | undefined;
}

export function createConstraintRegistry(): ConstraintRegistry {
	const definitions = new Map<string, Definition>();
	const interpretations = new Map<string, Map<string, Interpreted>>();
	let frozen = false;

	function assertWritable(): void {
		if (frozen) {
			throw new Error("Constraints are frozen");
		}
	}

	function names(): string[] {
		return [...definitions.keys()].sort(compareText);
	}

	function violationOf(field: FieldSpec, validator: ValidatorSpec): string | undefined {
		const name = constraintNameOf(validator);
		const definition = definitions.get(name);

		if (definition === undefined) {
			return `constraint "${name}" is not registered\nregistered: ${names().join(", ") || "(none)"}`;
		}

		if (definition.fieldTypes?.includes(field.type) === false) {
			return `constraint "${name}" applies to ${definition.fieldTypes.join(", ")} fields, not ${field.type}`;
		}

		return argumentViolationOf(definition, argumentOf(validator));
	}

	return {
		define(constraint): void {
			assertWritable();

			const existing = definitions.get(constraint.name);

			if (existing !== undefined && existing !== constraint) {
				throw new Error(`Constraint "${constraint.name}" is already defined`);
			}

			definitions.set(constraint.name, constraint);
		},
		freeze(): Constraints {
			assertWritable();

			for (const id of [...interpretations.keys()].sort(compareText)) {
				for (const [name, { constraint }] of interpretations.get(id) ?? []) {
					const defined = definitions.get(name);

					if (defined !== undefined && defined !== constraint) {
						throw new Error(
							`Interpretation "${id}" of "${name}" targets another constraint than the one defined`
						);
					}
				}
			}

			frozen = true;

			return Object.freeze({
				describe: () =>
					names()
						.map((name) => definitions.get(name))
						.filter((definition) => definition !== undefined)
						.map(describeConstraint),
				has: (name: string) => definitions.has(name),
				interpret<TInput, TOutput>(
					interpretation: Interpretation<TInput, TOutput>,
					validator: ValidatorSpec,
					input: TInput
				): TOutput {
					const name = constraintNameOf(validator);
					const found = interpretations.get(interpretation.id)?.get(name);

					if (found === undefined) {
						throw new Error(`Constraint "${name}" has no "${interpretation.id}" interpretation`);
					}

					return found.interpreter(argumentOf(validator), input) as TOutput;
				},
				interprets: (interpretation: Interpretation<never, unknown>, name: string) =>
					interpretations.get(interpretation.id)?.has(name) === true,
				names,
				violations: (field: FieldSpec) =>
					(field.validate ?? [])
						.map((validator) => violationOf(field, validator))
						.filter((violation) => violation !== undefined)
			});
		},
		interpret(interpretation, constraint, interpreter): void {
			assertWritable();

			const interpreted = interpretations.get(interpretation.id) ?? new Map<string, Interpreted>();

			if (interpreted.has(constraint.name)) {
				throw new Error(`Constraint "${constraint.name}" already has a "${interpretation.id}" interpretation`);
			}

			interpreted.set(constraint.name, {
				constraint,
				interpreter: interpreter as Interpreted["interpreter"]
			});
			interpretations.set(interpretation.id, interpreted);
		}
	};
}

export function defineConstraint<TArgument = undefined>(constraint: Constraint<TArgument>): Constraint<TArgument> {
	if (constraint.name === "") {
		throw new Error("Constraint name must be a non-empty string");
	}

	if (constraint.description === "") {
		throw new Error(`Constraint "${constraint.name}" description must be a non-empty string`);
	}

	return Object.freeze({ ...constraint });
}

export function defineInterpretation<TInput, TOutput>(id: string): Interpretation<TInput, TOutput> {
	if (id === "") {
		throw new Error("Interpretation id must be a non-empty string");
	}

	return Object.freeze({ id });
}

function argumentOf(validator: ValidatorSpec): boolean | number | string | undefined {
	if (typeof validator === "string") {
		return undefined;
	}

	return Object.values(validator)[0];
}

function argumentViolationOf(definition: Definition, argument: unknown): string | undefined {
	if (definition.argument === undefined) {
		if (argument === undefined) {
			return undefined;
		}

		return `constraint "${definition.name}" takes no argument`;
	}

	if (argument === undefined) {
		return `constraint "${definition.name}" requires an argument: ${definition.argument.description}`;
	}

	if (definition.argument(argument) instanceof type.errors) {
		const given = JSON.stringify(argument);

		return `constraint "${definition.name}" argument must be ${definition.argument.description} (was ${given})`;
	}

	return undefined;
}

function describeConstraint(constraint: Definition): ConstraintDescription {
	const description: { -readonly [Key in keyof ConstraintDescription]: ConstraintDescription[Key] } = {
		description: constraint.description,
		name: constraint.name
	};

	if (constraint.argument !== undefined) {
		description.argument = constraint.argument.description;
	}

	if (constraint.fieldTypes !== undefined) {
		description.fieldTypes = [...constraint.fieldTypes];
	}

	return Object.freeze(description);
}
