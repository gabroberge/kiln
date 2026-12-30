import { compareText } from "../shared/index.ts";

declare const valueType: unique symbol;

/**
 * Optional behavior one plugin provides and another may require, such as a helper that renders
 * a piece of output.
 */
export type Capability<T> = SlotKey<"capability", T>;

/** A per-generator policy value, such as a naming or a layout convention. */
export type Concern<T> = SlotKey<"concern", T>;

/** A typed id. The value type exists only at compile time. */
export interface SlotKey<TKind extends SlotKind, TValue> {
	readonly id: string;
	readonly kind: TKind;
	readonly [valueType]?: TValue;
}

export type SlotKind = "capability" | "concern";

/** The frozen values of one kind of slot. */
export interface SlotReader<TKind extends SlotKind> {
	get<T>(key: SlotKey<TKind, T>): T | undefined;
	ids(): string[];
	require<T>(key: SlotKey<TKind, T>): T;
}

export interface SlotRegistry<TKind extends SlotKind> {
	freeze(): SlotReader<TKind>;
	/** Registers a value. A slot can be provided only once. */
	provide<T>(key: SlotKey<TKind, T>, value: T): void;
	/** Replaces a provided value. A slot can be replaced only once, so two adapters cannot fight over it. */
	replace<T>(key: SlotKey<TKind, T>, value: T): void;
	/** Declares that the slot must be provided by the time the registry freezes. */
	require(key: SlotKey<TKind, unknown>): void;
}

interface Slot {
	replaced: boolean;
	value: unknown;
}

const LABELS: Readonly<Record<SlotKind, string>> = { capability: "Capability", concern: "Concern" };

export function createSlotRegistry<TKind extends SlotKind>(kind: TKind): SlotRegistry<TKind> {
	const label = LABELS[kind];
	const slots = new Map<string, Slot>();
	const required = new Set<string>();
	let frozen = false;

	function assertWritable(): void {
		if (frozen) {
			throw new Error(`${label}s are frozen`);
		}
	}

	function assertDefined(id: string, value: unknown): void {
		if (value === undefined) {
			throw new Error(`${label} "${id}" value cannot be undefined`);
		}
	}

	function read(id: string): unknown {
		return slots.get(id)?.value;
	}

	return {
		freeze(): SlotReader<TKind> {
			assertWritable();

			const missing = [...required].filter((id) => !slots.has(id)).sort(compareText)[0];

			if (missing !== undefined) {
				throw new Error(`Required ${kind} "${missing}" is not registered`);
			}

			frozen = true;

			return Object.freeze({
				get: <T>(key: SlotKey<TKind, T>) => read(key.id) as T | undefined,
				ids: () => [...slots.keys()].sort(compareText),
				require<T>(key: SlotKey<TKind, T>): T {
					if (!slots.has(key.id)) {
						throw new Error(`${label} "${key.id}" is not registered`);
					}

					return read(key.id) as T;
				}
			});
		},
		provide(key, value): void {
			assertWritable();
			assertDefined(key.id, value);

			if (slots.has(key.id)) {
				throw new Error(`${label} "${key.id}" is already registered`);
			}

			slots.set(key.id, { replaced: false, value });
		},
		replace(key, value): void {
			assertWritable();
			assertDefined(key.id, value);

			const slot = slots.get(key.id);

			if (slot === undefined) {
				throw new Error(`Cannot replace unregistered ${kind} "${key.id}"`);
			}

			if (slot.replaced) {
				throw new Error(`${label} "${key.id}" was already replaced`);
			}

			slots.set(key.id, { replaced: true, value });
		},
		require(key): void {
			assertWritable();
			required.add(key.id);
		}
	};
}

export function defineCapability<T>(id: string): Capability<T> {
	return defineSlot("capability", id);
}

export function defineConcern<T>(id: string): Concern<T> {
	return defineSlot("concern", id);
}

function defineSlot<TKind extends SlotKind, TValue>(kind: TKind, id: string): SlotKey<TKind, TValue> {
	if (id === "") {
		throw new Error(`${LABELS[kind]} id must be a non-empty string`);
	}

	return Object.freeze({ id, kind });
}
