import { compareText } from "../shared/index.ts";

declare const valueType: unique symbol;

/** A value computed for each resource after validation and before emission. Never persisted. */
export interface Derivation<T> {
	readonly id: string;
	readonly [valueType]?: T;
}

export interface DerivationEngine<TContext> {
	/** Computes every derivation for one resource, dependencies first. */
	derive(context: TContext): Derivations;
	ids(): string[];
}

export interface DerivationRegistry<TContext> {
	freeze(): DerivationEngine<TContext>;
	register<T>(derivation: Derivation<T>, spec: DerivationSpec<TContext, T>): void;
}

/** The derived values of one resource. */
export interface Derivations {
	get<T>(derivation: Derivation<T>): T | undefined;
	ids(): string[];
	require<T>(derivation: Derivation<T>): T;
}

export interface DerivationScope {
	derivations: Derivations;
}

export interface DerivationSpec<TContext, T> {
	/** `context.derivations` exposes only the derivations listed in `dependsOn`. */
	compute: (context: DerivationScope & TContext) => T;
	dependsOn?: readonly Derivation<unknown>[];
}

interface StoredSpec<TContext> {
	compute: (context: DerivationScope & TContext) => unknown;
	dependsOn: string[];
}

export function createDerivationRegistry<TContext>(): DerivationRegistry<TContext> {
	const specs = new Map<string, StoredSpec<TContext>>();
	let frozen = false;

	return {
		freeze(): DerivationEngine<TContext> {
			if (frozen) {
				throw new Error("Derivations are frozen");
			}

			frozen = true;

			const order = evaluationOrder(specs);

			return Object.freeze({
				derive(context: TContext): Derivations {
					const values = new Map<string, unknown>();

					for (const [id, spec] of order) {
						const value = spec.compute({ ...context, derivations: readerOf(values, spec.dependsOn, id) });

						if (value === undefined) {
							throw new Error(`Derivation "${id}" value cannot be undefined`);
						}

						values.set(id, value);
					}

					return readerOf(values, [...values.keys()]);
				},
				ids: () => [...specs.keys()].sort(compareText)
			});
		},
		register(derivation, spec): void {
			if (frozen) {
				throw new Error("Derivations are frozen");
			}

			if (specs.has(derivation.id)) {
				throw new Error(`Derivation "${derivation.id}" is already registered`);
			}

			const dependsOn = [...new Set((spec.dependsOn ?? []).map((dependency) => dependency.id))];

			specs.set(derivation.id, { compute: spec.compute, dependsOn });
		}
	};
}

export function defineDerivation<T>(id: string): Derivation<T> {
	if (id === "") {
		throw new Error("Derivation id must be a non-empty string");
	}

	return Object.freeze({ id });
}

/**
 * Orders derivations so that each comes after its dependencies. Ids are visited in code-unit
 * order, so the result does not depend on registration order.
 */
function evaluationOrder<TContext>(specs: ReadonlyMap<string, StoredSpec<TContext>>): [string, StoredSpec<TContext>][] {
	const order: [string, StoredSpec<TContext>][] = [];
	const placed = new Set<string>();

	function place(id: string, dependents: readonly string[]): void {
		if (dependents.includes(id)) {
			const cycle = [...dependents.slice(dependents.indexOf(id)), id].join(" -> ");

			throw new Error(`Derivation cycle: ${cycle}`);
		}

		if (placed.has(id)) {
			return;
		}

		const spec = specs.get(id);

		if (spec === undefined) {
			throw new Error(`Derivation "${dependents.at(-1)}" depends on unregistered derivation "${id}"`);
		}

		for (const dependency of [...spec.dependsOn].sort(compareText)) {
			place(dependency, [...dependents, id]);
		}

		placed.add(id);
		order.push([id, spec]);
	}

	for (const id of [...specs.keys()].sort(compareText)) {
		place(id, []);
	}

	return order;
}

function readerOf(values: ReadonlyMap<string, unknown>, visible: readonly string[], reader?: string): Derivations {
	const readable = new Set(visible);

	return Object.freeze({
		get<T>(derivation: Derivation<T>): T | undefined {
			if (!readable.has(derivation.id)) {
				return undefined;
			}

			return values.get(derivation.id) as T | undefined;
		},
		ids: () => [...readable].sort(compareText),
		require<T>(derivation: Derivation<T>): T {
			if (!readable.has(derivation.id)) {
				throw new Error(unreadableMessage(derivation.id, reader));
			}

			return values.get(derivation.id) as T;
		}
	});
}

function unreadableMessage(id: string, reader: string | undefined): string {
	if (reader === undefined) {
		return `Derivation "${id}" is not registered`;
	}

	return `Derivation "${reader}" cannot use "${id}" without declaring it in dependsOn`;
}
