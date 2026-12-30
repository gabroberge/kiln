import type { ResourceSchema } from "./resource-schema.ts";

/** A resource as the engine sees it: its schema, the schema version made explicit, and where it came from. */
export type Resource = ResourceOrigin & ResourceSchema;

export interface ResourceOrigin {
	readonly schemaVersion: 1;
	readonly source: ResourceSource;
}

export interface ResourceSource {
	/** Repository-relative path of the resource file. */
	readonly file: string;
}

/** Builds the normalized, deeply frozen form of a parsed schema. */
export function normalizeResource(schema: ResourceSchema, sourceFile: string): Resource {
	return deepFreeze({ ...structuredClone(schema), schemaVersion: 1, source: { file: sourceFile } });
}

function deepFreeze<T>(value: T): T {
	if (typeof value !== "object" || value === null || Object.isFrozen(value)) {
		return value;
	}

	for (const nested of Object.values(value)) {
		deepFreeze(nested);
	}

	return Object.freeze(value);
}
