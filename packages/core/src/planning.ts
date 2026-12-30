import path from "node:path";

import type { DesiredState } from "./desired-state.ts";
import { admitDesiredState } from "./desired-state.ts";
import { validateEach } from "./diagnostics.ts";
import { KILN_GENERATION_ABI } from "./generation-abi.ts";
import type { GenerationInputs } from "./generation-identity.ts";
import { generationFingerprint } from "./generation-identity.ts";
import type { Generator } from "./generator.ts";
import { createGenerator } from "./generator.ts";
import { toJsonValue } from "./json.ts";
import { runPipeline } from "./pipeline.ts";
import type { Plugin } from "./plugin.ts";
import { canonicalRepoPath, toRepoPath } from "./repo-path.ts";
import type { ResourceCollection } from "./resource-collection.ts";
import { createResourceCollection } from "./resource-collection.ts";
import type { ResourceDocument } from "./resource-discovery.ts";
import type { ResourceSchema } from "./resource-schema.ts";
import { parseResourceSchema } from "./resource-schema.ts";
import { normalizeResource } from "./resource.ts";
import type { ValidatedResources } from "./schema-handles.ts";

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

	const result = runPipeline(prepared.generator, {
		repoRoot: input.repoRoot,
		resources: prepared.resources,
		srcRoot: prepared.srcRoot
	});

	const desired = admitDesiredState(input.repoRoot, result);

	return {
		...desired,
		fingerprint: generationFingerprint({
			...prepared.inputs,
			artifactPaths: desired.files.map((file) => file.relativePath),
			ownedRoots: desired.ownedRoots
		}),
		generator: prepared.generator,
		resources: prepared.resources,
		validated: result.validated
	};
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
