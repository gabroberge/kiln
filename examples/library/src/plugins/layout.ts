import type { Concern, Plugin } from "@gabroberge/kiln-core";
import { defineConcern } from "@gabroberge/kiln-core";

/** Where generated files go and how they are named. Every other plugin of the example reads it. */
export interface Layout {
	/** Repository-relative directory of the generated documentation. */
	docsDirectory: string;
	/** File name of an entity, without extension. */
	fileName: (entity: string) => string;
	/** Directory of the generated models, relative to the source root. */
	modelsDirectory: string;
}

export const LAYOUT: Concern<Layout> = defineConcern<Layout>("library.layout");

const WORD_START = /(?<=[a-z0-9])(?=[A-Z])/;

export function layoutPlugin(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "library-layout",
		register(registry): void {
			registry.concern(LAYOUT, {
				docsDirectory: "docs/resources",
				fileName: kebabCase,
				modelsDirectory: "generated"
			});
		}
	};
}

function kebabCase(entity: string): string {
	return entity
		.split(WORD_START)
		.map((word) => word.toLowerCase())
		.join("-");
}
