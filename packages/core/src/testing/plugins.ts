import type { Type } from "arktype";
import { type } from "arktype";

import type { Concern, Derivation, GeneratedFile, Plugin, ResourceSchemaHandle } from "../index.ts";
import {
	defineConcern,
	defineDerivation,
	defineResourceSchema,
	GENERATED_CODE_MARKER,
	generationUnit,
	resourceUnit
} from "../index.ts";

export interface FileNaming {
	fileName: (entity: string) => string;
}

export interface NotesOverlay {
	generate: NotesFlags;
	summary?: string;
}

interface NotesFlags {
	notes?: boolean;
}

export const NAMING: Concern<FileNaming> = defineConcern<FileNaming>("fixture.naming");

export const HEADING: Derivation<string> = defineDerivation<string>("fixture.notes.heading");

const notesOverlayType: Type<NotesOverlay> = type({
	"+": "ignore",
	generate: { "+": "ignore", "notes?": "boolean" },
	"summary?": "string"
});

export const NOTES: ResourceSchemaHandle<NotesOverlay> = defineResourceSchema("fixture.notes", notesOverlayType);

/** Wraps `body` in the smallest text Kiln accepts as an artifact. */
export function markedFile(relativePath: string, body: string): GeneratedFile {
	return { contents: `<!-- ${GENERATED_CODE_MARKER} -->\n${body}`, relativePath };
}

/** Provides the file naming convention the notes plugin consumes. */
export function namingPlugin(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "fixture-naming",
		register(registry): void {
			registry.concern(NAMING, { fileName: (entity) => entity.toLowerCase() });
		}
	};
}

/**
 * Generates one Markdown note per resource that asks for it with `generate.notes`, and an index
 * of every resource. Everything goes under `notes/`.
 */
export function notesPlugin(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "fixture-notes",
		register(registry): void {
			registry.requireConcern(NAMING);
			registry.schema(NOTES);
			registry.semanticConstraint({
				description: "A resource that generates a note describes itself.",
				id: "fixture.notes.summary",
				owner: NOTES.id,
				requires: [{ path: "summary" }],
				when: { equals: true, path: "generate.notes" }
			});
			registry.derivation(HEADING, {
				compute: ({ resource }) => `${resource.entity} (${Object.keys(resource.fields).length} fields)`
			});
			registry.unit(
				resourceUnit("fixture.notes.resource", ({ concerns, derivations, resource, validatedResource }) => {
					const overlay = validatedResource.require(NOTES);

					if (overlay.generate.notes !== true) {
						return [];
					}

					const fileName = concerns.require(NAMING).fileName(resource.entity);

					return [
						markedFile(`notes/${fileName}.md`, `# ${derivations.require(HEADING)}\n\n${overlay.summary}\n`)
					];
				})
			);
			registry.unit(
				generationUnit("fixture.notes.index", ({ derived, resources }) => {
					const lines = resources
						.all()
						.map((resource) => `- ${derived.require(resource.entity).require(HEADING)}`);

					return [markedFile("notes/index.md", `${lines.join("\n")}\n`)];
				})
			);
			registry.ownedRoot(() => ["notes"]);
		}
	};
}
