import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** A configuration with one plugin that writes a card per resource under `cards/`. */
const CONFIG = `
const cards = {
	generationIdentity: { version: 1 },
	name: "cards",
	register(registry) {
		registry.unit({
			emit: ({ resource }) => [
				{
					contents: "<!-- GENERATED CODE - DO NOT MODIFY -->\\n# " + resource.entity + "\\n",
					relativePath: "cards/" + resource.entity.toLowerCase() + ".md"
				}
			],
			id: "cards",
			scope: "resource"
		});
		registry.ownedRoot(() => ["cards"]);
	}
};

export default { plugins: [cards], schemas: "resources", srcRoot: "src" };
`;

export const BOOK = `entity: Book
identity:
  id: true
fields:
  title:
    type: string
generate: {}
`;

export const AUTHOR = `entity: Author
identity:
  id: true
fields:
  name:
    type: string
generate: {}
`;

/** Creates a project in a new temporary directory. `files` are added to it, keyed by relative path. */
export function createProject(files: Readonly<Record<string, string>>): string {
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "kiln-cli-")));

	writeProjectFiles(root, { "kiln.config.mts": CONFIG, ...files });

	return root;
}

export function removeProject(root: string): void {
	fs.rmSync(root, { force: true, recursive: true });
}

export function writeProjectFiles(root: string, files: Readonly<Record<string, string>>): void {
	for (const [relativePath, contents] of Object.entries(files)) {
		const absolutePath = path.join(root, relativePath);

		fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
		fs.writeFileSync(absolutePath, contents);
	}
}
