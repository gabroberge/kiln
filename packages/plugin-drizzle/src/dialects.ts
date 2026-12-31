import type { FieldType } from "@gabroberge/kiln-core";
import type { IdentifierKind } from "@gabroberge/kiln-plugin-relational";

/** A call to a column builder, such as `varchar("sku", { length: 32 })`, and the function it calls. */
export interface BuilderCall {
	builder: string;
	expression: string;
}

/** What decides the type of a column: a field, or a reference to a UUID identifier. */
export interface ColumnShape {
	enumValues?: readonly string[];
	maxLength?: number;
	/** Name of the column in the table. */
	name: string;
	type: FieldType | "uuid";
}

export interface Dialect {
	/** The type a column that refers to its own table is annotated with. */
	anyColumn: string;
	column: (shape: ColumnShape) => BuilderCall;
	/** The identifier column, with everything that makes it a generated primary key. */
	identifier: Record<IdentifierKind, BuilderCall>;
	/** The module the builders are imported from. */
	module: string;
	/** Whether an enum is a type of the database, declared apart from the table. */
	namedEnums: boolean;
	tableBuilder: string;
}

export type DrizzleDialect = "mysql" | "postgresql" | "sqlite";

const GENERATED_UUID = ".primaryKey().$defaultFn(() => crypto.randomUUID())";

const mysql: Dialect = {
	anyColumn: "AnyMySqlColumn",
	column(shape) {
		switch (shape.type) {
			case "boolean":
				return call("boolean", shape.name);
			case "datetime":
				return call("datetime", shape.name);
			case "enum":
				return call("mysqlEnum", shape.name, valueList(shape));
			case "integer":
				return call("int", shape.name);
			case "number":
				return call("double", shape.name);
			case "string":
				return call("varchar", shape.name, `{ length: ${String(shape.maxLength ?? 255)} }`);
			case "uuid":
				return call("varchar", shape.name, "{ length: 36 }");
		}
	},
	identifier: {
		integer: chain(call("int", "id"), ".primaryKey().autoincrement()"),
		uuid: chain(call("varchar", "id", "{ length: 36 }"), GENERATED_UUID)
	},
	module: "drizzle-orm/mysql-core",
	namedEnums: false,
	tableBuilder: "mysqlTable"
};

const postgresql: Dialect = {
	anyColumn: "AnyPgColumn",
	column(shape) {
		switch (shape.type) {
			case "boolean":
				return call("boolean", shape.name);
			case "datetime":
				return call("timestamp", shape.name, "{ withTimezone: true }");
			case "enum":
				return call("text", shape.name);
			case "integer":
				return call("integer", shape.name);
			case "number":
				return call("doublePrecision", shape.name);
			case "string":
				return textColumn("varchar", shape);
			case "uuid":
				return call("uuid", shape.name);
		}
	},
	identifier: {
		integer: chain(call("integer", "id"), ".primaryKey().generatedAlwaysAsIdentity()"),
		uuid: chain(call("uuid", "id"), ".primaryKey().defaultRandom()")
	},
	module: "drizzle-orm/pg-core",
	namedEnums: true,
	tableBuilder: "pgTable"
};

const sqlite: Dialect = {
	anyColumn: "AnySQLiteColumn",
	column(shape) {
		switch (shape.type) {
			case "boolean":
				return call("integer", shape.name, '{ mode: "boolean" }');
			case "datetime":
				return call("integer", shape.name, '{ mode: "timestamp_ms" }');
			case "enum":
				return call("text", shape.name, `{ enum: ${valueList(shape)} }`);
			case "integer":
				return call("integer", shape.name);
			case "number":
				return call("real", shape.name);
			case "string":
				return textColumn("text", shape);
			case "uuid":
				return call("text", shape.name);
		}
	},
	identifier: {
		integer: chain(call("integer", "id"), ".primaryKey({ autoIncrement: true })"),
		uuid: chain(call("text", "id"), GENERATED_UUID)
	},
	module: "drizzle-orm/sqlite-core",
	namedEnums: false,
	tableBuilder: "sqliteTable"
};

export const DIALECTS: Record<DrizzleDialect, Dialect> = { mysql, postgresql, sqlite };

export function call(builder: string, name: string, options?: string): BuilderCall {
	if (options === undefined) {
		return { builder, expression: `${builder}(${JSON.stringify(name)})` };
	}

	return { builder, expression: `${builder}(${JSON.stringify(name)}, ${options})` };
}

/** Appends modifiers, such as `.notNull()`, to a call. */
export function chain(base: BuilderCall, modifiers: string): BuilderCall {
	return { builder: base.builder, expression: `${base.expression}${modifiers}` };
}

/** A text column: `text`, or `lengthBuilder` with the maximum length when the field has one. */
function textColumn(lengthBuilder: string, shape: ColumnShape): BuilderCall {
	if (shape.maxLength === undefined) {
		return call("text", shape.name);
	}

	return call(lengthBuilder, shape.name, `{ length: ${String(shape.maxLength)} }`);
}

function valueList(shape: ColumnShape): string {
	return `[${(shape.enumValues ?? []).map((value) => JSON.stringify(value)).join(", ")}]`;
}
