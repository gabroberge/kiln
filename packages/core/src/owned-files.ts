import fs from "node:fs";

import { inspectRepoPath } from "./path-inspection.ts";
import { compareText } from "./text-order.ts";

/**
 * Regular files at or under the given roots, repository-relative and in path order. Owned roots
 * bound where Kiln looks for its own files: nothing outside them is ever listed. Symlinks are
 * neither followed nor listed, and a root reached through a symlink is not searched.
 */
export function listOwnedFiles(repoRoot: string, ownedRoots: readonly string[]): string[] {
	const files = new Set<string>();

	for (const root of ownedRoots) {
		const inspection = inspectRepoPath(repoRoot, root);

		if (inspection.status === "file") {
			files.add(root);
		} else if (inspection.status === "directory") {
			collectFiles(inspection.absolutePath, root, files);
		}
	}

	return [...files].sort(compareText);
}

function collectFiles(absoluteDirectory: string, relativeDirectory: string, files: Set<string>): void {
	for (const entry of fs.readdirSync(absoluteDirectory, { withFileTypes: true })) {
		const relativePath = `${relativeDirectory}/${entry.name}`;

		if (entry.isDirectory()) {
			collectFiles(`${absoluteDirectory}/${entry.name}`, relativePath, files);
		} else if (entry.isFile()) {
			files.add(relativePath);
		}
	}
}
