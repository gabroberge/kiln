export type { KilnConfig } from "./project/index.ts";
export { defineKilnConfig } from "./project/index.ts";
export type {
	AuthoringPredicate,
	AuthoringRequirement,
	Capabilities,
	Capability,
	Concern,
	Concerns,
	Constraint,
	ConstraintAmendment,
	Constraints,
	Derivation,
	DerivationScope,
	DerivationSpec,
	Derivations,
	DeriveContext,
	DerivedResources,
	GeneratedFile,
	GenerationEmitContext,
	GenerationScopedUnit,
	GenerationUnit,
	OwnedRootContext,
	OwnedRootInput,
	OwnedRootLocator,
	Plugin,
	PluginIdentity,
	PluginRegistry,
	ResourceEmitContext,
	ResourceGate,
	ResourceSchemaHandle,
	ResourceScopedUnit,
	ResourceSetValidationContext,
	ResourceSetValidator,
	ResourceValidationContext,
	ResourceValidator,
	SemanticConstraint,
	SemanticConstraintSpec,
	SlotKey,
	SlotKind,
	SlotReader,
	TemplateSpec,
	Templates,
	ValidatedResource,
	ValidatedResources,
	ValidationRule,
	ValidationRuleArguments
} from "./plugin/index.ts";
export {
	composePlugins,
	defineCapability,
	defineConcern,
	defineConstraint,
	defineDerivation,
	defineResourceSchema,
	generationUnit,
	resourceUnit,
	templateFile
} from "./plugin/index.ts";
export type { JsonObject, JsonPrimitive, JsonValue } from "./shared/index.ts";
export { GENERATED_CODE_MARKER } from "./filesystem/index.ts";
export type {
	EnumSpec,
	FieldSpec,
	FieldType,
	Resource,
	ResourceCollection,
	ResourceIdentity,
	ResourceOrigin,
	ResourceSchema,
	ResourceSource,
	ValidatorSpec
} from "./resource/index.ts";
export { constraintNameOf } from "./resource/index.ts";
