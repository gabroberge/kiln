export type { Diagnostic } from "./diagnostics.ts";
export { ResourceValidationError, formatDiagnostic, validateEach } from "./diagnostics.ts";
export type { ResourceCollection } from "./resource-collection.ts";
export { createResourceCollection } from "./resource-collection.ts";
export type { ResourceDocument, ResourceFile } from "./resource-discovery.ts";
export { discoverResourceDocuments, readResourceFiles } from "./resource-discovery.ts";
export { parseResourceName } from "./resource-name.ts";
export type {
	EnumSpec,
	FieldSpec,
	FieldType,
	ResourceIdentity,
	ResourceSchema,
	ValidatorSpec
} from "./resource-schema.ts";
export { applySchema, constraintNameOf, parseResourceSchema, resourceSchemaType } from "./resource-schema.ts";
export type { Resource, ResourceOrigin, ResourceSource } from "./resource.ts";
export { normalizeResource } from "./resource.ts";
