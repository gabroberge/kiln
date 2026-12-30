import type { DerivedResources, ResourceCollection, ResourceSetValidationContext } from "@kiln/core";

import { RELATIONAL_SCHEMA } from "./relational-plugin.ts";
import type { RelationalTable } from "./relational-table.ts";
import { RELATIONAL_TABLE } from "./relational-table.ts";

interface TableSource {
	derived: DerivedResources;
	resources: ResourceCollection;
}

/** The tables of the resources that set `generate.<flag>`, in entity order. */
export function persistedTablesOf({ derived, resources }: TableSource, flag: string): RelationalTable[] {
	return resources
		.all()
		.filter((resource) => resource.generate[flag] === true)
		.map((resource) => derived.require(resource.entity).require(RELATIONAL_TABLE));
}

/**
 * Reports each reference from a resource that sets `generate.<flag>` to one that does not: what is
 * generated for the first would refer to something that is not generated.
 */
export function reportUnpersistedReferences(context: ResourceSetValidationContext, flag: string): void {
	const { report, resources, validated } = context;

	for (const resource of resources.all()) {
		if (resource.generate[flag] !== true) {
			continue;
		}

		const { fields } = validated.require(resource.entity).require(RELATIONAL_SCHEMA);

		for (const [name, field] of Object.entries(fields)) {
			const target = resources.get(field.references?.resource ?? "");

			if (target !== undefined && target.generate[flag] !== true) {
				report(resource, `references "${target.entity}", which does not set generate.${flag}`, name);
			}
		}
	}
}
