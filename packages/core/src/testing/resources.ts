import type { Resource, ResourceSchema } from "../index.ts";
import { normalizeResource } from "../index.ts";

/** A minimal valid resource document. `overrides` replaces top-level keys. */
export function resourceSchema(entity: string, overrides: Readonly<Record<string, unknown>> = {}): ResourceSchema {
	return {
		entity,
		fields: { title: { type: "string" } },
		generate: {},
		identity: { id: true },
		...overrides
	};
}

export function testResource(entity: string, overrides: Readonly<Record<string, unknown>> = {}): Resource {
	return normalizeResource(resourceSchema(entity, overrides), `resources/${entity.toLowerCase()}.yaml`);
}
