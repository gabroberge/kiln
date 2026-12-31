import type { Type } from "arktype";

import type { Generator } from "../generator/index.ts";
import type { ConstraintDescription, SemanticConstraint } from "../plugin/index.ts";
import { resourceSchemaType } from "../resource/index.ts";
import type { JsonObject } from "../shared/index.ts";
import { toJsonValue } from "../shared/index.ts";

/** Owner of the keys the core vocabulary declares. Every other owner is a schema handle id. */
export const CORE_OWNER = "core";

/**
 * Everything a person or a tool needs to write a resource file for one plugin composition.
 * The schemas are JSON Schema produced from the very types that validate resources, so the
 * contract cannot describe anything other than what validation enforces.
 */
export interface AuthoringContract {
	/** The field constraints resources are validated against, in name order. */
	constraints: readonly ConstraintDescription[];
	/** JSON Schema of the core vocabulary. */
	core: JsonObject;
	/** One per registered schema handle, in id order. */
	extensions: AuthoringExtension[];
	semanticConstraints: readonly SemanticConstraint[];
}

/** The keys one plugin adds to the resource document, as an overlay on the whole document. */
export interface AuthoringExtension {
	/** Id of the schema handle. */
	id: string;
	schema: JsonObject;
}

export function describeAuthoring(generator: Generator): AuthoringContract {
	return {
		constraints: generator.constraints.describe(),
		core: jsonSchemaOf(resourceSchemaType, CORE_OWNER),
		extensions: generator.schemas.map((handle) => ({
			id: handle.id,
			schema: jsonSchemaOf(handle.type, handle.id)
		})),
		semanticConstraints: generator.semanticConstraints
	};
}

/** What JSON Schema cannot express, such as a predicate, is described by the nearest thing it can. */
function jsonSchemaOf(schema: Type, owner: string): JsonObject {
	const jsonSchema = schema.toJsonSchema({ fallback: (context) => context.base });

	return toJsonValue(jsonSchema, `JSON Schema of "${owner}"`) as JsonObject;
}
