import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Creates an empty directory for one test. The path is resolved, so it contains no symlink. */
export function createTemporaryDirectory(): string {
	return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "kiln-test-")));
}

export function removeTemporaryDirectory(directory: string): void {
	fs.rmSync(directory, { force: true, recursive: true });
}

/** Writes `files`, keyed by path relative to `root`, creating their directories. */
export function writeFiles(root: string, files: Readonly<Record<string, string>>): void {
	for (const [relativePath, contents] of Object.entries(files)) {
		const absolutePath = path.join(root, relativePath);

		fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
		fs.writeFileSync(absolutePath, contents);
	}
}
