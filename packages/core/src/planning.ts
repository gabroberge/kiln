import path from "node:path";

import { sha256 } from "./checksum.ts";
import type { DesiredState } from "./desired-state.ts";
import { admitDesiredState } from "./desired-state.ts";
import { validateEach } from "./diagnostics.ts";
import { KILN_GENERATION_ABI } from "./generation-abi.ts";
import { readGenerationCache, writeGenerationCache } from "./generation-cache.ts";
import type { GenerationInputs } from "./generation-identity.ts";
import { generationFingerprint, generationInputKey } from "./generation-identity.ts";
import type { Generator } from "./generator.ts";
import { createGenerator } from "./generator.ts";
import { toJsonValue } from "./json.ts";
import { locateOwnedRoots, runPipeline } from "./pipeline.ts";
import type { Plugin } from "./plugin.ts";
import { canonicalRepoPath, toRepoPath } from "./repo-path.ts";
import type { ResourceCollection } from "./resource-collection.ts";
import { createResourceCollection } from "./resource-collection.ts";
import type { ResourceDocument } from "./resource-discovery.ts";
import type { ResourceSchema } from "./resource-schema.ts";
import { parseResourceSchema } from "./resource-schema.ts";
import { normalizeResource } from "./resource.ts";
import type { ValidatedResources } from "./schema-handles.ts";
import { sameMembers } from "./string-sets.ts";

/** A desired state with its fingerprint and everything that was built to compute it. */
export interface GenerationPlan extends DesiredState {
	fingerprint: string;
	generator: Generator;
	resources: ResourceCollection;
	validated: ValidatedResources;
}

export interface PlanInput {
	documents: readonly ResourceDocument[];
	plugins: readonly Plugin[];
	repoRoot: string;
	/** Absolute, or relative to the repository root. */
	srcRoot: string;
}

export interface WorkspacePlan extends DesiredState {
	/** True when the desired state came from the cache. */
	cacheHit: boolean;
	fingerprint: string;
}

interface ComputedGeneration {
	desired: DesiredState;
	validated: ValidatedResources;
}

interface ParsedDocument {
	schema: ResourceSchema;
	sourceFile: string;
}

interface PreparedGeneration {
	generator: Generator;
	inputs: GenerationInputs;
	resources: ResourceCollection;
	srcRoot: string;
}

/**
 * Computes the desired state from scratch: parse, register, validate, derive, emit, locate owned
 * roots, admit. Nothing is read from or written to the output tree.
 */
export function planGeneration(input: PlanInput): GenerationPlan {
	const prepared = prepareGeneration(input);
	const computed = computeDesiredState(input.repoRoot, prepared);

	return {
		...computed.desired,
		fingerprint: fingerprintOf(prepared.inputs, computed.desired),
		generator: prepared.generator,
		resources: prepared.resources,
		validated: computed.validated
	};
}

/**
 * Plans for the working tree, where speed matters more than recomputation: a cached desired
 * state for the same inputs replaces derivation and emission. The resources are still validated,
 * and where Kiln may write is still decided by the plugins: a cached state is used only if its
 * owned roots are the ones they declare now. A fresh state is stored for the next run.
 *
 * Sealing and checking must use {@link planGeneration}: what they record or verify is never
 * taken from the cache.
 */
export function planWorkspaceGeneration(input: PlanInput): WorkspacePlan {
	const prepared = prepareGeneration(input);
	const key = generationInputKey(prepared.inputs);
	const cached = readGenerationCache(input.repoRoot, key);

	if (cached !== undefined && sameMembers(cached.ownedRoots, declaredOwnedRoots(input.repoRoot, prepared))) {
		return { ...cached, cacheHit: true, fingerprint: fingerprintOf(prepared.inputs, cached) };
	}

	const { desired } = computeDesiredState(input.repoRoot, prepared);

	writeGenerationCache(input.repoRoot, key, desired);

	return { ...desired, cacheHit: false, fingerprint: fingerprintOf(prepared.inputs, desired) };
}

function computeDesiredState(repoRoot: string, prepared: PreparedGeneration): ComputedGeneration {
	const result = runPipeline(prepared.generator, {
		repoRoot,
		resources: prepared.resources,
		srcRoot: prepared.srcRoot
	});

	return { desired: admitDesiredState(repoRoot, result), validated: result.validated };
}

function declaredOwnedRoots(repoRoot: string, prepared: PreparedGeneration): string[] {
	return locateOwnedRoots(prepared.generator, {
		repoRoot,
		resources: prepared.resources,
		srcRoot: prepared.srcRoot
	});
}

function fingerprintOf(inputs: GenerationInputs, desired: DesiredState): string {
	return generationFingerprint({
		...inputs,
		artifacts: desired.files.map((file) => ({ checksum: sha256(file.contents), path: file.relativePath })),
		ownedRoots: desired.ownedRoots
	});
}

function parseDocument(repoRoot: string, document: ResourceDocument): ParsedDocument {
	const sourceFile = canonicalRepoPath(repoRoot, document.sourceFile);

	return { schema: parseResourceSchema(document.raw, sourceFile), sourceFile };
}

function prepareGeneration(input: PlanInput): PreparedGeneration {
	const parsed = validateEach(input.documents, (document) => parseDocument(input.repoRoot, document));
	const generator = createGenerator(input.plugins);
	const srcRoot = path.resolve(input.repoRoot, input.srcRoot);

	return {
		generator,
		inputs: {
			abi: KILN_GENERATION_ABI,
			derivationIds: generator.derivationIds(),
			plugins: generator.pluginIdentities,
			schemaHandleIds: generator.schemas.map((handle) => handle.id),
			schemas: parsed.map(({ schema, sourceFile }) => ({
				schema: toJsonValue(schema, sourceFile),
				sourceFile
			})),
			srcRoot: sourceRootKey(input.repoRoot, srcRoot),
			templates: generator.templates.checksums(),
			unitIds: generator.units.map((unit) => unit.id)
		},
		resources: createResourceCollection(
			parsed.map(({ schema, sourceFile }) => normalizeResource(schema, sourceFile))
		),
		srcRoot
	};
}

function sourceRootKey(repoRoot: string, srcRoot: string): string {
	if (srcRoot === path.resolve(repoRoot)) {
		return ".";
	}

	return toRepoPath(repoRoot, srcRoot);
}
