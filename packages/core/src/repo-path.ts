import path from "node:path";

import { normalizeErrorMessage } from "./error-message.ts";
import { compareText } from "./text-order.ts";

export type DuplicatePathPolicy = "collapse" | "reject";

/** Fails when one of `relativePaths` is neither an owned root nor inside one. */
export function assertWithinOwnedRoots(
	relativePaths: readonly string[],
	ownedRoots: readonly string[],
	label: string
): void {
	for (const relativePath of relativePaths) {
		if (!isWithinOwnedRoots(relativePath, ownedRoots)) {
			throw new Error(`${label} "${relativePath}" is outside Kiln-owned output roots`);
		}
	}
}

/**
 * Returns the POSIX form of a path relative to the repository root, with redundant segments
 * resolved. Fails when the path is empty, absolute, or leaves the repository.
 */
export function canonicalRepoPath(repoRoot: string, relativePath: string): string {
	if (relativePath.length === 0) {
		throw new Error("Generated path must be a non-empty relative path");
	}

	const posix = relativePath.replaceAll("\\", "/");

	if (path.posix.isAbsolute(posix) || path.win32.isAbsolute(relativePath)) {
		throw new Error(`Generated path "${relativePath}" must be relative to the repository root`);
	}

	const root = path.resolve(repoRoot);
	const canonical = path.relative(root, path.resolve(root, posix)).replaceAll("\\", "/");

	if (canonical === "" || canonical === ".." || canonical.startsWith("../") || path.isAbsolute(canonical)) {
		throw new Error(`Generated path "${relativePath}" escapes the repository root`);
	}

	return canonical;
}

/** {@link canonicalRepoPath} for a value read from a persisted document named by `origin`. */
export function canonicalRepoPathFrom(repoRoot: string, value: string, origin: string): string {
	try {
		return canonicalRepoPath(repoRoot, value);
	} catch (error) {
		throw new Error(`${origin}: ${normalizeErrorMessage(error)}`, { cause: error });
	}
}

/**
 * Canonicalizes a list of paths read from a persisted document. The result is sorted.
 * `origin` names the document in error messages.
 */
export function canonicalRepoPathList(
	repoRoot: string,
	paths: readonly string[],
	origin: string,
	duplicates: DuplicatePathPolicy
): string[] {
	const unique = new Set<string>();

	for (const value of paths) {
		const canonical = canonicalRepoPathFrom(repoRoot, value, origin);

		if (duplicates === "reject" && unique.has(canonical)) {
			throw new Error(`${origin}: duplicate path "${canonical}"`);
		}

		unique.add(canonical);
	}

	return [...unique].sort(compareText);
}

export function isWithinOwnedRoots(relativePath: string, ownedRoots: readonly string[]): boolean {
	return ownedRoots.some((root) => relativePath === root || relativePath.startsWith(`${root}/`));
}

/** Canonical repository-relative form of a path that may be absolute or relative to the repository root. */
export function toRepoPath(repoRoot: string, value: string): string {
	const root = path.resolve(repoRoot);

	return canonicalRepoPath(repoRoot, path.relative(root, path.resolve(root, value)).replaceAll("\\", "/"));
}
