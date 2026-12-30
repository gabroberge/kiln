import { sha256 } from "./checksum.ts";
import type { JsonValue } from "./json.ts";
import { canonicalJson } from "./json.ts";
import type { PluginIdentity } from "./plugin.ts";
import type { TemplateChecksum } from "./templates.ts";
import { compareText } from "./text-order.ts";

/** Everything the desired state is a function of. */
export interface GenerationInputs {
	abi: number;
	derivationIds: readonly string[];
	/** In composition order: the order plugins register in is part of the identity. */
	plugins: readonly PluginIdentity[];
	schemaHandleIds: readonly string[];
	schemas: readonly SchemaInput[];
	/** Repository-relative source root, `.` for the repository root. */
	srcRoot: string;
	templates: readonly TemplateChecksum[];
	unitIds: readonly string[];
}

/** The inputs of a generation together with the shape of what it produces. */
export interface GenerationIntent extends GenerationInputs {
	artifactPaths: readonly string[];
	ownedRoots: readonly string[];
}

export interface SchemaInput {
	schema: JsonValue;
	/** Repository-relative path of the resource file. */
	sourceFile: string;
}

/** Identifies an intent. Two generations with the same fingerprint target the same artifact set. */
export function generationFingerprint(intent: GenerationIntent): string {
	return sha256(
		canonicalJson({
			...canonicalInputs(intent),
			artifactPaths: sorted(intent.artifactPaths),
			ownedRoots: sorted(intent.ownedRoots)
		})
	);
}

/** Identifies the inputs alone, before anything is validated, derived or emitted. */
export function generationInputKey(inputs: GenerationInputs): string {
	return sha256(canonicalJson(canonicalInputs(inputs)));
}

/** Everything but the plugins is ordered here, so that discovery and registration order do not matter. */
function canonicalInputs(inputs: GenerationInputs): Record<string, JsonValue> {
	return {
		abi: inputs.abi,
		derivationIds: sorted(inputs.derivationIds),
		plugins: inputs.plugins.map((plugin) => ({ identity: plugin.identity, name: plugin.name })),
		schemaHandleIds: sorted(inputs.schemaHandleIds),
		schemas: inputs.schemas
			.map((input) => ({ schema: input.schema, sourceFile: input.sourceFile }))
			.sort((left, right) => compareText(left.sourceFile, right.sourceFile)),
		srcRoot: inputs.srcRoot,
		templates: inputs.templates
			.map((template) => ({ checksum: template.checksum, id: template.id }))
			.sort((left, right) => compareText(left.id, right.id)),
		unitIds: sorted(inputs.unitIds)
	};
}

function sorted(values: readonly string[]): string[] {
	return [...values].sort(compareText);
}
