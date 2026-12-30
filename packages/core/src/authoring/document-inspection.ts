import type { JsonObject, JsonValue } from "../shared/index.ts";
import { compareText } from "../shared/index.ts";
import type { AuthoringContract } from "./authoring-contract.ts";
import { CORE_OWNER } from "./authoring-contract.ts";

/** How the keys of a resource document relate to the contract. Values are not validated. */
export interface DocumentInspection {
	/** Keys a schema declares, in path order. */
	registered: RegisteredKey[];
	/** Paths of the keys no schema declares, in path order: typos, or keys of a plugin that is not composed. */
	unregistered: string[];
}

export interface RegisteredKey {
	/** `core`, or the id of the schema handle that declares the key. */
	owner: string;
	/** Dot-separated path of the key in the document. */
	path: string;
}

interface OwnedSchema {
	owner: string;
	schema: JsonValue;
}

/**
 * Classifies every key of a document. A key is registered when a schema names it at that place,
 * the core first, then extensions in id order. The keys of a map whose entries a schema
 * describes, such as field names, are data: they are neither registered nor unregistered, and
 * their values are inspected in turn.
 */
export function inspectDocument(contract: AuthoringContract, document: unknown): DocumentInspection {
	const inspection: DocumentInspection = { registered: [], unregistered: [] };

	const schemas: OwnedSchema[] = [
		{ owner: CORE_OWNER, schema: contract.core },
		...contract.extensions.map((extension) => ({ owner: extension.id, schema: extension.schema }))
	];

	classifyKeys(document, schemas, "", inspection);

	inspection.registered.sort((left, right) => compareText(left.path, right.path));
	inspection.unregistered.sort(compareText);

	return inspection;
}

/** A union describes an object through each of its branches. */
function branchesOf(schema: JsonValue): JsonObject[] {
	if (!isJsonObject(schema)) {
		return [];
	}

	const alternatives = [schema["anyOf"], schema["oneOf"]].flatMap((union) => {
		if (Array.isArray(union)) {
			return union.flatMap(branchesOf);
		}

		return [];
	});

	return [schema, ...alternatives];
}

function classifyKeys(
	value: unknown,
	schemas: readonly OwnedSchema[],
	parentPath: string,
	out: DocumentInspection
): void {
	if (!isPlainObject(value)) {
		return;
	}

	for (const [key, nested] of Object.entries(value)) {
		const path = joinPath(parentPath, key);
		const declaring = subSchemas(schemas, (branch) => propertyOf(branch, key));
		const [first] = declaring;

		if (first !== undefined) {
			out.registered.push({ owner: first.owner, path });
			classifyKeys(nested, declaring, path, out);

			continue;
		}

		const entries = subSchemas(schemas, entrySchemaOf);

		if (entries.length > 0) {
			classifyKeys(nested, entries, path, out);
		} else {
			out.unregistered.push(path);
		}
	}
}

/** The schema of a map's entries, unless it says nothing about them. */
function entrySchemaOf(schema: JsonObject): JsonValue | undefined {
	const entries = schema["additionalProperties"];

	if (isJsonObject(entries) && Object.keys(entries).length > 0) {
		return entries;
	}

	return undefined;
}

function isJsonObject(value: JsonValue | undefined): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function joinPath(parentPath: string, key: string): string {
	if (parentPath === "") {
		return key;
	}

	return `${parentPath}.${key}`;
}

function propertyOf(schema: JsonObject, key: string): JsonValue | undefined {
	const properties = schema["properties"];

	if (isJsonObject(properties)) {
		return properties[key];
	}

	return undefined;
}

function subSchemas(
	schemas: readonly OwnedSchema[],
	select: (branch: JsonObject) => JsonValue | undefined
): OwnedSchema[] {
	return schemas.flatMap(({ owner, schema }) =>
		branchesOf(schema).flatMap((branch) => {
			const selected = select(branch);

			if (selected === undefined) {
				return [];
			}

			return [{ owner, schema: selected }];
		})
	);
}
