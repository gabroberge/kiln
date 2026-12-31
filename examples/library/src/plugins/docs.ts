import type {
	Constraints,
	FieldSpec,
	GeneratedFile,
	Interpretation,
	Plugin,
	Resource,
	ResourceSchemaHandle,
	ValidatedResources
} from "@gabroberge/kiln-core";
import {
	defineInterpretation,
	defineResourceSchema,
	GENERATED_CODE_MARKER,
	generationUnit,
	resourceUnit
} from "@gabroberge/kiln-core";
import { MAX, MAX_LENGTH, MIN, MIN_LENGTH, NOT_BLANK } from "@gabroberge/kiln-core/constraints";
import type { Type } from "arktype";
import { type } from "arktype";

import type { Layout } from "./layout.ts";
import { LAYOUT } from "./layout.ts";
import type { Reference } from "./references.ts";
import { REFERENCES } from "./references.ts";

interface DocsFlags {
	docs?: boolean;
}

interface DocsOverlay {
	description?: string;
	generate: DocsFlags;
}

const docsOverlayType: Type<DocsOverlay> = type({
	"+": "ignore",
	"description?": type("string > 0").describe("what the resource is, in one sentence"),
	generate: {
		"+": "ignore",
		"docs?": type("boolean").describe("whether a documentation page is generated for the resource")
	}
});

const DOCS_SCHEMA: ResourceSchemaHandle<DocsOverlay> = defineResourceSchema("library.docs", docsOverlayType);

/**
 * The words a documentation page uses for a field constraint. A plugin that defines a constraint of
 * its own gives it its wording here.
 */
export const DOCS_WORDING: Interpretation<undefined, string> = defineInterpretation("library.docs.wording");

/**
 * Generates one Markdown page per resource that asks for it with `generate.docs`, and an index of
 * those pages. It words the standard constraints, and defines none.
 */
export function docsPlugin(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "library-docs",
		register(registry): void {
			registry.requireConcern(LAYOUT);
			registry.schema(DOCS_SCHEMA);
			registry.semanticConstraint({
				description: "A documented resource says what it is.",
				id: "library.docs.description",
				owner: DOCS_SCHEMA.id,
				requires: [{ path: "description" }],
				when: { equals: true, path: "generate.docs" }
			});

			registry.interpretConstraint(DOCS_WORDING, NOT_BLANK, () => "not blank");
			registry.interpretConstraint(DOCS_WORDING, MIN, (minimum) => `at least ${minimum}`);
			registry.interpretConstraint(DOCS_WORDING, MAX, (maximum) => `at most ${maximum}`);
			registry.interpretConstraint(DOCS_WORDING, MIN_LENGTH, (length) => `at least ${length} characters`);
			registry.interpretConstraint(DOCS_WORDING, MAX_LENGTH, (length) => `at most ${length} characters`);
			registry.requireInterpretation(
				DOCS_WORDING,
				(_resource, validated) => validated.require(DOCS_SCHEMA).generate.docs === true
			);

			registry.unit(
				resourceUnit(
					"library.docs.page",
					({ concerns, constraints, derivations, resource, validatedResource }) => {
						const overlay = validatedResource.require(DOCS_SCHEMA);

						if (overlay.generate.docs !== true) {
							return [];
						}

						const layout = concerns.require(LAYOUT);

						const sections = [
							`# ${resource.entity}`,
							overlay.description ?? "",
							`Defined in \`${resource.source.file}\`.`,
							fieldsSection(resource, constraints),
							referencesSection(derivations.require(REFERENCES), layout)
						];

						return [page(`${layout.docsDirectory}/${layout.fileName(resource.entity)}.md`, sections)];
					}
				)
			);
			registry.unit(
				generationUnit("library.docs.index", ({ concerns, resources, validated }) => {
					const layout = concerns.require(LAYOUT);

					const entries = resources
						.all()
						.filter((resource) => isDocumented(validated, resource.entity))
						.map((resource) => {
							const { description } = validated.require(resource.entity).require(DOCS_SCHEMA);

							return `- [${resource.entity}](./${layout.fileName(resource.entity)}.md): ${description ?? ""}`;
						});

					return [page(`${layout.docsDirectory}/README.md`, ["# Resources", entries.join("\n")])];
				})
			);
			registry.ownedRoot(({ concerns }) => [concerns.require(LAYOUT).docsDirectory]);
		}
	};
}

function fieldRules(field: FieldSpec, constraints: Constraints): string {
	return (field.validate ?? [])
		.map((validator) => constraints.interpret(DOCS_WORDING, validator, undefined))
		.join(", ");
}

function fieldsSection(resource: Resource, constraints: Constraints): string {
	const rows = Object.entries(resource.fields).map(([name, field]) => {
		const cells = [
			`\`${name}\``,
			fieldType(resource, field),
			yesOrNo(field.required),
			fieldRules(field, constraints)
		];

		return `| ${cells.join(" | ")} |`;
	});

	return ["## Fields", "", "| Field | Type | Required | Rules |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

function fieldType(resource: Resource, field: FieldSpec): string {
	let label: string = field.type;

	if (field.type === "enum") {
		const values = resource.enums?.[field.enum ?? ""]?.values ?? [];

		label = values.map((value) => `\`${value}\``).join(", ");
	}

	if (field.nullable === true) {
		return `${label}, or null`;
	}

	return label;
}

function isDocumented(validated: ValidatedResources, entity: string): boolean {
	return validated.require(entity).require(DOCS_SCHEMA).generate.docs === true;
}

function page(relativePath: string, sections: readonly string[]): GeneratedFile {
	const body = sections.filter((section) => section !== "").join("\n\n");

	return { contents: `<!-- ${GENERATED_CODE_MARKER} -->\n\n${body}\n`, relativePath };
}

function referencesSection(references: readonly Reference[], layout: Layout): string {
	if (references.length === 0) {
		return "";
	}

	const lines = references.map((reference) => {
		const link = `[${reference.target}](./${layout.fileName(reference.target)}.md)`;

		if (reference.required) {
			return `- \`${reference.name}\`: ${link}, required`;
		}

		return `- \`${reference.name}\`: ${link}`;
	});

	return ["## References", "", ...lines].join("\n");
}

function yesOrNo(value: boolean | undefined): string {
	if (value === true) {
		return "yes";
	}

	return "no";
}
