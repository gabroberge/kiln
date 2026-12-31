import type { ConstraintDescription, JsonObject, JsonValue } from "@gabroberge/kiln-core";
import type { AuthoringContract, ResourceInspection } from "@gabroberge/kiln-core/engine";

/** One line per key a schema declares, then the constraints and rules that go beyond the schemas. */
export function formatAuthoringContract(contract: AuthoringContract): string {
	const sections = [section("Core vocabulary", keyLines(contract.core, ""))];

	for (const extension of contract.extensions) {
		sections.push(section(`Extension ${extension.id}`, keyLines(extension.schema, "")));
	}

	sections.push(
		section(
			"Semantic constraints",
			contract.semanticConstraints.map((constraint) => `${constraint.id}: ${constraint.description}`)
		),
		section("Field constraints", contract.constraints.map(describeConstraint))
	);

	return sections.filter((text) => text !== "").join("\n\n");
}

export function formatResourceInspection(inspection: ResourceInspection): string {
	const lines = [`${inspection.file} (${inspection.resource})`, ""];

	for (const key of inspection.registered) {
		lines.push(`  ${key.path}  [${key.owner}]`);
	}

	for (const path of inspection.unregistered) {
		lines.push(`  ${path}  [unregistered]`);
	}

	return lines.join("\n");
}

function asArray(value: JsonValue | undefined): readonly JsonValue[] {
	if (isJsonArray(value)) {
		return value;
	}

	return [];
}

function asObject(value: JsonValue | undefined): JsonObject | undefined {
	if (typeof value === "object" && value !== null && !isJsonArray(value)) {
		return value;
	}

	return undefined;
}

function branchesOf(schema: JsonObject): JsonObject[] {
	const alternatives = [schema["anyOf"], schema["oneOf"]].flatMap((union) => {
		return asArray(union).flatMap((branch) => {
			const object = asObject(branch);

			if (object === undefined) {
				return [];
			}

			return branchesOf(object);
		});
	});

	return [schema, ...alternatives];
}

function describeConstraint(constraint: ConstraintDescription): string {
	let line = `${constraint.name}: ${constraint.description}`;

	if (constraint.argument !== undefined) {
		line += `; argument: ${constraint.argument}`;
	}

	if (constraint.fieldTypes !== undefined) {
		line += `; fields: ${constraint.fieldTypes.join(", ")}`;
	}

	return line;
}

function describeKey(path: string, schema: JsonObject, required: boolean): string {
	let line = path;

	if (required) {
		line += " (required)";
	}

	const { description } = schema;

	if (typeof description === "string") {
		line += `: ${description}`;
	}

	return line;
}

function isJsonArray(value: JsonValue | undefined): value is readonly JsonValue[] {
	return Array.isArray(value);
}

/** Keys of a schema as dotted paths. The entries of a map appear under `<name>`. */
function keyLines(schema: JsonObject, prefix: string): string[] {
	const lines = new Set<string>();

	for (const branch of branchesOf(schema)) {
		const properties = asObject(branch["properties"]) ?? {};
		const required = new Set(asArray(branch["required"]));

		for (const [key, value] of Object.entries(properties)) {
			const property = asObject(value) ?? {};
			const path = `${prefix}${key}`;

			lines.add(describeKey(path, property, required.has(key)));

			for (const nested of keyLines(property, `${path}.`)) {
				lines.add(nested);
			}
		}

		const entries = asObject(branch["additionalProperties"]);

		if (entries !== undefined) {
			for (const nested of keyLines(entries, `${prefix}<name>.`)) {
				lines.add(nested);
			}
		}
	}

	return [...lines];
}

function section(title: string, lines: readonly string[]): string {
	if (lines.length === 0) {
		return "";
	}

	return [title, ...lines.map((line) => `  ${line}`)].join("\n");
}
