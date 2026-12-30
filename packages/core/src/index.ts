export { KILN_METADATA_DIRECTORY, writeFileAtomic, writeMetadataFile } from "./atomic-write.ts";
export type { AuthoringContract, AuthoringExtension } from "./authoring-contract.ts";
export { CORE_OWNER, describeAuthoring } from "./authoring-contract.ts";
export type {
	ArtifactFinding,
	ArtifactFindingKind,
	CheckFinding,
	CheckResult,
	SealedStateInput,
	StateFinding
} from "./check.ts";
export { check, checkSealedState, formatCheckResult } from "./check.ts";
export { assertSha256Hex, checksumFile, isSha256Hex, sha256 } from "./checksum.ts";
export type { KilnConfig } from "./config.ts";
export { defineKilnConfig, parseKilnConfig } from "./config.ts";
export type { Constraint, ConstraintAmendment, ConstraintRegistry, Constraints } from "./constraints.ts";
export { createConstraintRegistry, defineConstraint } from "./constraints.ts";
export type {
	Derivation,
	DerivationEngine,
	DerivationRegistry,
	Derivations,
	DerivationScope,
	DerivationSpec
} from "./derivations.ts";
export { createDerivationRegistry, defineDerivation } from "./derivations.ts";
export type { DesiredState, DesiredStateCandidate } from "./desired-state.ts";
export { admitDesiredState } from "./desired-state.ts";
export type { DocumentInspection, RegisteredKey } from "./document-inspection.ts";
export { inspectDocument } from "./document-inspection.ts";
export type { DiffResult } from "./diff.ts";
export { diff, formatDiffResult } from "./diff.ts";
export type { Diagnostic } from "./diagnostics.ts";
export { formatDiagnostic, ResourceValidationError, validateEach } from "./diagnostics.ts";
export type { EmitRun } from "./emit.ts";
export { collectDerivedResources, emitArtifacts } from "./emit.ts";
export { normalizeErrorMessage } from "./error-message.ts";
export type { GenerateResult } from "./generate.ts";
export { formatGenerateResult, generate } from "./generate.ts";
export { KILN_GENERATION_ABI } from "./generation-abi.ts";
export { generationCachePath, readGenerationCache, writeGenerationCache } from "./generation-cache.ts";
export type { GenerationInputs, GenerationIntent, SchemaInput } from "./generation-identity.ts";
export { generationFingerprint, generationInputKey } from "./generation-identity.ts";
export type { Generator } from "./generator.ts";
export { createGenerator } from "./generator.ts";
export type { JsonObject, JsonPrimitive, JsonValue } from "./json.ts";
export { canonicalJson, toJsonValue } from "./json.ts";
export type { Lockfile, LockfileContent, SealedArtifact } from "./lockfile.ts";
export { KILN_LOCK_PATH, parseLockfile, readLockfile, writeLockfile } from "./lockfile.ts";
export { listLeftoverFiles, listOwnedFiles } from "./owned-files.ts";
export { GENERATED_CODE_MARKER, hasOwnershipMarker } from "./ownership-marker.ts";
export type { PathInspection, ResolvedPathInspection, SymlinkPathInspection } from "./path-inspection.ts";
export {
	describeSymlink,
	ensureRepoDirectory,
	inspectRepoPath,
	isAbsentPathError,
	readRepoFile,
	readRepoTextFile
} from "./path-inspection.ts";
export type { PendingPhase, PendingReceipt, PendingReceiptContent } from "./pending-receipt.ts";
export {
	clearPendingReceipt,
	parsePendingReceipt,
	PENDING_RECEIPT_PATH,
	readPendingReceipt,
	writePendingReceipt
} from "./pending-receipt.ts";
export { parsePersistedDocument, readJsonDocument } from "./persisted-document.ts";
export type { PipelineInput, PipelineResult } from "./pipeline.ts";
export { runPipeline } from "./pipeline.ts";
export type { GenerationPlan, PlanInput, WorkspacePlan } from "./planning.ts";
export { planGeneration, planWorkspaceGeneration } from "./planning.ts";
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
export type { Project } from "./project.ts";
export { findConfigFile, KILN_CONFIG_FILE, loadPlanInput, loadProject } from "./project.ts";
export type {
	ApplyInput,
	ArtifactChange,
	ArtifactMutation,
	CreateArtifact,
	DeleteArtifact,
	ReconcileInput,
	UnchangedArtifact,
	UpdateArtifact
} from "./reconciliation.ts";
export { applyChanges, pendingMutations, reconcile } from "./reconciliation.ts";
export type { DuplicatePathPolicy } from "./repo-path.ts";
export {
	assertWithinOwnedRoots,
	canonicalRepoPath,
	canonicalRepoPathFrom,
	canonicalRepoPathList,
	isWithinOwnedRoots,
	toRepoPath
} from "./repo-path.ts";
export type { ResourceCollection } from "./resource-collection.ts";
export { createResourceCollection } from "./resource-collection.ts";
export type {
	AuthoringInput,
	CreatedResource,
	ResourceInspection,
	ResourceReport,
	ResourceStatus
} from "./resource-authoring.ts";
export { createResource, formatResourceReports, inspectResource, validateResources } from "./resource-authoring.ts";
export type { ResourceDocument, ResourceFile, UnreadableResourceFile } from "./resource-discovery.ts";
export { discoverResourceDocuments, readResourceFiles } from "./resource-discovery.ts";
export type { ResourceName } from "./resource-name.ts";
export { parseResourceName } from "./resource-name.ts";
export type {
	EnumSpec,
	FieldSpec,
	FieldType,
	ResourceIdentity,
	ResourceSchema,
	SchemaFailure,
	SchemaOrigin,
	SchemaOutcome,
	SchemaSuccess,
	ValidatorSpec
} from "./resource-schema.ts";
export {
	applySchema,
	constraintNameOf,
	enumSpecType,
	fieldSpecType,
	parseResourceSchema,
	resourceIdentityType,
	resourceSchemaType
} from "./resource-schema.ts";
export type { ResourceValidationParts } from "./resource-validation.ts";
export { validateResource } from "./resource-validation.ts";
export type { Resource, ResourceOrigin, ResourceSource } from "./resource.ts";
export { normalizeResource } from "./resource.ts";
export type { SealAdmission, SealAdmissionInput, SealIntent } from "./seal-admission.ts";
export { admitSeal, receiptMatchesIntent } from "./seal-admission.ts";
export type { SealResult } from "./seal.ts";
export { formatSealResult, seal } from "./seal.ts";
export type { ResourceSchemaHandle, ValidatedResource, ValidatedResources } from "./schema-handles.ts";
export { assertValidatedFor, collectValidatedResources, defineResourceSchema } from "./schema-handles.ts";
export type { AuthoringPredicate, AuthoringRequirement, SemanticConstraint } from "./semantic-constraints.ts";
export { formatPredicate, isConcretePath, predicateHolds, unmetRequirements } from "./semantic-constraints.ts";
export type { Capability, Concern, SlotKey, SlotKind, SlotReader, SlotRegistry } from "./slots.ts";
export { createSlotRegistry, defineCapability, defineConcern } from "./slots.ts";
export type { TemplateChecksum, TemplateRegistry, Templates, TemplateSpec } from "./templates.ts";
export { createTemplateRegistry, templateFile } from "./templates.ts";
export { compareText } from "./text-order.ts";
