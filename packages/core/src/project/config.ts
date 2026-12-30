import type { Type } from "arktype";
import { type } from "arktype";

import type { Plugin } from "../plugin/index.ts";

/** The contents of `kiln.config.mts`. Its directory is the repository root. */
export interface KilnConfig {
	/** In composition order. */
	plugins: readonly Plugin[];
	/** Directory holding the resource YAML files, relative to the repository root. */
	schemas: string;
	/** Source root handed to plugins, relative to the repository root. */
	srcRoot: string;
}

const kilnConfigType: Type<object> = type({
	"+": "reject",
	plugins: type({ "+": "ignore", name: "string > 0", register: "Function" }).array(),
	schemas: "string > 0",
	srcRoot: "string > 0"
});

/** Declares a configuration, checking it where it is written rather than when it is first used. */
export function defineKilnConfig(config: KilnConfig): KilnConfig {
	return parseKilnConfig(config, "Kiln configuration");
}

/** Checks a configuration value against the only schema there is for it. `origin` names it in errors. */
export function parseKilnConfig(value: unknown, origin: string): KilnConfig {
	const out = kilnConfigType(value);

	if (out instanceof type.errors) {
		throw new Error(`${origin}: ${out.summary}`);
	}

	return out as KilnConfig;
}
