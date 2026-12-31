import type {
	GeneratedFile,
	GenerationEmitContext,
	Plugin,
	ResourceEmitContext,
	ResourceSchemaHandle
} from "@gabroberge/kiln-core";
import {
	defineResourceSchema,
	GENERATED_CODE_MARKER,
	generationUnit,
	resourceUnit,
	templateFile
} from "@gabroberge/kiln-core";
import { persistedTablesOf, registerPersistence, RELATIONAL_TABLE } from "@gabroberge/kiln-plugin-relational";
import type { Type } from "arktype";
import { type } from "arktype";
import path from "node:path";

import type { ModelMember } from "./model-members.ts";
import { modelMembersOf } from "./model-members.ts";

export interface SequelizePluginOptions {
	/** Directory of the generated models, relative to the source root. Defaults to `models`. */
	directory?: string;
	/** Extension written at the end of the imports between generated files, such as `.js`. Defaults to none. */
	importExtension?: string;
}

interface ModelImport {
	entity: string;
	specifier: string;
}

interface ModelLayout {
	directory: string;
	importExtension: string;
}

interface SequelizeFlags {
	sequelize?: boolean;
}

interface SequelizeOverlay {
	generate: SequelizeFlags;
}

const FLAG = "sequelize";
const MODEL_TEMPLATE = "sequelize.model";
const MODELS_TEMPLATE = "sequelize.models";
const NAME_START = /^\w+/;
const WORD_START = /(?<=[a-z0-9])(?=[A-Z])/;

const sequelizeOverlayType: Type<SequelizeOverlay> = type({
	"+": "ignore",
	generate: {
		"+": "ignore",
		"sequelize?": type("boolean").describe("whether a Sequelize model is generated for the resource")
	}
});

export const SEQUELIZE_SCHEMA: ResourceSchemaHandle<SequelizeOverlay> = defineResourceSchema(
	"sequelize",
	sequelizeOverlayType
);

/**
 * Generates a sequelize-typescript model for each resource that asks for it with
 * `generate.sequelize`, from the table the relational plugin describes, and the list of those
 * models. It needs `relationalPlugin` in the same configuration.
 */
export function sequelizePlugin(options: SequelizePluginOptions = {}): Plugin {
	const layout: ModelLayout = {
		directory: options.directory ?? "models",
		importExtension: options.importExtension ?? ""
	};

	return {
		generationIdentity: { ...layout, version: 1 },
		name: "sequelize",
		register(registry): void {
			registerPersistence(registry, FLAG);
			registry.schema(SEQUELIZE_SCHEMA);
			registry.template(MODEL_TEMPLATE, templateFile(import.meta.url, "./model.hbs"));
			registry.template(MODELS_TEMPLATE, templateFile(import.meta.url, "./models.hbs"));
			registry.unit(resourceUnit("sequelize.model", (context) => emitModel(layout, context)));
			registry.unit(generationUnit("sequelize.models", (context) => emitModels(layout, context)));
			registry.ownedRoot(({ srcRoot }) => [path.posix.join(srcRoot, layout.directory)]);
		}
	};
}

function compareNames(left: string, right: string): number {
	return left.localeCompare(right, "en");
}

function decoratorImportsOf(members: readonly ModelMember[]): string {
	const names = new Set(["Model", "Table"]);

	for (const decorator of members.flatMap((member) => member.decorators)) {
		names.add(NAME_START.exec(decorator)?.[0] ?? "");

		if (decorator.includes("DataType.")) {
			names.add("DataType");
		}
	}

	return [...names].sort(compareNames).join(", ");
}

function emitModel(layout: ModelLayout, context: ResourceEmitContext): GeneratedFile[] {
	const { derivations, resource, srcRoot, templates } = context;

	if (resource.generate[FLAG] !== true) {
		return [];
	}

	const table = derivations.require(RELATIONAL_TABLE);
	const members = modelMembersOf(table, persistedTablesOf(context, FLAG));
	const source = members.flatMap((member) => [...member.decorators, member.declaration]).join("\n");

	const contents = templates.render(MODEL_TEMPLATE, {
		decoratorImports: decoratorImportsOf(members),
		entity: table.entity,
		marker: GENERATED_CODE_MARKER,
		members,
		modelImports: modelImportsOf(table.entity, members, layout),
		tableName: JSON.stringify(table.name),
		timestamps: String(table.timestamps !== undefined),
		typeImports: ["CreationOptional", "InferAttributes", "InferCreationAttributes", "NonAttribute"]
			.filter((name) => name.startsWith("Infer") || source.includes(`${name}<`))
			.join(", ")
	});

	return [{ contents, relativePath: path.posix.join(srcRoot, layout.directory, `${fileNameOf(table.entity)}.ts`) }];
}

function emitModels(layout: ModelLayout, context: GenerationEmitContext): GeneratedFile[] {
	const entities = persistedTablesOf(context, FLAG).map((table) => table.entity);

	if (entities.length === 0) {
		return [];
	}

	const contents = context.templates.render(MODELS_TEMPLATE, {
		marker: GENERATED_CODE_MARKER,
		modelList: entities.join(", "),
		models: entities.map((entity) => modelImport(entity, layout))
	});

	return [{ contents, relativePath: path.posix.join(context.srcRoot, layout.directory, "index.ts") }];
}

function fileNameOf(entity: string): string {
	const words = entity.split(WORD_START).map((word) => word.toLowerCase());

	return `${words.join("-")}.model`;
}

function modelImport(entity: string, layout: ModelLayout): ModelImport {
	return { entity, specifier: `./${fileNameOf(entity)}${layout.importExtension}` };
}

/** The other models the members of a model name, in entity order. */
function modelImportsOf(entity: string, members: readonly ModelMember[], layout: ModelLayout): ModelImport[] {
	const named = new Set(members.flatMap((member) => member.model ?? []));

	named.delete(entity);

	return [...named].sort(compareNames).map((other) => modelImport(other, layout));
}
