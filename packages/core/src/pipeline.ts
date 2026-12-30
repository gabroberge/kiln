import type { Derivations } from "./derivations.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { ResourceValidationError } from "./diagnostics.ts";
import { collectDerivedResources, emitArtifacts } from "./emit.ts";
import type { Generator } from "./generator.ts";
import type { GeneratedFile } from "./plugin.ts";
import type { ResourceCollection } from "./resource-collection.ts";
import type { ValidatedResource, ValidatedResources } from "./schema-handles.ts";
import { collectValidatedResources } from "./schema-handles.ts";

export interface PipelineInput {
	repoRoot: string;
	resources: ResourceCollection;
	/** Absolute path of the configured source root. */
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

	const ownedRoots = generator.ownedRoots({
		repoRoot: input.repoRoot,
		resources: input.resources,
		srcRoot: input.srcRoot,
		validated
	});

	return { files, ownedRoots, validated };
}

function validateAll(generator: Generator, resources: ResourceCollection): ValidatedResources {
	const states: ValidatedResource[] = [];
	const diagnostics: Diagnostic[] = [];

	for (const resource of resources.all()) {
		try {
			states.push(generator.validate(resource));
		} catch (error) {
			if (!(error instanceof ResourceValidationError)) {
				throw error;
			}

			diagnostics.push(...error.diagnostics);
		}
	}

	if (diagnostics.length > 0) {
		throw new ResourceValidationError(diagnostics);
	}

	return collectValidatedResources(states);
}
