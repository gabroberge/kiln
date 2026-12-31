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

import type { DrizzleDialect } from "./dialects.ts";
import { DIALECTS } from "./dialects.ts";
import { relationsOf, tableConstant, tableSourceOf } from "./table-source.ts";

export interface DrizzlePluginOptions {
	/** The database the tables are written for. */
	dialect: DrizzleDialect;
	/** Directory of the generated files, relative to the source root. Defaults to `db`. */
	directory?: string;
	/** Extension written at the end of the imports between generated files, such as `.js`. Defaults to none. */
	importExtension?: string;
}

interface DrizzleFlags {
	drizzle?: boolean;
}

interface DrizzleOverlay {
	generate: DrizzleFlags;
}

type TableLayout = Required<DrizzlePluginOptions>;

const FLAG = "drizzle";
const RELATIONS_TEMPLATE = "drizzle.relations";
const SCHEMA_TEMPLATE = "drizzle.schema";
const TABLE_TEMPLATE = "drizzle.table";
const WORD_START = /(?<=[a-z0-9])(?=[A-Z])/;

const drizzleOverlayType: Type<DrizzleOverlay> = type({
	"+": "ignore",
	generate: {
		"+": "ignore",
		"drizzle?": type("boolean").describe("whether a Drizzle table is generated for the resource")
	}
});

export const DRIZZLE_SCHEMA: ResourceSchemaHandle<DrizzleOverlay> = defineResourceSchema("drizzle", drizzleOverlayType);

/**
 * Generates a Drizzle table for each resource that asks for it with `generate.drizzle`, from the
 * table the relational plugin describes, then the schema that gathers the tables and their
 * relations. It needs `relationalPlugin` in the same configuration.
 */
export function drizzlePlugin(options: DrizzlePluginOptions): Plugin {
	const layout: TableLayout = {
		dialect: options.dialect,
		directory: options.directory ?? "db",
		importExtension: options.importExtension ?? ""
	};

	return {
		generationIdentity: { ...layout, version: 1 },
		name: "drizzle",
		register(registry): void {
			registerPersistence(registry, FLAG);
			registry.schema(DRIZZLE_SCHEMA);
			registry.template(TABLE_TEMPLATE, templateFile(import.meta.url, "./table.hbs"));
			registry.template(SCHEMA_TEMPLATE, templateFile(import.meta.url, "./schema.hbs"));
			registry.template(RELATIONS_TEMPLATE, templateFile(import.meta.url, "./relations.hbs"));
			registry.unit(resourceUnit("drizzle.table", (context) => emitTable(layout, context)));
			registry.unit(generationUnit("drizzle.schema", (context) => emitSchema(layout, context)));
			registry.ownedRoot(({ srcRoot }) => [path.posix.join(srcRoot, layout.directory)]);
		}
	};
}

function emitSchema(layout: TableLayout, context: GenerationEmitContext): GeneratedFile[] {
	const tables = persistedTablesOf(context, FLAG);

	if (tables.length === 0) {
		return [];
	}

	const directory = path.posix.join(context.srcRoot, layout.directory);

	const schema = context.templates.render(SCHEMA_TEMPLATE, {
		marker: GENERATED_CODE_MARKER,
		modules: tables.map((table) => moduleOf(table.entity, layout))
	});

	const relations = context.templates.render(RELATIONS_TEMPLATE, {
		marker: GENERATED_CODE_MARKER,
		schemaModule: `./schema${layout.importExtension}`,
		tables: tables
			.map((table) => ({ name: tableConstant(table.entity), relations: relationsOf(table, tables) }))
			.filter((table) => table.relations.length > 0)
	});

	return [
		{ contents: schema, relativePath: `${directory}/schema.ts` },
		{ contents: relations, relativePath: `${directory}/relations.ts` }
	];
}

function emitTable(layout: TableLayout, context: ResourceEmitContext): GeneratedFile[] {
	const { derivations, resource, srcRoot, templates } = context;

	if (resource.generate[FLAG] !== true) {
		return [];
	}

	const dialect = DIALECTS[layout.dialect];
	const table = derivations.require(RELATIONAL_TABLE);
	const source = tableSourceOf(table, persistedTablesOf(context, FLAG), dialect);
	let typeImports = "";

	if (source.selfReferencing) {
		typeImports = dialect.anyColumn;
	}

	const contents = templates.render(TABLE_TEMPLATE, {
		builderImports: source.builders.join(", "),
		columns: source.columns,
		enums: source.enums,
		marker: GENERATED_CODE_MARKER,
		module: dialect.module,
		table: tableConstant(table.entity),
		tableBuilder: dialect.tableBuilder,
		tableImports: source.referenced.map((entity) => ({
			name: tableConstant(entity),
			specifier: moduleOf(entity, layout)
		})),
		tableName: JSON.stringify(table.name),
		typeImports
	});

	return [{ contents, relativePath: path.posix.join(srcRoot, layout.directory, `${fileNameOf(table.entity)}.ts`) }];
}

function fileNameOf(entity: string): string {
	const words = entity.split(WORD_START).map((word) => word.toLowerCase());

	return `${words.join("-")}.table`;
}

function moduleOf(entity: string, layout: TableLayout): string {
	return `./${fileNameOf(entity)}${layout.importExtension}`;
}
