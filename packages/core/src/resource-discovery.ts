import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";

import { normalizeErrorMessage } from "./error-message.ts";
import { toRepoPath } from "./repo-path.ts";
import { compareText } from "./text-order.ts";

/** A resource document as read from disk, before any validation. */
export interface ResourceDocument {
	raw: unknown;
	/** Repository-relative path of the file. */
	sourceFile: string;
}

const RESOURCE_FILE = /\.ya?ml$/;

/**
 * Reads every `.yaml` / `.yml` file directly inside `schemasDirectory`, in file-name order.
 * A missing directory and a directory without resource files are errors: generating nothing is
 * never a successful run.
 */
export function discoverResourceDocuments(repoRoot: string, schemasDirectory: string): ResourceDocument[] {
	const directory = path.resolve(repoRoot, schemasDirectory);

	if (fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory() !== true) {
		throw new Error(`Resource schema directory not found: ${directory}`);
	}

	const fileNames = fs
		.readdirSync(directory)
		.filter((name) => RESOURCE_FILE.test(name))
		.sort(compareText);

	if (fileNames.length === 0) {
		throw new Error(`No resource YAML files found in ${directory}`);
	}

	return fileNames.map((name) => readResourceDocument(repoRoot, path.join(directory, name)));
}

function readResourceDocument(repoRoot: string, absolutePath: string): ResourceDocument {
	const sourceFile = toRepoPath(repoRoot, absolutePath);

	try {
		return { raw: parse(fs.readFileSync(absolutePath, "utf8")), sourceFile };
	} catch (error) {
		throw new Error(`${sourceFile}: ${normalizeErrorMessage(error)}`, { cause: error });
	}
}
