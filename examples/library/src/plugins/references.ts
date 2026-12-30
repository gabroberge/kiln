import type { Derivation, Plugin, ResourceSchemaHandle } from "@kiln/core";
import { defineDerivation, defineResourceSchema } from "@kiln/core";
import type { Type } from "arktype";
import { type } from "arktype";

/** A reference of a resource, checked against the resources of the generation. */
export interface Reference {
	name: string;
	required: boolean;
	/** Entity of the resource the reference points to. */
	target: string;
}

interface ReferencesOverlay {
	references?: Record<string, ReferenceSpec>;
}

interface ReferenceSpec {
	required?: boolean;
	to: string;
}

const referencesOverlayType: Type<ReferencesOverlay> = type({
	"+": "ignore",
	"references?": {
		"[string]": {
			"required?": type("boolean").describe("whether the reference must be set"),
			to: type("string > 0").describe("the entity of the resource the reference points to")
		}
	}
});

const REFERENCES_SCHEMA: ResourceSchemaHandle<ReferencesOverlay> = defineResourceSchema(
	"library.references",
	referencesOverlayType
);

export const REFERENCES: Derivation<Reference[]> = defineDerivation<Reference[]>("library.references");

/** Owns the `references` key: links from one resource to another, by entity. */
export function referencesPlugin(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "library-references",
		register(registry): void {
			registry.schema(REFERENCES_SCHEMA);
			registry.derivation(REFERENCES, {
				compute: ({ resource, resources, validated }) => {
					const specs = validated.require(REFERENCES_SCHEMA).references ?? {};

					return Object.entries(specs).map(([name, spec]) => {
						const target = resources.get(spec.to);

						if (target === undefined) {
							throw new Error(
								`${resource.source.file}: reference "${name}" points to "${spec.to}", which is not a resource`
							);
						}

						if (!target.identity.id) {
							throw new Error(
								`${resource.source.file}: reference "${name}" points to "${spec.to}", which has no identifier`
							);
						}

						return { name, required: spec.required === true, target: target.entity };
					});
				}
			});
		}
	};
}
