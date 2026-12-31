import type { Resource, ResourceCollection } from "../resource/index.ts";
import type { JsonValue } from "../shared/index.ts";
import { toJsonValue } from "../shared/index.ts";
import type { Constraint, Constraints, Interpretation, Interpreter } from "./constraints.ts";
import type { Derivation, Derivations, DerivationSpec } from "./derivations.ts";
import type { ResourceSchemaHandle, ValidatedResource, ValidatedResources } from "./schema-handles.ts";
import type { SemanticConstraint } from "./semantic-constraints.ts";
import type { Capability, Concern, SlotReader } from "./slots.ts";
import type { Templates, TemplateSpec } from "./templates.ts";

export type Capabilities = SlotReader<"capability">;

export type Concerns = SlotReader<"concern">;

/** What a derivation can read. It runs after every resource of the generation has been validated. */
export interface DeriveContext {
	capabilities: Capabilities;
	concerns: Concerns;
	resource: Resource;
	resources: ResourceCollection;
	validated: ValidatedResource;
}

/** The derived values of every resource of a generation. */
export interface DerivedResources {
	require(entity: string): Derivations;
}

/** An artifact held in memory. `contents` must already carry the ownership marker. */
export interface GeneratedFile {
	contents: string;
	/** Repository-relative path. */
	relativePath: string;
}

/** What a generation-scoped unit can read: the whole resource set and everything computed for it. */
export interface GenerationEmitContext {
	capabilities: Capabilities;
	concerns: Concerns;
	constraints: Constraints;
	derived: DerivedResources;
	/** Absolute path of the repository. It differs between machines: never write it into a file. */
	repoRoot: string;
	resources: ResourceCollection;
	/** The configured source root, relative to the repository root; `.` when it is the root itself. */
	srcRoot: string;
	templates: Templates;
	validated: ValidatedResources;
}

export interface GenerationScopedUnit {
	readonly emit: (context: GenerationEmitContext) => GeneratedFile[];
	readonly id: string;
	readonly scope: "generation";
}

/**
 * Produces artifacts in memory and never touches the filesystem. A resource-scoped unit runs once
 * per resource; a generation-scoped unit runs once for the whole set.
 */
export type GenerationUnit = GenerationScopedUnit | ResourceScopedUnit;

export interface InterpretationRequirement {
	readonly interpretation: Interpretation<never, unknown>;
	readonly when: ResourceGate;
}

export interface OwnedRootContext extends OwnedRootInput {
	capabilities: Capabilities;
	concerns: Concerns;
}

/** The part of an {@link OwnedRootContext} that changes from one generation to the next. */
export interface OwnedRootInput {
	repoRoot: string;
	resources: ResourceCollection;
	/** The configured source root, relative to the repository root; `.` when it is the root itself. */
	srcRoot: string;
	validated: ValidatedResources;
}

/**
 * Returns the directories, or single files, a plugin generates into for the current resource set,
 * absolute or relative to the repository root. Kiln looks for its own leftover files only there.
 */
export type OwnedRootLocator = (context: OwnedRootContext) => readonly string[];

/**
 * A unit of extension. `generationIdentity` is the plugin's own statement of its generation
 * semantics: change it whenever the plugin would generate something different from the same
 * input. Kiln does not inspect the plugin's code to detect that.
 */
export interface Plugin {
	/** Present on a plugin made by {@link composePlugins}: its children, in registration order. */
	readonly composed?: readonly Plugin[];
	readonly generationIdentity: JsonValue;
	readonly name: string;
	register(registry: PluginRegistry): void;
}

export interface PluginIdentity {
	identity: JsonValue;
	name: string;
}

/** What a plugin can register. Everything is frozen once every plugin has registered. */
export interface PluginRegistry {
	capability<T>(capability: Capability<T>, value: T): void;
	concern<T>(concern: Concern<T>, value: T): void;
	/** Defines a field constraint. Every resource that declares it is validated against the definition. */
	constraint<TArgument>(constraint: Constraint<TArgument>): void;
	derivation<T>(derivation: Derivation<T>, spec: DerivationSpec<DeriveContext, T>): void;
	/** Gives `constraint` its translation in `interpretation`. A constraint has one per interpretation. */
	interpretConstraint<TArgument, TInput, TOutput>(
		interpretation: Interpretation<TInput, TOutput>,
		constraint: Constraint<TArgument>,
		interpreter: Interpreter<TArgument, TInput, TOutput>
	): void;
	ownedRoot(locator: OwnedRootLocator): void;
	replaceConcern<T>(concern: Concern<T>, value: T): void;
	replaceTemplate(id: string, spec: TemplateSpec): void;
	requireCapability(capability: Capability<unknown>): void;
	requireConcern(concern: Concern<unknown>): void;
	/**
	 * Declares that every constraint a resource uses must have a translation in `interpretation`
	 * whenever `when` holds for it. A resource that uses one without is invalid.
	 */
	requireInterpretation(interpretation: Interpretation<never, unknown>, when: ResourceGate): void;
	/** Declares that unit `id` must be registered whenever `when` holds for a resource. */
	requireUnit(id: string, when: ResourceGate): void;
	schema(handle: ResourceSchemaHandle<unknown>): void;
	semanticConstraint(constraint: SemanticConstraintSpec): void;
	template(id: string, spec: TemplateSpec): void;
	unit(unit: GenerationUnit): void;
	/** Adds a check that runs after every schema overlay has accepted the resource. */
	validate(validator: ResourceValidator): void;
	/** Adds a check across resources. It runs once every resource is valid on its own. */
	validateSet(validator: ResourceSetValidator): void;
}

/** What a resource-scoped unit can read: the generation context narrowed to its resource. */
export interface ResourceEmitContext extends GenerationEmitContext {
	derivations: Derivations;
	resource: Resource;
	validatedResource: ValidatedResource;
}

export type ResourceGate = (resource: Resource, validated: ValidatedResource) => boolean;

export interface ResourceScopedUnit {
	readonly emit: (context: ResourceEmitContext) => GeneratedFile[];
	readonly id: string;
	readonly scope: "resource";
}

export interface ResourceSetValidationContext {
	capabilities: Capabilities;
	concerns: Concerns;
	/** Records a problem with one resource of the set, optionally attached to one of its fields. */
	report: (resource: Resource, message: string, field?: string) => void;
	resources: ResourceCollection;
	validated: ValidatedResources;
}

export type ResourceSetValidator = (context: ResourceSetValidationContext) => void;

export interface ResourceValidationContext {
	capabilities: Capabilities;
	/** Records a problem with the resource, optionally attached to one of its fields. */
	report: (message: string, field?: string) => void;
	resource: Resource;
	validated: ValidatedResource;
}

export type ResourceValidator = (context: ResourceValidationContext) => void;

export interface SemanticConstraintSpec extends SemanticConstraint {
	/** Runs for every resource in addition to the declared requirements. */
	readonly validate?: ResourceValidator;
}

export interface UnitRequirement {
	readonly id: string;
	readonly when: ResourceGate;
}

/** Identity of the plugin {@link composePlugins} returns. Its children keep their own. */
const COMPOSITION_IDENTITY: JsonValue = { version: 1 };

/**
 * Declared identities of the plugins and of everything they compose, in registration order.
 * Fails on a name used twice and on an identity that is not JSON.
 */
export function collectPluginIdentities(plugins: readonly Plugin[]): PluginIdentity[] {
	const identities: PluginIdentity[] = [];
	const names = new Set<string>();

	function collect(plugin: Plugin): void {
		if (names.has(plugin.name)) {
			throw new Error(`Plugin "${plugin.name}" is already registered`);
		}

		if (!Object.hasOwn(plugin, "generationIdentity")) {
			throw new Error(`Plugin "${plugin.name}" must declare generationIdentity`);
		}

		names.add(plugin.name);
		identities.push({
			identity: toJsonValue(plugin.generationIdentity, `Plugin "${plugin.name}" generationIdentity`),
			name: plugin.name
		});

		for (const child of plugin.composed ?? []) {
			collect(child);
		}
	}

	for (const plugin of plugins) {
		collect(plugin);
	}

	return identities;
}

/** Groups plugins under one name. Children register in the order given. */
export function composePlugins(name: string, plugins: readonly Plugin[]): Plugin {
	const composed = Object.freeze([...plugins]);

	return {
		composed,
		generationIdentity: COMPOSITION_IDENTITY,
		name,
		register(registry): void {
			for (const plugin of composed) {
				plugin.register(registry);
			}
		}
	};
}

export function generationUnit(id: string, emit: GenerationScopedUnit["emit"]): GenerationScopedUnit {
	return Object.freeze({ emit, id, scope: "generation" });
}

export function resourceUnit(id: string, emit: ResourceScopedUnit["emit"]): ResourceScopedUnit {
	return Object.freeze({ emit, id, scope: "resource" });
}
