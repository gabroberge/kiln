import type { Constraint, Plugin } from "@kiln/core";
import { defineConstraint } from "@kiln/core";

import { DOCS_WORDING } from "./docs.ts";

const ISBN: Constraint<undefined> = defineConstraint({
	description: "The text is an ISBN-13, with or without hyphens.",
	fieldTypes: ["string"],
	name: "isbn"
});

/** Adds a constraint of the library's own to the vocabulary, and its wording for the documentation. */
export function cataloguePlugin(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "library-catalogue",
		register(registry): void {
			registry.constraint(ISBN);
			registry.interpretConstraint(DOCS_WORDING, ISBN, () => "an ISBN-13");
		}
	};
}
