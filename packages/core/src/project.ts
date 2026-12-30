import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { KilnConfig } from "./config.ts";
import { parseKilnConfig } from "./config.ts";
import { normalizeErrorMessage } from "./error-message.ts";
import type { PlanInput } from "./planning.ts";
import { discoverResourceDocuments } from "./resource-discovery.ts";

export const KILN_CONFIG_FILE = "kiln.config.mts";

export interface Project {
	config: KilnConfig;
	/** Absolute path of the configuration file. */
	configFile: string;
	/** Directory of the configuration file. Every path Kiln handles is relative to it. */
	repoRoot: string;
}

/** Looks for the configuration file in `startDirectory`, then in each of its ancestors. */
export function findConfigFile(startDirectory: string): string {
	const start = path.resolve(startDirectory);
	let directory = start;

	for (;;) {
		const candidate = path.join(directory, KILN_CONFIG_FILE);

		if (fs.statSync(candidate, { throwIfNoEntry: false })?.isFile() === true) {
			return candidate;
		}

		const parent = path.dirname(directory);

		if (parent === directory) {
			throw new Error(`No ${KILN_CONFIG_FILE} found in ${start} or any of its parent directories`);
		}

		directory = parent;
	}
}

/** Loads the project `startDirectory` belongs to and reads its resource documents. */
export async function loadPlanInput(startDirectory: string): Promise<PlanInput> {
	const { config, repoRoot } = await loadProject(startDirectory);

	return {
		documents: discoverResourceDocuments(repoRoot, config.schemas),
		plugins: config.plugins,
		repoRoot,
		srcRoot: config.srcRoot
	};
}

export async function loadProject(startDirectory: string): Promise<Project> {
	const configFile = findConfigFile(startDirectory);

	return {
		config: parseKilnConfig(await importDefaultExport(configFile), configFile),
		configFile,
		repoRoot: path.dirname(configFile)
	};
}

async function importDefaultExport(configFile: string): Promise<unknown> {
	let exports: unknown;

	try {
		exports = await import(pathToFileURL(configFile).href);
	} catch (error) {
		throw new Error(`Failed to load ${configFile}: ${normalizeErrorMessage(error)}`, { cause: error });
	}

	if (typeof exports !== "object" || exports === null || !("default" in exports)) {
		throw new Error(`${configFile}: the configuration must be the default export`);
	}

	return exports.default;
}
