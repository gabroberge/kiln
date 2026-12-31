import type {
	Constraints,
	FieldSpec,
	GeneratedFile,
	Interpretation,
	Plugin,
	Resource,
	ResourceEmitContext,
	ResourceSchemaHandle,
	ResourceValidationContext
} from "@gabroberge/kiln-core";
import {
	defineInterpretation,
	defineResourceSchema,
	GENERATED_CODE_MARKER,
	resourceUnit,
	templateFile
} from "@gabroberge/kiln-core";
import { MAX, MAX_LENGTH, MIN, MIN_LENGTH, NOT_BLANK } from "@gabroberge/kiln-core/constraints";
import type { Type } from "arktype";
import { type } from "arktype";
import path from "node:path";

/** What the interpreter of a constraint knows about the field when a schema is generated. */
export interface ArktypeExpressionInput {
	/** The ArkType expression of the field's type, such as `string` or `number.integer`. */
	base: string;
}

export interface ArktypePluginOptions {
	/** Directory of the generated schemas, relative to the source root. Defaults to `schemas`. */
	directory?: string;
}

interface ArktypeFlags {
	arktype?: boolean;
}

interface ArktypeOverlay {
	arktype?: ArktypeSettings;
	generate: ArktypeFlags;
}

interface ArktypeSettings {
	update?: UpdateSettings;
}

interface SchemaProperty {
	/** The ArkType definition of the value, as a string literal. */
	definition: string;
	/** The key of the property in the ArkType definition. */
	key: string;
	/** The property as an interface member, without its type. */
	member: string;
	valueType: string;
}

interface UpdateSettings {
	required?: string[];
}

const SCHEMA_TEMPLATE = "arktype.schema";

const BASE_TYPES = {
	boolean: "boolean",
	datetime: "string.date.iso",
	integer: "number.integer",
	number: "number",
	string: "string"
} as const;

const VALUE_TYPES = {
	boolean: "boolean",
	datetime: "string",
	integer: "number",
	number: "number",
	string: "string"
} as const;

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const WORD_START = /(?<=[a-z0-9])(?=[A-Z])/;

const arktypeOverlayType: Type<ArktypeOverlay> = type({
	"+": "ignore",
	"arktype?": {
		"+": "reject",
		"update?": {
			"+": "reject",
			"required?": type("string[]").describe("the fields an update must always provide")
		}
	},
	generate: {
		"+": "ignore",
		"arktype?": type("boolean").describe("whether the create and update schemas are generated for the resource")
	}
});

export const ARKTYPE_SCHEMA: ResourceSchemaHandle<ArktypeOverlay> = defineResourceSchema("arktype", arktypeOverlayType);

/**
 * The ArkType expression of a field constraint, such as `number >= 1`. The expressions of a field
 * are intersected, so one that narrows the type of the field includes `base`.
 */
export const ARKTYPE_EXPRESSION: Interpretation<ArktypeExpressionInput, string> =
	defineInterpretation("arktype.expression");

/**
 * Generates, for each resource that asks for it with `generate.arktype`, the schema of what creates
 * it and the schema of what updates it. An update is a partial creation, except for the fields listed
 * in `arktype.update.required`. It gives the standard constraints their expression, and defines none.
 */
export function arktypePlugin(options: ArktypePluginOptions = {}): Plugin {
	const directory = options.directory ?? "schemas";

	return {
		generationIdentity: { directory, version: 1 },
		name: "arktype",
		register(registry): void {
			registry.schema(ARKTYPE_SCHEMA);
			registry.validate(reportInvalidSettings);

			registry.interpretConstraint(ARKTYPE_EXPRESSION, MAX, (maximum, { base }) => `${base} <= ${maximum}`);
			registry.interpretConstraint(ARKTYPE_EXPRESSION, MAX_LENGTH, (length, { base }) => `${base} <= ${length}`);
			registry.interpretConstraint(ARKTYPE_EXPRESSION, MIN, (minimum, { base }) => `${base} >= ${minimum}`);
			registry.interpretConstraint(ARKTYPE_EXPRESSION, MIN_LENGTH, (length, { base }) => `${base} >= ${length}`);
			registry.interpretConstraint(ARKTYPE_EXPRESSION, NOT_BLANK, () => String.raw`/\S/`);
			registry.requireInterpretation(
				ARKTYPE_EXPRESSION,
				(_resource, validated) => validated.require(ARKTYPE_SCHEMA).generate.arktype === true
			);

			registry.template(SCHEMA_TEMPLATE, templateFile(import.meta.url, "./schema.hbs"));
			registry.unit(resourceUnit("arktype.schema", (context) => emitSchema(directory, context)));
			registry.ownedRoot(({ srcRoot }) => [path.posix.join(srcRoot, directory)]);
		}
	};
}

function baseTypeOf(resource: Resource, field: FieldSpec): string {
	if (field.type !== "enum") {
		return BASE_TYPES[field.type];
	}

	const values = resource.enums?.[field.enum ?? ""]?.values ?? [];

	if (values.length === 0) {
		return "never";
	}

	return values.map((value) => `'${value.replaceAll("\\", "\\\\").replaceAll("'", String.raw`\'`)}'`).join(" | ");
}

function definitionOf(resource: Resource, field: FieldSpec, constraints: Constraints): string {
	const base = baseTypeOf(resource, field);

	const expressions = (field.validate ?? []).map((validator) =>
		constraints.interpret(ARKTYPE_EXPRESSION, validator, { base })
	);

	let definition = base;

	if (expressions.length > 0) {
		definition = expressions.join(" & ");
	}

	if (field.nullable === true) {
		return `${definition} | null`;
	}

	return definition;
}

function emitSchema(directory: string, context: ResourceEmitContext): GeneratedFile[] {
	const { constraints, resource, srcRoot, templates, validatedResource } = context;
	const overlay = validatedResource.require(ARKTYPE_SCHEMA);

	if (overlay.generate.arktype !== true) {
		return [];
	}

	const { entity } = resource;

	const fields = Object.entries(resource.fields);
	const alwaysUpdated = overlay.arktype?.update?.required ?? [];

	function propertyOf(name: string, field: FieldSpec, required: boolean): SchemaProperty {
		return {
			definition: JSON.stringify(definitionOf(resource, field, constraints)),
			key: propertyKey(name, required),
			member: memberOf(name, required),
			valueType: valueTypeOf(resource, field)
		};
	}

	const properties = fields.map(([name, field]) => propertyOf(name, field, field.required === true));

	const requiredOnUpdate = fields
		.filter(([name]) => alwaysUpdated.includes(name))
		.map(([name, field]) => propertyOf(name, field, true));

	const contents = templates.render(SCHEMA_TEMPLATE, {
		createSchema: `create${entity}Schema`,
		createType: `Create${entity}`,
		marker: GENERATED_CODE_MARKER,
		properties,
		requiredOnUpdate,
		updateSchema: `update${entity}Schema`,
		updateType: `Update${entity}`
	});

	return [{ contents, relativePath: path.posix.join(srcRoot, directory, `${kebabCase(entity)}.schema.ts`) }];
}

function kebabCase(entity: string): string {
	return entity
		.split(WORD_START)
		.map((word) => word.toLowerCase())
		.join("-");
}

function memberOf(name: string, required: boolean): string {
	let member = name;

	if (!IDENTIFIER.test(name)) {
		member = JSON.stringify(name);
	}

	if (required) {
		return member;
	}

	return `${member}?`;
}

/** An ArkType object key: the name, followed by `?` when the property may be left out. */
function propertyKey(name: string, required: boolean): string {
	if (required && IDENTIFIER.test(name)) {
		return name;
	}

	if (required) {
		return JSON.stringify(name);
	}

	return JSON.stringify(`${name}?`);
}

function reportInvalidSettings({ report, resource, validated }: ResourceValidationContext): void {
	const overlay = validated.require(ARKTYPE_SCHEMA);

	for (const [name, field] of Object.entries(resource.fields)) {
		if (overlay.generate.arktype === true && field.type === "enum" && field.enum === undefined) {
			report("an enum field names an entry of the resource's enums", name);
		}
	}

	for (const name of overlay.arktype?.update?.required ?? []) {
		if (resource.fields[name] === undefined) {
			report(`arktype.update.required names "${name}", which is not a field`);
		}
	}
}

function valueTypeOf(resource: Resource, field: FieldSpec): string {
	let valueType: string;

	if (field.type === "enum") {
		const values = resource.enums?.[field.enum ?? ""]?.values ?? [];

		valueType = values.map((value) => JSON.stringify(value)).join(" | ") || "never";
	} else {
		valueType = VALUE_TYPES[field.type];
	}

	if (field.nullable === true) {
		return `${valueType} | null`;
	}

	return valueType;
}
