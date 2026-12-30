import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { ensureRepoDirectory } from "./path-inspection.ts";
import { canonicalRepoPath } from "./repo-path.ts";

/** Kiln's own directory in a repository: the pending receipt and the generation cache. Not an owned root. */
export const KILN_METADATA_DIRECTORY = ".kiln";

/**
 * Replaces `absolutePath` with `contents` through a temporary file in the same directory and a
 * rename, so that a reader never sees a partial file. The directory must already exist.
 */
export function writeFileAtomic(absolutePath: string, contents: string): void {
	const temporaryPath = temporarySiblingPath(absolutePath);

	try {
		fs.writeFileSync(temporaryPath, contents, { flag: "wx" });
		fs.renameSync(temporaryPath, absolutePath);
	} catch (error) {
		fs.rmSync(temporaryPath, { force: true });

		throw error;
	}
}

/**
 * Atomically writes a file under {@link KILN_METADATA_DIRECTORY}, creating its directories. The
 * path is admitted segment by segment, so a symlinked metadata directory cannot redirect the write.
 */
export function writeMetadataFile(repoRoot: string, relativePath: string, contents: string): void {
	const canonical = canonicalRepoPath(repoRoot, relativePath);

	if (!canonical.startsWith(`${KILN_METADATA_DIRECTORY}/`)) {
		throw new Error(`Kiln metadata path "${relativePath}" must be inside ${KILN_METADATA_DIRECTORY}`);
	}

	const directory = ensureRepoDirectory(repoRoot, path.posix.dirname(canonical));

	writeFileAtomic(path.join(directory, path.posix.basename(canonical)), contents);
}

function temporarySiblingPath(absolutePath: string): string {
	const token = randomBytes(8).toString("hex");

	return path.join(path.dirname(absolutePath), `.${path.basename(absolutePath)}.${process.pid}.${token}.tmp`);
}
