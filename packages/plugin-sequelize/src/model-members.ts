import type { RelationalColumn, RelationalTable } from "@gabroberge/kiln-plugin-relational";
import { inverseReferencesOf } from "@gabroberge/kiln-plugin-relational";

/** A property of a model class: its decorators, without `@`, and its declaration, without `declare`. */
export interface ModelMember {
	declaration: string;
	decorators: string[];
	/** Entity of the model the member names, when it names one. */
	model?: string;
}

const DATA_TYPES = {
	boolean: "DataType.BOOLEAN",
	datetime: "DataType.DATE",
	integer: "DataType.INTEGER",
	number: "DataType.DOUBLE",
	string: "DataType.STRING"
} as const;

const VALUE_TYPES = {
	boolean: "boolean",
	datetime: "Date",
	integer: "number",
	number: "number",
	string: "string"
} as const;

/**
 * The members of the model of `table`, in the order they are written. `tables` are the tables a
 * model is generated for: an association to any other table is left out.
 */
export function modelMembersOf(table: RelationalTable, tables: readonly RelationalTable[]): ModelMember[] {
	const members: ModelMember[] = [];

	if (table.identifier === "integer") {
		members.push({
			declaration: "id: CreationOptional<number>",
			decorators: ["PrimaryKey", "AutoIncrement", "Column({ type: DataType.INTEGER })"]
		});
	}

	if (table.identifier === "uuid") {
		members.push({
			declaration: "id: CreationOptional<string>",
			decorators: ["PrimaryKey", "Default(DataType.UUIDV4)", "Column({ type: DataType.UUID })"]
		});
	}

	for (const column of table.columns) {
		members.push(columnMember(column, tables));
	}

	if (table.timestamps !== undefined) {
		members.push(timestampMember("CreatedAt", "createdAt", table.timestamps.createdAt));
		members.push(timestampMember("UpdatedAt", "updatedAt", table.timestamps.updatedAt));
	}

	for (const { field, reference } of table.columns) {
		if (reference !== undefined) {
			members.push({
				declaration: `${reference.property}?: NonAttribute<${reference.entity}>`,
				decorators: [`BelongsTo(() => ${reference.entity}, ${JSON.stringify(field)})`],
				model: reference.entity
			});
		}
	}

	for (const inverse of inverseReferencesOf(tables, table.entity)) {
		members.push({
			declaration: `${inverse.property}?: NonAttribute<${inverse.table.entity}[]>`,
			decorators: [`HasMany(() => ${inverse.table.entity}, ${JSON.stringify(inverse.column.field)})`],
			model: inverse.table.entity
		});
	}

	return members;
}

function columnDecorator(field: string, name: string, dataType: string): string {
	if (field === name) {
		return `Column({ type: ${dataType} })`;
	}

	return `Column({ field: ${JSON.stringify(name)}, type: ${dataType} })`;
}

function columnMember(column: RelationalColumn, tables: readonly RelationalTable[]): ModelMember {
	const decorators: string[] = [];

	if (column.reference !== undefined) {
		decorators.push(`ForeignKey(() => ${column.reference.entity})`);
	}

	decorators.push(`AllowNull(${String(column.nullable)})`);

	if (column.unique) {
		decorators.push("Unique");
	}

	if (column.default !== undefined) {
		decorators.push(`Default(${JSON.stringify(column.default)})`);
	}

	decorators.push(columnDecorator(column.field, column.name, dataTypeOf(column, tables)));

	let valueType = valueTypeOf(column);

	if (column.nullable) {
		valueType = `${valueType} | null`;
	}

	if (column.nullable || column.default !== undefined) {
		valueType = `CreationOptional<${valueType}>`;
	}

	return { declaration: `${column.field}: ${valueType}`, decorators };
}

function dataTypeOf(column: RelationalColumn, tables: readonly RelationalTable[]): string {
	const target = tables.find((table) => table.entity === column.reference?.entity);

	if (target?.identifier === "uuid") {
		return "DataType.UUID";
	}

	if (column.type === "enum") {
		return `DataType.ENUM(${(column.enumValues ?? []).map((value) => JSON.stringify(value)).join(", ")})`;
	}

	if (column.type === "string" && column.maxLength !== undefined) {
		return `DataType.STRING(${String(column.maxLength)})`;
	}

	return DATA_TYPES[column.type];
}

function timestampMember(decorator: string, property: string, column: string): ModelMember {
	return {
		declaration: `${property}: CreationOptional<Date>`,
		decorators: [decorator, columnDecorator(property, column, "DataType.DATE")]
	};
}

function valueTypeOf(column: RelationalColumn): string {
	if (column.type !== "enum") {
		return VALUE_TYPES[column.type];
	}

	return (column.enumValues ?? []).map((value) => JSON.stringify(value)).join(" | ") || "never";
}
