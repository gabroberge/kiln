import type {
	Concern,
	DeriveContext,
	FieldSpec,
	Plugin,
	Resource,
	ResourceSchemaHandle,
	ResourceSetValidationContext,
	ResourceValidationContext,
	ValidatedResource
} from "@gabroberge/kiln-core";
import { constraintArgumentOf, defineConcern, defineResourceSchema } from "@gabroberge/kiln-core";
import { MAX_LENGTH } from "@gabroberge/kiln-core/constraints";
import type { Type } from "arktype";
import { type } from "arktype";

import type { IdentifierKind, RelationalColumn, RelationalReference, RelationalTable } from "./relational-table.ts";
import { RELATIONAL_TABLE } from "./relational-table.ts";

/** How resources map to tables. A plugin changes it with `registry.replaceConcern`. */
export interface RelationalConventions {
	columnName: (field: string) => string;
	identifier: IdentifierKind;
	tableName: (entity: string) => string;
}

export interface RelationalPluginOptions {
	/** How the identifier of every table is stored. Defaults to `integer`. */
	identifier?: IdentifierKind;
}

interface ReferenceSpec {
	as?: string;
	inverse?: string;
	resource: string;
}

interface RelationalFieldOverlay {
	references?: ReferenceSpec;
	unique?: boolean;
}

interface RelationalOverlay {
	fields: Record<string, RelationalFieldOverlay>;
	table?: string;
	timestamps?: boolean;
}

const REFERENCE_FIELD_TYPES = { integer: "integer", uuid: "string" } as const;
const TIMESTAMP_FIELDS = ["createdAt", "updatedAt"];
const WORD_START = /(?<=[a-z0-9])(?=[A-Z])/;

const relationalOverlayType: Type<RelationalOverlay> = type({
	"+": "ignore",
	fields: {
		"[string]": {
			"+": "ignore",
			"references?": {
				"+": "reject",
				"as?": type("string > 0").describe("the name under which the referenced row is reachable"),
				"inverse?": type("string > 0").describe("the name of the collection the referenced resource gets"),
				resource: type("string > 0").describe("the entity of the resource the field points to")
			},
			"unique?": type("boolean").describe("whether two rows may not share a value")
		}
	},
	"table?": type("string > 0").describe("the name of the table; derived from the entity by default"),
	"timestamps?": type("boolean").describe("whether the table records when a row was created and last updated")
});

export const RELATIONAL_SCHEMA: ResourceSchemaHandle<RelationalOverlay> = defineResourceSchema(
	"relational",
	relationalOverlayType
);

export const RELATIONAL_CONVENTIONS: Concern<RelationalConventions> =
	defineConcern<RelationalConventions>("relational.conventions");

/**
 * Describes each resource as a table: its name, its columns, and the references between tables.
 * It generates nothing. The persistence plugins read the description from `RELATIONAL_TABLE`.
 */
export function relationalPlugin(options: RelationalPluginOptions = {}): Plugin {
	const identifier = options.identifier ?? "integer";

	return {
		generationIdentity: { identifier, version: 1 },
		name: "relational",
		register(registry): void {
			registry.concern(RELATIONAL_CONVENTIONS, { columnName: snakeCase, identifier, tableName: snakeCase });
			registry.schema(RELATIONAL_SCHEMA);
			registry.validate(reportInvalidTable);
			registry.validateSet(reportInvalidReferences);
			registry.derivation(RELATIONAL_TABLE, { compute: tableOf });
		}
	};
}

function columnOf(
	name: string,
	field: FieldSpec,
	resource: Resource,
	validated: ValidatedResource,
	conventions: RelationalConventions
): RelationalColumn {
	const overlay = validated.require(RELATIONAL_SCHEMA).fields[name];

	const column: RelationalColumn = {
		field: name,
		name: conventions.columnName(name),
		nullable: field.nullable === true || (field.required !== true && field.default === undefined),
		type: field.type,
		unique: overlay?.unique === true
	};

	if (field.default !== undefined) {
		column.default = field.default;
	}

	const maxLength = constraintArgumentOf(field, MAX_LENGTH);

	if (maxLength !== undefined) {
		column.maxLength = maxLength;
	}

	if (field.type === "enum") {
		column.enumValues = resource.enums?.[field.enum ?? ""]?.values ?? [];
	}

	if (overlay?.references !== undefined) {
		column.reference = referenceOf(name, overlay.references);
	}

	return column;
}

/** The property a reference is reachable under: `as`, or the field name without its `Id` suffix. */
function propertyOf(field: string, spec: ReferenceSpec): string | undefined {
	if (spec.as !== undefined) {
		return spec.as;
	}

	if (field.length > 2 && field.endsWith("Id")) {
		return field.slice(0, -2);
	}

	return undefined;
}

function referenceOf(field: string, spec: ReferenceSpec): RelationalReference {
	const reference: RelationalReference = { entity: spec.resource, property: propertyOf(field, spec) ?? field };

	if (spec.inverse !== undefined) {
		reference.inverse = spec.inverse;
	}

	return reference;
}

function reportInvalidReferences({ concerns, report, resources, validated }: ResourceSetValidationContext): void {
	const expectedType = REFERENCE_FIELD_TYPES[concerns.require(RELATIONAL_CONVENTIONS).identifier];
	const taken = new Map<string, Set<string>>();

	function claim(entity: string, property: string): boolean {
		const names = taken.get(entity) ?? new Set(Object.keys(resources.get(entity)?.fields ?? {}));
		const free = !names.has(property);

		names.add(property);
		taken.set(entity, names);

		return free;
	}

	for (const resource of resources.all()) {
		const overlay = validated.require(resource.entity).require(RELATIONAL_SCHEMA);

		for (const [name, field] of Object.entries(resource.fields)) {
			const spec = overlay.fields[name]?.references;

			if (spec === undefined) {
				continue;
			}

			const target = resources.get(spec.resource);

			if (target === undefined) {
				report(resource, `references "${spec.resource}", which is not a resource`, name);
			} else if (!target.identity.id) {
				report(resource, `references "${spec.resource}", which has no identifier`, name);
			} else if (field.type !== expectedType) {
				report(resource, `references an identifier and must be of type ${expectedType}`, name);
			}

			const property = propertyOf(name, spec);

			if (property !== undefined && !claim(resource.entity, property)) {
				report(resource, `is reachable as "${property}", a name already used on "${resource.entity}"`, name);
			}

			if (spec.inverse !== undefined && target !== undefined && !claim(target.entity, spec.inverse)) {
				report(resource, `names the inverse "${spec.inverse}", already used on "${target.entity}"`, name);
			}
		}
	}
}

function reportInvalidTable({ report, resource, validated }: ResourceValidationContext): void {
	const overlay = validated.require(RELATIONAL_SCHEMA);

	for (const name of Object.keys(resource.fields)) {
		if (name === "id" && resource.identity.id) {
			report('"id" is the name of the identifier', name);
		}

		if (overlay.timestamps === true && TIMESTAMP_FIELDS.includes(name)) {
			report(`"${name}" is recorded by timestamps`, name);
		}

		const spec = overlay.fields[name]?.references;

		if (spec !== undefined && propertyOf(name, spec) === undefined) {
			report('references needs "as": the field name does not end with "Id"', name);
		}
	}
}

function snakeCase(name: string): string {
	return name
		.split(WORD_START)
		.map((word) => word.toLowerCase())
		.join("_");
}

function tableOf({ concerns, resource, validated }: DeriveContext): RelationalTable {
	const conventions = concerns.require(RELATIONAL_CONVENTIONS);
	const overlay = validated.require(RELATIONAL_SCHEMA);

	const table: RelationalTable = {
		columns: Object.entries(resource.fields).map(([name, field]) =>
			columnOf(name, field, resource, validated, conventions)
		),
		entity: resource.entity,
		name: overlay.table ?? conventions.tableName(resource.entity)
	};

	if (overlay.timestamps === true) {
		table.timestamps = {
			createdAt: conventions.columnName("createdAt"),
			updatedAt: conventions.columnName("updatedAt")
		};
	}

	if (resource.identity.id) {
		table.identifier = conventions.identifier;
	}

	return table;
}
