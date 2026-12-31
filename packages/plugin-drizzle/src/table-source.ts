import type { RelationalColumn, RelationalTable } from "@gabroberge/kiln-plugin-relational";
import { inverseReferencesOf } from "@gabroberge/kiln-plugin-relational";

import type { BuilderCall, ColumnShape, Dialect } from "./dialects.ts";
import { call, chain } from "./dialects.ts";

/** A database enum declared next to the table that uses it. */
export interface EnumSource {
	databaseName: string;
	name: string;
	values: string;
}

export interface RelationSource {
	/** The column the relation starts from, as `table.property`. */
	from: string;
	kind: "many" | "one";
	property: string;
	/** Name of the table the relation leads to. */
	target: string;
	/** The column the relation arrives at, as `table.property`. */
	to: string;
}

export interface TableColumnSource {
	builder: string;
	property: string;
}

/** What the file of a table is written from. */
export interface TableSource {
	/** The builders the file calls, sorted and without duplicates. */
	builders: string[];
	columns: TableColumnSource[];
	enums: EnumSource[];
	/** Entities of the other tables the file refers to, sorted. */
	referenced: string[];
	/** Whether a column refers to the table it belongs to. */
	selfReferencing: boolean;
}

const NOW = "() => new Date()";

/** The relations of `table` with the other `tables`, those it holds a reference to first. */
export function relationsOf(table: RelationalTable, tables: readonly RelationalTable[]): RelationSource[] {
	const name = tableConstant(table.entity);
	const relations: RelationSource[] = [];

	for (const { field, reference } of table.columns) {
		if (reference !== undefined) {
			const target = tableConstant(reference.entity);

			relations.push({
				from: `${name}.${field}`,
				kind: "one",
				property: reference.property,
				target,
				to: `${target}.id`
			});
		}
	}

	for (const inverse of inverseReferencesOf(tables, table.entity)) {
		const target = tableConstant(inverse.table.entity);

		relations.push({
			from: `${name}.id`,
			kind: "many",
			property: inverse.property,
			target,
			to: `${target}.${inverse.column.field}`
		});
	}

	return relations;
}

/** The name a table is exported under: its entity, starting with a lower-case letter. */
export function tableConstant(entity: string): string {
	return `${entity.charAt(0).toLowerCase()}${entity.slice(1)}`;
}

export function tableSourceOf(
	table: RelationalTable,
	tables: readonly RelationalTable[],
	dialect: Dialect
): TableSource {
	const name = tableConstant(table.entity);
	const calls: BuilderCall[] = [];
	const columns: TableColumnSource[] = [];
	const enums: EnumSource[] = [];
	const referenced = new Set<string>();

	function add(property: string, column: BuilderCall): void {
		calls.push(column);
		columns.push({ builder: column.expression, property });
	}

	if (table.identifier !== undefined) {
		add("id", dialect.identifier[table.identifier]);
	}

	for (const column of table.columns) {
		let base = dialect.column(shapeOf(column, tables));

		if (dialect.namedEnums && column.type === "enum") {
			const enumName = `${name}${column.field.charAt(0).toUpperCase()}${column.field.slice(1)}`;

			enums.push({
				databaseName: JSON.stringify(`${table.name}_${column.name}`),
				name: enumName,
				values: valuesOf(column)
			});
			base = call(enumName, column.name);
		}

		if (column.reference !== undefined) {
			referenced.add(column.reference.entity);
		}

		add(column.field, chain(base, modifiersOf(column, table.entity, dialect)));
	}

	if (table.timestamps !== undefined) {
		const created = dialect.column({ name: table.timestamps.createdAt, type: "datetime" });
		const updated = dialect.column({ name: table.timestamps.updatedAt, type: "datetime" });

		add("createdAt", chain(created, `.notNull().$defaultFn(${NOW})`));
		add("updatedAt", chain(updated, `.notNull().$defaultFn(${NOW}).$onUpdate(${NOW})`));
	}

	const selfReferencing = referenced.delete(table.entity);
	const enumNames = new Set(enums.map((declared) => declared.name));
	const builders = new Set([dialect.tableBuilder, ...calls.map((column) => column.builder)]);

	if (enums.length > 0) {
		builders.add("pgEnum");
	}

	return {
		builders: [...builders].filter((builder) => !enumNames.has(builder)).toSorted(),
		columns,
		enums,
		referenced: [...referenced].toSorted(),
		selfReferencing
	};
}

function defaultOf(column: RelationalColumn): string {
	if (column.type === "datetime") {
		return `new Date(${JSON.stringify(column.default)})`;
	}

	return JSON.stringify(column.default);
}

function modifiersOf(column: RelationalColumn, entity: string, dialect: Dialect): string {
	let modifiers = "";

	if (!column.nullable) {
		modifiers += ".notNull()";
	}

	if (column.unique) {
		modifiers += ".unique()";
	}

	if (column.default !== undefined) {
		modifiers += `.default(${defaultOf(column)})`;
	}

	if (column.reference === undefined) {
		return modifiers;
	}

	const target = `${tableConstant(column.reference.entity)}.id`;

	if (column.reference.entity === entity) {
		return `${modifiers}.references((): ${dialect.anyColumn} => ${target})`;
	}

	return `${modifiers}.references(() => ${target})`;
}

function shapeOf(column: RelationalColumn, tables: readonly RelationalTable[]): ColumnShape {
	const target = tables.find((table) => table.entity === column.reference?.entity);

	if (target?.identifier === "uuid") {
		return { name: column.name, type: "uuid" };
	}

	const shape: ColumnShape = { name: column.name, type: column.type };

	if (column.enumValues !== undefined) {
		shape.enumValues = column.enumValues;
	}

	if (column.maxLength !== undefined) {
		shape.maxLength = column.maxLength;
	}

	return shape;
}

function valuesOf(column: RelationalColumn): string {
	return (column.enumValues ?? []).map((value) => JSON.stringify(value)).join(", ");
}
