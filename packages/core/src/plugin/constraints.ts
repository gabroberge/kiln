import { compareText } from "../shared/index.ts";

declare const inputType: unique symbol;
declare const outputType: unique symbol;

/**
 * A named contribution: what a constraint such as `positive` or `max` means for one kind of
 * output. A field's `validate` entries refer to constraints by name.
 */
export interface Constraint<TInput, TOutput> {
	readonly [inputType]?: TInput;
	readonly name: string;
	readonly [outputType]?: TOutput;
}

/** Adjusts the output of a constraint another plugin registered. Amendments apply in registration order. */
export type ConstraintAmendment<TOutput> = (output: TOutput) => TOutput;

export interface ConstraintRegistry {
	amend<TOutput>(constraint: Constraint<unknown, TOutput>, amendment: ConstraintAmendment<TOutput>): void;
	freeze(): Constraints;
	register<TInput, TOutput>(constraint: Constraint<TInput, TOutput>, contribute: (input: TInput) => TOutput): void;
}

/** The frozen constraints of a generator. */
export interface Constraints {
	contribute<TInput, TOutput>(constraint: Constraint<TInput, TOutput>, input: TInput): TOutput;
	has(name: string): boolean;
	names(): string[];
}

type Step = (value: unknown) => unknown;

export function createConstraintRegistry(): ConstraintRegistry {
	const contributions = new Map<string, Step>();
	const amendments = new Map<string, Step[]>();
	let frozen = false;

	function assertWritable(): void {
		if (frozen) {
			throw new Error("Constraints are frozen");
		}
	}

	function names(): string[] {
		return [...contributions.keys()].sort(compareText);
	}

	return {
		amend(constraint, amendment): void {
			assertWritable();

			const steps = amendments.get(constraint.name) ?? [];

			steps.push(amendment as Step);
			amendments.set(constraint.name, steps);
		},
		freeze(): Constraints {
			assertWritable();

			const orphan = [...amendments.keys()].filter((name) => !contributions.has(name)).sort(compareText)[0];

			if (orphan !== undefined) {
				throw new Error(`Cannot amend unregistered constraint "${orphan}"`);
			}

			frozen = true;

			return Object.freeze({
				contribute<TInput, TOutput>(constraint: Constraint<TInput, TOutput>, input: TInput): TOutput {
					const contribute = contributions.get(constraint.name);

					if (contribute === undefined) {
						const registered = names().join(", ");

						throw new Error(
							`Constraint "${constraint.name}" is not registered\nregistered: ${registered || "(none)"}`
						);
					}

					const steps = amendments.get(constraint.name) ?? [];

					return steps.reduce((output, amend) => amend(output), contribute(input)) as TOutput;
				},
				has: (name: string) => contributions.has(name),
				names
			});
		},
		register(constraint, contribute): void {
			assertWritable();

			if (contributions.has(constraint.name)) {
				throw new Error(`Constraint "${constraint.name}" is already registered`);
			}

			contributions.set(constraint.name, contribute as Step);
		}
	};
}

export function defineConstraint<TInput, TOutput>(name: string): Constraint<TInput, TOutput> {
	if (name === "") {
		throw new Error("Constraint name must be a non-empty string");
	}

	return Object.freeze({ name });
}
