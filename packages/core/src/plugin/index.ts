export type { Constraint, ConstraintAmendment, Constraints } from "./constraints.ts";
export { createConstraintRegistry, defineConstraint } from "./constraints.ts";
export type { Derivation, DerivationScope, DerivationSpec, Derivations } from "./derivations.ts";
export { createDerivationRegistry, defineDerivation } from "./derivations.ts";
export type {
	Capabilities,
	Concerns,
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
	ResourceScopedUnit,
	ResourceSetValidationContext,
	ResourceSetValidator,
	ResourceValidationContext,
	ResourceValidator,
	SemanticConstraintSpec,
	UnitRequirement,
	ValidationRule,
	ValidationRuleArguments
} from "./plugin.ts";
export { collectPluginIdentities, composePlugins, generationUnit, resourceUnit } from "./plugin.ts";
export type { ResourceSchemaHandle, ValidatedResource, ValidatedResources } from "./schema-handles.ts";
export {
	assertValidatedFor,
	collectValidatedResources,
	defineResourceSchema,
	issueValidatedResource
} from "./schema-handles.ts";
export type { AuthoringPredicate, AuthoringRequirement, SemanticConstraint } from "./semantic-constraints.ts";
export { unmetRequirements } from "./semantic-constraints.ts";
export type { Capability, Concern, SlotKey, SlotKind, SlotReader } from "./slots.ts";
export { createSlotRegistry, defineCapability, defineConcern } from "./slots.ts";
export type { TemplateChecksum, TemplateSpec, Templates } from "./templates.ts";
export { createTemplateRegistry, templateFile } from "./templates.ts";
