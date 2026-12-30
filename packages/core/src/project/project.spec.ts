import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "../testing/temporary-directory.ts";
import { findConfigFile, loadPlanInput, loadProject } from "./project.ts";

const CONFIG = `
const plugin = { generationIdentity: 1, name: "inline", register() {} };

export default { plugins: [plugin], schemas: "resources", srcRoot: "src" };
`;

const BOOK = `
entity: Book
identity:
  id: true
fields:
  title:
    type: string
generate: {}
`;

describe("project", () => {
	let directory: string;

	beforeEach(() => {
		directory = createTemporaryDirectory();
	});

	afterEach(() => {
		removeTemporaryDirectory(directory);
	});

	describe(findConfigFile, () => {
		it("finds the configuration in the starting directory", () => {
			expect.assertions(1);

			writeFiles(directory, { "kiln.config.mts": CONFIG });

			expect(findConfigFile(directory)).toBe(path.join(directory, "kiln.config.mts"));
		});

		it("finds the nearest configuration above the starting directory", () => {
			expect.assertions(1);

			writeFiles(directory, {
				"kiln.config.mts": CONFIG,
				"packages/app/kiln.config.mts": CONFIG,
				"packages/app/src/deep/keep": ""
			});

			expect(findConfigFile(path.join(directory, "packages/app/src/deep"))).toBe(
				path.join(directory, "packages/app/kiln.config.mts")
			);
		});

		it("ignores a directory named like the configuration", () => {
			expect.assertions(1);

			writeFiles(directory, { "kiln.config.mts": CONFIG, "nested/kiln.config.mts/keep": "" });

			expect(findConfigFile(path.join(directory, "nested"))).toBe(path.join(directory, "kiln.config.mts"));
		});

		it("fails when there is none up to the filesystem root", () => {
			expect.assertions(1);

			expect(() => findConfigFile(directory)).toThrow(
				`No kiln.config.mts found in ${directory} or any of its parent directories`
			);
		});
	});

	describe(loadProject, () => {
		it("loads the default export and takes its directory as the repository root", async () => {
			expect.assertions(3);

			writeFiles(directory, { "kiln.config.mts": CONFIG, "src/keep": "" });

			const project = await loadProject(path.join(directory, "src"));

			expect(project.repoRoot).toBe(directory);
			expect(project.config.schemas).toBe("resources");
			expect(project.config.plugins.map((plugin) => plugin.name)).toStrictEqual(["inline"]);
		});

		it("accepts a configuration written in TypeScript", async () => {
			expect.assertions(1);

			const typed =
				'const schemas: string = "resources";\nexport default { plugins: [], schemas, srcRoot: "src" };\n';

			writeFiles(directory, { "kiln.config.mts": typed });

			await expect(loadProject(directory)).resolves.toMatchObject({ config: { schemas: "resources" } });
		});

		it.each([
			["has no default export", "export const config = {};\n", "the configuration must be the default export"],
			["is not valid", 'export default { schemas: "resources" };\n', "kiln.config.mts: plugins must be an array"],
			["throws while loading", 'throw new Error("boom");\n', "kiln.config.mts: boom"]
		])("fails with the file name when the configuration %s", async (_label, source, message) => {
			expect.assertions(1);

			writeFiles(directory, { "kiln.config.mts": source });

			await expect(loadProject(directory)).rejects.toThrow(message);
		});
	});

	describe(loadPlanInput, () => {
		it("reads the resource documents of the project", async () => {
			expect.assertions(3);

			writeFiles(directory, { "kiln.config.mts": CONFIG, "resources/book.yaml": BOOK });

			const input = await loadPlanInput(directory);

			expect(input.repoRoot).toBe(directory);
			expect(input.srcRoot).toBe("src");
			expect(input.documents.map((document) => document.sourceFile)).toStrictEqual(["resources/book.yaml"]);
		});

		it("fails when the schemas directory has no resource", async () => {
			expect.assertions(1);

			writeFiles(directory, { "kiln.config.mts": CONFIG, "resources/keep": "" });

			await expect(loadPlanInput(directory)).rejects.toThrow("No resource YAML files found");
		});
	});
});
