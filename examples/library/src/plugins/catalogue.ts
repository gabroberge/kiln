import type { Constraint, Plugin } from "@gabroberge/kiln-core";
import { defineConstraint } from "@gabroberge/kiln-core";
import { ARKTYPE_EXPRESSION } from "@gabroberge/kiln-plugin-arktype";

import { DOCS_WORDING } from "./docs.ts";

const ISBN: Constraint<undefined> = defineConstraint({
	description: "The text is an ISBN-13, with or without hyphens.",
	fieldTypes: ["string"],
	name: "isbn"
});

/**
 * Adds a constraint of the library's own to the vocabulary, with what it becomes in the
 * documentation and in the schemas.
 */
export function cataloguePlugin(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "library-catalogue",
		register(registry): void {
			registry.constraint(ISBN);
			registry.interpretConstraint(DOCS_WORDING, ISBN, () => "an ISBN-13");
			registry.interpretConstraint(ARKTYPE_EXPRESSION, ISBN, () => String.raw`/^97[89](-?\d){10}$/`);
		}
	};
}
