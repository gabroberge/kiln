import type { Derivation, DerivedResources, FieldType, ResourceCollection } from "@gabroberge/kiln-core";
import { defineDerivation } from "@gabroberge/kiln-core";

/** How the identifier of every table is stored. */
export type IdentifierKind = "integer" | "uuid";

/** A reference seen from the table it points to: the rows of `table` that refer to it. */
export interface InverseReference {
	/** The column of `table` that holds the reference. */
	column: RelationalColumn;
	/** Name of the collection on the referenced side. */
	property: string;
	table: RelationalTable;
}

export interface RelationalColumn {
	default?: boolean | number | string;
	/** Values of the enum, for a field of type `enum`. */
	enumValues?: readonly string[];
	/** Name of the field in the resource. */
	field: string;
	maxLength?: number;
	/** Name of the column in the table. */
	name: string;
	/**
	 * Whether the column accepts `NULL`: the field is nullable, or a row can be created without a
	 * value for it and it has no default.
	 */
	nullable: boolean;
	reference?: RelationalReference;
	type: FieldType;
	unique: boolean;
}

export interface RelationalReference {
	/** Entity of the resource the column points to. */
	entity: string;
	/** Name of the collection the referenced side gets, when it asked for one. */
	inverse?: string;
	/** Name under which the referenced row is reachable from this one. */
	property: string;
}

/** A resource as a relational table. */
export interface RelationalTable {
	columns: readonly RelationalColumn[];
	entity: string;
	/** `undefined` when the resource has no identifier. The identifier column is named `id`. */
	identifier?: IdentifierKind;
	name: string;
	/** Present when the table records when each row was created and last updated. */
	timestamps?: RelationalTimestamps;
}

/** The columns that record when a row was created and last updated, by column name. */
export interface RelationalTimestamps {
	createdAt: string;
	updatedAt: string;
}

interface TableSource {
	derived: DerivedResources;
	resources: ResourceCollection;
}

export const RELATIONAL_TABLE: Derivation<RelationalTable> = defineDerivation<RelationalTable>("relational.table");

/** The collections `entity` gets from the references that point to it and name an `inverse`. */
export function inverseReferencesOf(tables: readonly RelationalTable[], entity: string): InverseReference[] {
	const inverses: InverseReference[] = [];

	for (const table of tables) {
		for (const column of table.columns) {
			const reference = column.reference;

			if (reference?.entity === entity && reference.inverse !== undefined) {
				inverses.push({ column, property: reference.inverse, table });
			}
		}
	}

	return inverses;
}

/** The table of every resource of the generation, in entity order. */
export function relationalTablesOf({ derived, resources }: TableSource): RelationalTable[] {
	return resources.all().map((resource) => derived.require(resource.entity).require(RELATIONAL_TABLE));
}
