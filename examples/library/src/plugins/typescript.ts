import type {
	FieldSpec,
	GeneratedFile,
	Plugin,
	Resource,
	ResourceEmitContext,
	ResourceSchemaHandle,
	ResourceSetValidationContext,
	ValidatedResources
} from "@kiln/core";
import { defineResourceSchema, resourceUnit, templateFile, toRepoPath } from "@kiln/core";
import type { Type } from "arktype";
import { type } from "arktype";
import path from "node:path";

import { LAYOUT } from "./layout.ts";
import type { Reference } from "./references.ts";
import { REFERENCES, referencesOf } from "./references.ts";

interface ModelEnum {
	typeName: string;
	union: string;
}

interface ModelProperty {
	name: string;
	type: string;
}

interface TypesFlags {
	types?: boolean;
}

interface TypesOverlay {
	generate: TypesFlags;
}

const MODEL_TEMPLATE = "library.typescript.model";

const SCALAR_TYPES = {
	boolean: "boolean",
	datetime: "string",
	integer: "number",
	number: "number",
	string: "string"
} as const;

const typesOverlayType: Type<TypesOverlay> = type({
	"+": "ignore",
	generate: {
		"+": "ignore",
		"types?": type("boolean").describe("whether a TypeScript interface is generated for the resource")
	}
});

const TYPES_SCHEMA: ResourceSchemaHandle<TypesOverlay> = defineResourceSchema("library.typescript", typesOverlayType);

/** Generates one TypeScript interface per resource that asks for it with `generate.types`. */
export function typescriptPlugin(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "library-typescript",
		register(registry): void {
			registry.requireConcern(LAYOUT);
			registry.schema(TYPES_SCHEMA);
			registry.validateSet(reportUntypedTargets);
			registry.template(MODEL_TEMPLATE, templateFile(import.meta.url, "./typescript-model.hbs"));
			registry.unit(resourceUnit("library.typescript.model", emitModel));
			registry.ownedRoot(({ concerns, srcRoot }) => [
				path.join(srcRoot, concerns.require(LAYOUT).modelsDirectory)
			]);
		}
	};
}

function emitModel(context: ResourceEmitContext): GeneratedFile[] {
	const { concerns, derivations, repoRoot, resource, srcRoot, templates, validated } = context;

	if (!generatesTypes(validated, resource.entity)) {
		return [];
	}

	const layout = concerns.require(LAYOUT);
	const references = derivations.require(REFERENCES);
	const targets = [...new Set(references.map((reference) => reference.target))];
	const directory = toRepoPath(repoRoot, path.join(srcRoot, layout.modelsDirectory));

	const contents = templates.render(MODEL_TEMPLATE, {
		entity: resource.entity,
		enums: enumsOf(resource),
		imports: targets.map((entity) => ({ entity, file: layout.fileName(entity) })),
		properties: propertiesOf(resource, references)
	});

	return [{ contents, relativePath: `${directory}/${layout.fileName(resource.entity)}.ts` }];
}

function enumsOf(resource: Resource): ModelEnum[] {
	return Object.values(resource.enums ?? {}).map((spec) => ({
		typeName: spec.typeName,
		union: spec.values.map((value) => JSON.stringify(value)).join(" | ")
	}));
}

function fieldType(resource: Resource, field: FieldSpec): string {
	let base: string;

	if (field.type === "enum") {
		base = resource.enums?.[field.enum ?? ""]?.typeName ?? "string";
	} else {
		base = SCALAR_TYPES[field.type];
	}

	if (field.nullable === true) {
		return `${base} | null`;
	}

	return base;
}

function generatesTypes(validated: ValidatedResources, entity: string): boolean {
	return validated.require(entity).require(TYPES_SCHEMA).generate.types === true;
}

function propertiesOf(resource: Resource, references: readonly Reference[]): ModelProperty[] {
	const properties: ModelProperty[] = [];

	if (resource.identity.id) {
		properties.push({ name: "id", type: "string" });
	}

	for (const [name, field] of Object.entries(resource.fields)) {
		properties.push({ name, type: fieldType(resource, field) });
	}

	for (const reference of references) {
		properties.push({ name: reference.name, type: referenceType(reference) });
	}

	return properties;
}

function referenceType(reference: Reference): string {
	const identifier = `${reference.target}["id"]`;

	if (reference.required) {
		return identifier;
	}

	return `${identifier} | null`;
}

/** A generated interface imports the interface of each resource it refers to. */
function reportUntypedTargets({ report, resources, validated }: ResourceSetValidationContext): void {
	for (const resource of resources.all()) {
		if (!generatesTypes(validated, resource.entity)) {
			continue;
		}

		for (const reference of referencesOf(validated.require(resource.entity))) {
			const targetExists = resources.get(reference.target) !== undefined;

			if (targetExists && !generatesTypes(validated, reference.target)) {
				report(resource, `needs "${reference.target}" to set generate.types`, `references.${reference.name}`);
			}
		}
	}
}
