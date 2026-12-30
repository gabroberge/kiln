import type { Resource, ResourceSchema } from "../index.ts";
import type { ResourceDocument } from "../resource/index.ts";
import { normalizeResource } from "../resource/index.ts";

/** An unparsed document for `entity`, as discovery would return it. */
export function resourceDocument(entity: string, overrides: Readonly<Record<string, unknown>> = {}): ResourceDocument {
	return { raw: resourceSchema(entity, overrides), sourceFile: sourceFileOf(entity) };
}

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
	return normalizeResource(resourceSchema(entity, overrides), sourceFileOf(entity));
}

function sourceFileOf(entity: string): string {
	return `resources/${entity.toLowerCase()}.yaml`;
}
