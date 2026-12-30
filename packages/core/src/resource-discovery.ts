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

export type ResourceFile = ResourceDocument | UnreadableResourceFile;

/** A resource file whose YAML could not be parsed. */
export interface UnreadableResourceFile {
	error: string;
	sourceFile: string;
}

const RESOURCE_FILE = /\.ya?ml$/;

/**
 * Reads every `.yaml` / `.yml` file directly inside `schemasDirectory`, in file-name order.
 * A missing directory, a directory without resource files and a file that is not YAML are
 * errors: generating nothing, or from part of the resources, is never a successful run.
 */
export function discoverResourceDocuments(repoRoot: string, schemasDirectory: string): ResourceDocument[] {
	const directory = path.resolve(repoRoot, schemasDirectory);

	if (fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory() !== true) {
		throw new Error(`Resource schema directory not found: ${directory}`);
	}

	const files = readResourceFiles(repoRoot, schemasDirectory);

	if (files.length === 0) {
		throw new Error(`No resource YAML files found in ${directory}`);
	}

	return files.map((file) => {
		if ("error" in file) {
			throw new Error(`${file.sourceFile}: ${file.error}`);
		}

		return file;
	});
}

/**
 * Like {@link discoverResourceDocuments}, for tools that report on resource files one by one:
 * a file that is not YAML is returned with its error, and a missing directory has no files.
 */
export function readResourceFiles(repoRoot: string, schemasDirectory: string): ResourceFile[] {
	const directory = path.resolve(repoRoot, schemasDirectory);

	if (fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory() !== true) {
		return [];
	}

	return fs
		.readdirSync(directory)
		.filter((name) => RESOURCE_FILE.test(name))
		.sort(compareText)
		.map((name) => readResourceFile(repoRoot, path.join(directory, name)));
}

function readResourceFile(repoRoot: string, absolutePath: string): ResourceFile {
	const sourceFile = toRepoPath(repoRoot, absolutePath);

	try {
		return { raw: parse(fs.readFileSync(absolutePath, "utf8")), sourceFile };
	} catch (error) {
		return { error: normalizeErrorMessage(error), sourceFile };
	}
}
