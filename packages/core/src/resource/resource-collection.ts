import { compareText } from "../shared/index.ts";
import type { Resource } from "./resource.ts";

/** The resources of one generation, keyed by entity and listed in entity order. */
export interface ResourceCollection {
	all(): readonly Resource[];
	entities(): readonly string[];
	get(entity: string): Resource | undefined;
	require(entity: string): Resource;
}

export function createResourceCollection(resources: readonly Resource[]): ResourceCollection {
	const byEntity = new Map<string, Resource>();

	for (const resource of resources) {
		const existing = byEntity.get(resource.entity);

		if (existing !== undefined) {
			const files = [existing.source.file, resource.source.file].sort(compareText).join(", ");

			throw new Error(`Duplicate resource entity "${resource.entity}" (${files})`);
		}

		byEntity.set(resource.entity, resource);
	}

	const ordered = Object.freeze([...byEntity.values()].sort((left, right) => compareText(left.entity, right.entity)));
	const entities = Object.freeze(ordered.map((resource) => resource.entity));

	return Object.freeze({
		all: () => ordered,
		entities: () => entities,
		get: (entity: string) => byEntity.get(entity),
		require(entity: string): Resource {
			const resource = byEntity.get(entity);

			if (resource === undefined) {
				throw new Error(`Resource "${entity}" is not in the generation set`);
			}

			return resource;
		}
	});
}
