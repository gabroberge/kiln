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
	const validated = collectValidatedResources(
		validateEach(input.resources.all(), (resource) => generator.validate(resource))
	);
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
