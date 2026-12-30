import type { Type } from "arktype";
import { type } from "arktype";
import fs from "node:fs";

import { describeSymlink, inspectRepoPath } from "./path-inspection.ts";

/**
 * Checks a document Kiln persisted against its schema. A document written by a version of Kiln
 * that used another format is reported as such, not as a list of shape errors.
 */
export function parsePersistedDocument<T>(schema: Type<T>, raw: unknown, supportedVersion: number, origin: string): T {
	if (typeof raw === "object" && raw !== null && "version" in raw && raw.version !== supportedVersion) {
		throw new Error(`${origin}: unsupported version ${JSON.stringify(raw.version)}, expected ${supportedVersion}`);
	}

	const out = schema(raw);

	if (out instanceof type.errors) {
		throw new Error(`${origin}: ${out.summary}`);
	}

	return out as T;
}

/**
 * Parses the JSON file at a repository-relative path, or returns `undefined` when there is none.
 * The file is never reached through a symlink.
 */
export function readJsonDocument(repoRoot: string, relativePath: string): unknown {
	const inspection = inspectRepoPath(repoRoot, relativePath);

	if (inspection.status === "missing") {
		return undefined;
	}

	if (inspection.status === "symlink") {
		throw new Error(`${relativePath}: ${describeSymlink(relativePath, inspection.at)}`);
	}

	if (inspection.status !== "file") {
		throw new Error(`${relativePath}: not a regular file`);
	}

	try {
		return JSON.parse(fs.readFileSync(inspection.absolutePath, "utf8")) as unknown;
	} catch (error) {
		if (error instanceof SyntaxError) {
			throw new Error(`${relativePath}: invalid JSON (${error.message})`, { cause: error });
		}

		throw error;
	}
}
