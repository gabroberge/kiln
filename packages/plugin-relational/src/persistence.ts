import type {
	DerivedResources,
	PluginRegistry,
	ResourceCollection,
	ResourceSetValidationContext
} from "@gabroberge/kiln-core";

import { RELATIONAL_CONVENTIONS, RELATIONAL_SCHEMA } from "./relational-plugin.ts";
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
 * Registers what a persistence plugin that generates for the resources setting `generate.<flag>`
 * relies on: the relational plugin in the same configuration, and no reference from a resource
 * that sets the flag to one that does not.
 */
export function registerPersistence(registry: PluginRegistry, flag: string): void {
	registry.requireConcern(RELATIONAL_CONVENTIONS);
	registry.validateSet((context) => {
		reportUnpersistedReferences(context, flag);
	});
}

function reportUnpersistedReferences(context: ResourceSetValidationContext, flag: string): void {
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
