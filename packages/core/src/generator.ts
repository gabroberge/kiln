import type { Constraints } from "./constraints.ts";
import { createConstraintRegistry } from "./constraints.ts";
import type { Derivations } from "./derivations.ts";
import { createDerivationRegistry } from "./derivations.ts";
import type {
	Capabilities,
	Concerns,
	DeriveContext,
	GenerationUnit,
	OwnedRootInput,
	OwnedRootLocator,
	Plugin,
	PluginIdentity,
	PluginRegistry,
	ResourceSetValidator,
	ResourceValidator,
	SemanticConstraintSpec,
	UnitRequirement,
	ValidationRule
} from "./plugin.ts";
import { collectPluginIdentities } from "./plugin.ts";
import { toRepoPath } from "./repo-path.ts";
import type { ResourceCollection } from "./resource-collection.ts";
import { validateResource, validateResourceSet } from "./resource-validation.ts";
import type { Resource } from "./resource.ts";
import type { ResourceSchemaHandle, ValidatedResource, ValidatedResources } from "./schema-handles.ts";
import { assertValidatedFor } from "./schema-handles.ts";
import type { SemanticConstraint } from "./semantic-constraints.ts";
import { unmetRequirements } from "./semantic-constraints.ts";
import { createSlotRegistry } from "./slots.ts";
import type { Templates } from "./templates.ts";
import { createTemplateRegistry } from "./templates.ts";
import { compareText } from "./text-order.ts";

/** The frozen result of registering a plugin composition. */
export interface Generator {
	readonly capabilities: Capabilities;
	readonly concerns: Concerns;
	readonly constraints: Constraints;
	derivationIds(): string[];
	/** Computes the derivations of a validated resource. Refuses state that validation did not issue for it. */
	derive(resource: Resource, resources: ResourceCollection, validated: ValidatedResource): Derivations;
	/** Owned roots for the current resource set, repository-relative, sorted and without duplicates. */
	ownedRoots(input: OwnedRootInput): string[];
	/** Declared identities in registration order, composed children included. */
	readonly pluginIdentities: readonly PluginIdentity[];
	readonly schemas: readonly ResourceSchemaHandle<unknown>[];
	readonly semanticConstraints: readonly SemanticConstraint[];
	readonly templates: Templates;
	readonly unitRequirements: readonly UnitRequirement[];
	/** In id order, whatever the registration order. */
	readonly units: readonly GenerationUnit[];
	validate(resource: Resource): ValidatedResource;
	/** Runs the checks across resources. Fails with the diagnostics of every resource they report. */
	validateSet(resources: ResourceCollection, validated: ValidatedResources): void;
	readonly validationRules: readonly ValidationRule[];
}

export function createGenerator(plugins: readonly Plugin[]): Generator {
	const pluginIdentities = Object.freeze(collectPluginIdentities(plugins));
	const capabilities = createSlotRegistry("capability");
	const concerns = createSlotRegistry("concern");
	const constraints = createConstraintRegistry();
	const derivations = createDerivationRegistry<DeriveContext>();
	const templates = createTemplateRegistry();
	const units = new Map<string, GenerationUnit>();
	const unitRequirements: UnitRequirement[] = [];
	const validators: ResourceValidator[] = [];
	const setValidators: ResourceSetValidator[] = [];
	const semanticConstraints = new Map<string, SemanticConstraint>();
	const validationRules = new Map<string, ValidationRule>();
	const schemas = new Map<string, ResourceSchemaHandle<unknown>>();
	const ownedRootLocators = new Set<OwnedRootLocator>();

	const registry: PluginRegistry = {
		amendConstraint(constraint, amendment): void {
			constraints.amend(constraint, amendment);
		},
		capability(capability, value): void {
			capabilities.provide(capability, value);
		},
		concern(concern, value): void {
			concerns.provide(concern, value);
		},
		constraint(constraint, contribute): void {
			constraints.register(constraint, contribute);
		},
		derivation(derivation, spec): void {
			derivations.register(derivation, spec);
		},
		ownedRoot(locator): void {
			ownedRootLocators.add(locator);
		},
		replaceConcern(concern, value): void {
			concerns.replace(concern, value);
		},
		replaceTemplate(id, spec): void {
			templates.replace(id, spec);
		},
		requireCapability(capability): void {
			capabilities.require(capability);
		},
		requireConcern(concern): void {
			concerns.require(concern);
		},
		requireUnit(id, when): void {
			unitRequirements.push(Object.freeze({ id, when }));
		},
		schema(handle): void {
			const existing = schemas.get(handle.id);

			if (existing !== undefined && existing !== handle) {
				throw new Error(`Schema "${handle.id}" is already registered`);
			}

			schemas.set(handle.id, handle);
		},
		semanticConstraint(spec): void {
			if (semanticConstraints.has(spec.id)) {
				throw new Error(`Semantic constraint "${spec.id}" is already registered`);
			}

			const constraint = describeSemanticConstraint(spec);

			semanticConstraints.set(spec.id, constraint);
			validators.push((context) => {
				for (const message of unmetRequirements(context.resource, constraint)) {
					context.report(message);
				}

				spec.validate?.(context);
			});
		},
		template(id, spec): void {
			templates.register(id, spec);
		},
		unit(unit): void {
			if (unit.id === "") {
				throw new Error("Generation unit id must be a non-empty string");
			}

			if (units.has(unit.id)) {
				throw new Error(`Generation unit "${unit.id}" is already registered`);
			}

			units.set(unit.id, unit);
		},
		validate(validator): void {
			validators.push(validator);
		},
		validateSet(validator): void {
			setValidators.push(validator);
		},
		validationRule(rule): void {
			if (validationRules.has(rule.name)) {
				throw new Error(`Validation rule "${rule.name}" is already registered`);
			}

			validationRules.set(rule.name, describeValidationRule(rule));
		}
	};

	for (const plugin of plugins) {
		plugin.register(registry);
	}

	const frozenConstraints = constraints.freeze();
	const undocumented = sortedById([...validationRules.keys()]).find((name) => !frozenConstraints.has(name));

	if (undocumented !== undefined) {
		throw new Error(`Validation rule "${undocumented}" has no registered constraint`);
	}

	const frozenCapabilities = capabilities.freeze();
	const frozenConcerns = concerns.freeze();
	const engine = derivations.freeze();
	const frozenSchemas = Object.freeze(
		sortedById([...schemas.keys()])
			.map((id) => schemas.get(id))
			.filter(isDefined)
	);
	const frozenValidators = Object.freeze([...validators]);

	return Object.freeze({
		capabilities: frozenCapabilities,
		concerns: frozenConcerns,
		constraints: frozenConstraints,
		derivationIds: () => engine.ids(),
		derive(resource: Resource, resources: ResourceCollection, validated: ValidatedResource): Derivations {
			assertValidatedFor(validated, resource.entity);

			if (resources.get(resource.entity) !== resource) {
				throw new Error(`Resource "${resource.entity}" is not in the generation set`);
			}

			return engine.derive({
				capabilities: frozenCapabilities,
				concerns: frozenConcerns,
				resource,
				resources,
				validated
			});
		},
		ownedRoots(input: OwnedRootInput): string[] {
			const context = { ...input, capabilities: frozenCapabilities, concerns: frozenConcerns };
			const roots = new Set<string>();

			for (const locate of ownedRootLocators) {
				for (const root of locate(context)) {
					roots.add(toRepoPath(context.repoRoot, root));
				}
			}

			return [...roots].sort(compareText);
		},
		pluginIdentities,
		schemas: frozenSchemas,
		semanticConstraints: Object.freeze(
			sortedById([...semanticConstraints.keys()])
				.map((id) => semanticConstraints.get(id))
				.filter(isDefined)
		),
		templates: templates.freeze(),
		unitRequirements: Object.freeze([...unitRequirements]),
		units: Object.freeze(
			sortedById([...units.keys()])
				.map((id) => units.get(id))
				.filter(isDefined)
		),
		validate: (resource: Resource) =>
			validateResource(resource, {
				capabilities: frozenCapabilities,
				constraints: frozenConstraints,
				schemas: frozenSchemas,
				validators: frozenValidators
			}),
		validateSet(resources: ResourceCollection, validated: ValidatedResources): void {
			validateResourceSet(setValidators, {
				capabilities: frozenCapabilities,
				concerns: frozenConcerns,
				resources,
				validated
			});
		},
		validationRules: Object.freeze(
			sortedById([...validationRules.keys()])
				.map((name) => validationRules.get(name))
				.filter(isDefined)
		)
	});
}

function assertNonEmpty(value: string, label: string): void {
	if (value === "") {
		throw new Error(`${label} must be a non-empty string`);
	}
}

/** The published form of a semantic constraint: frozen, and without its validator. */
function describeSemanticConstraint(spec: SemanticConstraintSpec): SemanticConstraint {
	assertNonEmpty(spec.id, "Semantic constraint id");
	assertNonEmpty(spec.owner, `Semantic constraint "${spec.id}" owner`);
	assertNonEmpty(spec.description, `Semantic constraint "${spec.id}" description`);
	assertNonEmpty(spec.when.path, `Semantic constraint "${spec.id}" when.path`);

	for (const requirement of spec.requires) {
		assertNonEmpty(requirement.path, `Semantic constraint "${spec.id}" requirement path`);
	}

	return Object.freeze({
		description: spec.description,
		id: spec.id,
		owner: spec.owner,
		requires: Object.freeze(spec.requires.map((requirement) => Object.freeze({ ...requirement }))),
		when: Object.freeze({ ...spec.when })
	});
}

function describeValidationRule(rule: ValidationRule): ValidationRule {
	assertNonEmpty(rule.name, "Validation rule name");
	assertNonEmpty(rule.owner, `Validation rule "${rule.name}" owner`);
	assertNonEmpty(rule.description, `Validation rule "${rule.name}" description`);

	return Object.freeze({ ...rule });
}

function isDefined<T>(value: T | undefined): value is T {
	return value !== undefined;
}

function sortedById(ids: string[]): string[] {
	return ids.sort(compareText);
}
