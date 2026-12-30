import fs from "node:fs";
import path from "node:path";

import { canonicalRepoPath } from "./repo-path.ts";

export type PathInspection = ResolvedPathInspection | SymlinkPathInspection;

export interface ResolvedPathInspection {
	absolutePath: string;
	status: "directory" | "file" | "missing" | "other";
}

/** `at` is the repository-relative segment where the symlink was found: the path itself or an ancestor. */
export interface SymlinkPathInspection {
	absolutePath: string;
	at: string;
	status: "symlink";
}

/** Says where a symlink stands in the way of `relativePath`, for error messages. */
export function describeSymlink(relativePath: string, at: string): string {
	if (at === relativePath) {
		return `"${relativePath}" is a symbolic link`;
	}

	return `"${relativePath}" passes through a symbolic link at "${at}"`;
}

/**
 * Creates the missing directories of a repository-relative path one segment at a time and returns
 * its absolute path. Refuses to pass through a symlink or a non-directory.
 */
export function ensureRepoDirectory(repoRoot: string, relativeDirectory: string): string {
	const canonical = canonicalRepoPath(repoRoot, relativeDirectory);
	let current = path.resolve(repoRoot);
	let walked = "";

	for (const segment of canonical.split("/")) {
		current = path.join(current, segment);
		walked = joinSegment(walked, segment);

		const stats = lstatIfPresent(current);

		if (stats === undefined) {
			fs.mkdirSync(current);
		} else if (stats.isSymbolicLink()) {
			throw new Error(`Cannot create directory: ${describeSymlink(canonical, walked)}`);
		} else if (!stats.isDirectory()) {
			throw new Error(`Cannot create directory: "${walked}" is not a directory`);
		}
	}

	return current;
}

/**
 * Looks at a repository-relative path without following any symlink, ancestors included. A single
 * `lstat` on the full path would follow symlinked ancestors, so each segment is examined in turn.
 *
 * Only an absent path is reported as `missing`. Any other filesystem error propagates.
 */
export function inspectRepoPath(repoRoot: string, relativePath: string): PathInspection {
	const canonical = canonicalRepoPath(repoRoot, relativePath);
	const root = path.resolve(repoRoot);
	const absolutePath = path.join(root, canonical);
	const segments = canonical.split("/");
	let current = root;
	let walked = "";

	for (const [index, segment] of segments.entries()) {
		current = path.join(current, segment);
		walked = joinSegment(walked, segment);

		const stats = lstatIfPresent(current);

		if (stats === undefined) {
			return { absolutePath, status: "missing" };
		}

		if (stats.isSymbolicLink()) {
			return { absolutePath, at: walked, status: "symlink" };
		}

		if (index === segments.length - 1) {
			return { absolutePath, status: leafStatus(stats) };
		}

		if (!stats.isDirectory()) {
			return { absolutePath, status: "other" };
		}
	}

	return { absolutePath, status: "missing" };
}

export function isAbsentPathError(error: unknown): boolean {
	return error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR");
}

/** Bytes of a regular file reached without crossing a symlink, or `undefined` for anything else. */
export function readRepoFile(repoRoot: string, relativePath: string): Buffer | undefined {
	const inspection = inspectRepoPath(repoRoot, relativePath);

	if (inspection.status !== "file") {
		return undefined;
	}

	return fs.readFileSync(inspection.absolutePath);
}

export function readRepoTextFile(repoRoot: string, relativePath: string): string | undefined {
	return readRepoFile(repoRoot, relativePath)?.toString("utf8");
}

function joinSegment(walked: string, segment: string): string {
	if (walked === "") {
		return segment;
	}

	return `${walked}/${segment}`;
}

function leafStatus(stats: fs.Stats): ResolvedPathInspection["status"] {
	if (stats.isFile()) {
		return "file";
	}

	if (stats.isDirectory()) {
		return "directory";
	}

	return "other";
}

function lstatIfPresent(absolutePath: string): fs.Stats | undefined {
	try {
		return fs.lstatSync(absolutePath);
	} catch (error) {
		if (isAbsentPathError(error)) {
			return undefined;
		}

		throw error;
	}
}
