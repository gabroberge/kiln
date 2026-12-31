import type { Derivation, Plugin, ResourceSchemaHandle, ValidatedResource } from "@gabroberge/kiln-core";
import { defineDerivation, defineResourceSchema } from "@gabroberge/kiln-core";
import type { Type } from "arktype";
import { type } from "arktype";

/** A reference of a resource to another one. */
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

/** The references a resource declares, whether or not their targets exist. */
export function referencesOf(validated: ValidatedResource): Reference[] {
	const specs = validated.require(REFERENCES_SCHEMA).references ?? {};

	return Object.entries(specs).map(([name, spec]) => ({ name, required: spec.required === true, target: spec.to }));
}

/** Owns the `references` key: links from one resource to another, by entity. */
export function referencesPlugin(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "library-references",
		register(registry): void {
			registry.schema(REFERENCES_SCHEMA);
			registry.validateSet(({ report, resources, validated }) => {
				for (const resource of resources.all()) {
					for (const reference of referencesOf(validated.require(resource.entity))) {
						const target = resources.get(reference.target);
						const field = `references.${reference.name}`;

						if (target === undefined) {
							report(resource, `points to "${reference.target}", which is not a resource`, field);
						} else if (!target.identity.id) {
							report(resource, `points to "${reference.target}", which has no identifier`, field);
						}
					}
				}
			});
			registry.derivation(REFERENCES, { compute: ({ validated }) => referencesOf(validated) });
		}
	};
}
