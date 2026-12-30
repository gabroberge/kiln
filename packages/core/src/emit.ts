import type { Derivations } from "./derivations.ts";
import type {
	DerivedResources,
	GeneratedFile,
	GenerationEmitContext,
	GenerationUnit,
	ResourceEmitContext,
	UnitRequirement
} from "./plugin.ts";
import { canonicalRepoPath } from "./repo-path.ts";
import type { Resource } from "./resource.ts";

export interface EmitRun extends GenerationEmitContext {
	unitRequirements: readonly UnitRequirement[];
	/** In the order they must run. */
	units: readonly GenerationUnit[];
}

export function collectDerivedResources(byEntity: ReadonlyMap<string, Derivations>): DerivedResources {
	const derived = new Map(byEntity);

	return Object.freeze({
		require(entity: string): Derivations {
			const derivations = derived.get(entity);

			if (derivations === undefined) {
				throw new Error(`Resource "${entity}" has no derivations in this generation`);
			}

			return derivations;
		}
	});
}

/**
 * Runs every unit and returns the artifacts with canonical paths. Fails when a unit a resource
 * requires is not registered, or when two artifacts share a path.
 */
export function emitArtifacts(run: EmitRun): GeneratedFile[] {
	assertRequiredUnits(run);

	const files: GeneratedFile[] = [];
	const paths = new Set<string>();

	for (const unit of run.units) {
		for (const file of emitUnit(unit, run)) {
			const relativePath = canonicalRepoPath(run.repoRoot, file.relativePath);

			if (paths.has(relativePath)) {
				throw new Error(`Duplicate generated path "${relativePath}" (emitted again by unit "${unit.id}")`);
			}

			paths.add(relativePath);
			files.push({ contents: file.contents, relativePath });
		}
	}

	return files;
}

function assertRequiredUnits(run: EmitRun): void {
	const registered = new Set(run.units.map((unit) => unit.id));

	for (const resource of run.resources.all()) {
		for (const requirement of run.unitRequirements) {
			if (!registered.has(requirement.id) && requirement.when(resource, run.validated.require(resource.entity))) {
				throw new Error(
					`Resource "${resource.entity}" requires generation unit "${requirement.id}", which is not registered`
				);
			}
		}
	}
}

function emitUnit(unit: GenerationUnit, run: EmitRun): GeneratedFile[] {
	if (unit.scope === "generation") {
		return unit.emit(run);
	}

	return run.resources.all().flatMap((resource) => unit.emit(resourceContext(run, resource)));
}

function resourceContext(run: EmitRun, resource: Resource): ResourceEmitContext {
	return {
		...run,
		derivations: run.derived.require(resource.entity),
		resource,
		validatedResource: run.validated.require(resource.entity)
	};
}
