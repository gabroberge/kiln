import { type } from "arktype";

import type { Constraint, Plugin } from "../plugin/index.ts";
import { defineConstraint } from "../plugin/index.ts";

export const MAX: Constraint<number> = defineConstraint({
	argument: type("number"),
	description: "The value is at most the argument.",
	fieldTypes: ["integer", "number"],
	name: "max"
});

export const MAX_LENGTH: Constraint<number> = defineConstraint({
	argument: type("number.integer >= 1"),
	description: "The text has at most as many characters as the argument.",
	fieldTypes: ["string"],
	name: "maxLength"
});

export const MIN: Constraint<number> = defineConstraint({
	argument: type("number"),
	description: "The value is at least the argument.",
	fieldTypes: ["integer", "number"],
	name: "min"
});

export const MIN_LENGTH: Constraint<number> = defineConstraint({
	argument: type("number.integer >= 0"),
	description: "The text has at least as many characters as the argument.",
	fieldTypes: ["string"],
	name: "minLength"
});

export const NOT_BLANK: Constraint<undefined> = defineConstraint({
	description: "The text has at least one character that is not white space.",
	fieldTypes: ["string"],
	name: "notBlank"
});

/**
 * Defines the standard constraints and nothing else: each plugin that translates them gives its own
 * interpretation. A project that wants another vocabulary leaves this plugin out and defines its own.
 */
export function standardConstraints(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "kiln.standard-constraints",
		register(registry): void {
			registry.constraint(MAX);
			registry.constraint(MAX_LENGTH);
			registry.constraint(MIN);
			registry.constraint(MIN_LENGTH);
			registry.constraint(NOT_BLANK);
		}
	};
}
