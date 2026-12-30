import type { Type } from "arktype";

import { compareText } from "../shared/index.ts";

/**
 * A plugin's overlay on the resource document: the keys it owns and their shape. The overlay is
 * applied to the whole document once per resource; reading the handle afterwards returns the
 * stored result and never parses again.
 */
export interface ResourceSchemaHandle<T> {
	readonly id: string;
	readonly type: Type<T>;
}

/** What validation established for one resource. Only validation can produce it. */
export interface ValidatedResource {
	readonly entity: string;
	get<T>(handle: ResourceSchemaHandle<T>): T | undefined;
	ids(): string[];
	require<T>(handle: ResourceSchemaHandle<T>): T;
}

/** The validated state of every resource of a generation. */
export interface ValidatedResources {
	entities(): string[];
	get(entity: string): ValidatedResource | undefined;
	require(entity: string): ValidatedResource;
}

const issued = new WeakSet<ValidatedResource>();

/**
 * Checks that `validated` came out of validation and belongs to `entity`, so that a structural
 * look-alike or another resource's state cannot stand in for it.
 */
export function assertValidatedFor(validated: ValidatedResource, entity: string): void {
	if (!issued.has(validated)) {
		throw new Error(`Resource "${entity}" has not been validated`);
	}

	if (validated.entity !== entity) {
		throw new Error(`Validated state of "${validated.entity}" cannot be used for resource "${entity}"`);
	}
}

export function collectValidatedResources(states: readonly ValidatedResource[]): ValidatedResources {
	const byEntity = new Map<string, ValidatedResource>();

	for (const state of states) {
		assertValidatedFor(state, state.entity);
		byEntity.set(state.entity, state);
	}

	return Object.freeze({
		entities: () => [...byEntity.keys()].sort(compareText),
		get: (entity: string) => byEntity.get(entity),
		require(entity: string): ValidatedResource {
			const state = byEntity.get(entity);

			if (state === undefined) {
				throw new Error(`Resource "${entity}" has not been validated`);
			}

			return state;
		}
	});
}

export function defineResourceSchema<T>(id: string, type: Type<T>): ResourceSchemaHandle<T> {
	if (id === "") {
		throw new Error("Schema id must be a non-empty string");
	}

	return Object.freeze({ id, type });
}

/** Records the outcome of validating one resource. Called by resource validation only. */
export function issueValidatedResource(entity: string, values: ReadonlyMap<string, unknown>): ValidatedResource {
	const stored = new Map(values);

	const state: ValidatedResource = Object.freeze({
		entity,
		get: <T>(handle: ResourceSchemaHandle<T>) => stored.get(handle.id) as T | undefined,
		ids: () => [...stored.keys()].sort(compareText),
		require<T>(handle: ResourceSchemaHandle<T>): T {
			if (!stored.has(handle.id)) {
				throw new Error(`Schema "${handle.id}" is not registered, so "${entity}" has no value for it`);
			}

			return stored.get(handle.id) as T;
		}
	});

	issued.add(state);

	return state;
}
