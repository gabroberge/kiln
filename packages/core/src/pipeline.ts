import type { Derivations } from "./derivations.ts";
import { validateEach } from "./diagnostics.ts";
import { collectDerivedResources, emitArtifacts } from "./emit.ts";
import type { Generator } from "./generator.ts";
import type { GeneratedFile } from "./plugin.ts";
import type { ResourceCollection } from "./resource-collection.ts";
import type { ValidatedResources } from "./schema-handles.ts";
import { collectValidatedResources } from "./schema-handles.ts";

export interface PipelineInput {
	repoRoot: string;
	resources: ResourceCollection;
	/** The configured source root, relative to the repository root. */
	srcRoot: string;
}

export interface PipelineResult {
	files: GeneratedFile[];
	ownedRoots: string[];
	validated: ValidatedResources;
}

/**
 * Validates every resource, then derives, then emits, then locates owned roots. Nothing is
 * derived or emitted unless the whole set is valid, and the diagnostics of every invalid
 * resource are reported together.
 */
/** Validates every resource and returns the roots the plugins declare for them, without deriving or emitting. */
export function locateOwnedRoots(generator: Generator, input: PipelineInput): string[] {
	return ownedRootsOf(generator, input, validateAll(generator, input.resources));
}

export function runPipeline(generator: Generator, input: PipelineInput): PipelineResult {
	const validated = validateAll(generator, input.resources);
	const derivations = new Map<string, Derivations>();

	for (const resource of input.resources.all()) {
		const state = validated.require(resource.entity);

		derivations.set(resource.entity, generator.derive(resource, input.resources, state));
	}

	const files = emitArtifacts({
		capabilities: generator.capabilities,
		concerns: generator.concerns,
		constraints: generator.constraints,
		derived: collectDerivedResources(derivations),
		repoRoot: input.repoRoot,
		resources: input.resources,
		srcRoot: input.srcRoot,
		templates: generator.templates,
		unitRequirements: generator.unitRequirements,
		units: generator.units,
		validated
	});

	return { files, ownedRoots: ownedRootsOf(generator, input, validated), validated };
}

function ownedRootsOf(generator: Generator, input: PipelineInput, validated: ValidatedResources): string[] {
	return generator.ownedRoots({
		repoRoot: input.repoRoot,
		resources: input.resources,
		srcRoot: input.srcRoot,
		validated
	});
}

function validateAll(generator: Generator, resources: ResourceCollection): ValidatedResources {
	const validated = collectValidatedResources(
		validateEach(resources.all(), (resource) => generator.validate(resource))
	);

	generator.validateSet(resources, validated);

	return validated;
}
