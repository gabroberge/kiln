import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { CliRun } from "./testing/cli.ts";
import { runCli } from "./testing/cli.ts";
import { AUTHOR, BOOK, createProject, removeProject, writeProjectFiles } from "./testing/project.ts";

/** A configuration whose only plugin defines one field constraint. */
const CONSTRAINED_CONFIG = `
const positive = {
	description: "Greater than zero.",
	fieldTypes: ["integer", "number"],
	name: "positive"
};

const vocabulary = {
	generationIdentity: { version: 1 },
	name: "vocabulary",
	register(registry) {
		registry.constraint(positive);
	}
};

export default { plugins: [vocabulary], schemas: "resources", srcRoot: "src" };
`;

describe("kiln", () => {
	let project: string;

	async function kiln(...args: string[]): Promise<CliRun> {
		return runCli(["--cwd", project, ...args]);
	}

	function exists(relativePath: string): boolean {
		return fs.existsSync(path.join(project, relativePath));
	}

	beforeEach(() => {
		project = createProject({ "resources/author.yaml": AUTHOR, "resources/book.yaml": BOOK });
	});

	afterEach(() => {
		removeProject(project);
	});

	describe("without a command", () => {
		it("prints help and fails", async () => {
			expect.assertions(2);

			const result = await runCli([]);

			expect(result.exitCode).toBe(1);
			expect(result.stderr).toContain("Usage: kiln [options] [command]");
		});

		it("prints the help of the resource group and fails", async () => {
			expect.assertions(2);

			const result = await runCli(["resource"]);

			expect(result.exitCode).toBe(1);
			expect(result.stdout).toContain("Usage: kiln resource [options] [command]");
		});

		it("fails on an unknown command", async () => {
			expect.assertions(2);

			const result = await runCli(["bake"]);

			expect(result.exitCode).toBe(1);
			expect(result.stderr).toContain("unknown command 'bake'");
		});
	});

	describe("generation commands", () => {
		it("previews, generates, seals and checks a project", async () => {
			expect.assertions(5);

			const preview = await kiln("diff");
			const generated = await kiln("generate");
			const sealed = await kiln("seal");
			const checked = await kiln("check");

			expect(preview).toStrictEqual({
				exitCode: 0,
				stderr: "",
				stdout: "Changes to generate:\n\n  create  cards/author.md\n  create  cards/book.md\n"
			});
			expect(generated).toStrictEqual({ exitCode: 0, stderr: "", stdout: "Generated: 2 created.\n" });
			expect(sealed).toStrictEqual({ exitCode: 0, stderr: "", stdout: "Sealed 2 artifacts in kiln.lock.\n" });
			expect(checked).toStrictEqual({
				exitCode: 0,
				stderr: "",
				stdout: "Check passed: the working tree matches kiln.lock.\n"
			});
			expect(fs.readFileSync(path.join(project, "cards/book.md"), "utf8")).toContain("# Book\n");
		});

		it("does not write anything on diff", async () => {
			expect.assertions(2);

			await kiln("diff");

			expect(exists("cards")).toBe(false);
			expect(exists("kiln.lock")).toBe(false);
		});

		it("fails the check on findings and lists them", async () => {
			expect.assertions(2);

			await kiln("generate");
			await kiln("seal");
			fs.appendFileSync(path.join(project, "cards/book.md"), "edited\n");

			const result = await kiln("check");

			expect(result.exitCode).toBe(1);
			expect(result.stdout).toBe("Check failed:\n\n  cards/book.md: sealed file was modified\n");
		});

		it("fails the check when nothing is sealed", async () => {
			expect.assertions(1);

			await kiln("generate");

			expect((await kiln("check")).exitCode).toBe(1);
		});

		it("starts from the working directory given with --cwd, wherever it is in the project", async () => {
			expect.assertions(2);

			writeProjectFiles(project, { "src/deep/keep": "" });

			const result = await runCli(["--cwd", path.join(project, "src/deep"), "generate"]);

			expect(result.exitCode).toBe(0);
			expect(exists("cards/author.md")).toBe(true);
		});

		it("reports a refused seal as one message on stderr", async () => {
			expect.assertions(1);

			await expect(kiln("seal")).resolves.toStrictEqual({
				exitCode: 1,
				stderr: 'Cannot seal: no generation was applied for the current intent. Run "kiln generate" first.\n',
				stdout: ""
			});
		});

		it("reports invalid resources on stderr and generates nothing", async () => {
			expect.assertions(4);

			writeProjectFiles(project, { "resources/loan.yaml": "entity: Loan\n" });

			const result = await kiln("generate");

			expect(result.exitCode).toBe(1);
			expect(result.stdout).toBe("");
			expect(result.stderr).toContain("resources/loan.yaml");
			expect(exists("cards")).toBe(false);
		});

		it("fails outside a project", async () => {
			expect.assertions(2);

			fs.rmSync(path.join(project, "kiln.config.mts"));

			const result = await kiln("generate");

			expect(result.exitCode).toBe(1);
			expect(result.stderr).toBe(`No kiln.config.mts found in ${project} or any of its parent directories\n`);
		});

		it("refuses extra arguments", async () => {
			expect.assertions(1);

			expect((await kiln("generate", "now")).exitCode).toBe(1);
		});
	});

	describe("resource create", () => {
		it("scaffolds a resource file", async () => {
			expect.assertions(2);

			const result = await kiln("resource", "create", "library-card");

			expect(result).toStrictEqual({
				exitCode: 0,
				stderr: "",
				stdout: "Created resources/library-card.yaml (entity LibraryCard)\n"
			});
			expect(fs.readFileSync(path.join(project, "resources/library-card.yaml"), "utf8")).toContain(
				"entity: LibraryCard\n"
			);
		});

		it("fails when the resource exists", async () => {
			expect.assertions(1);

			await expect(kiln("resource", "create", "Book")).resolves.toStrictEqual({
				exitCode: 1,
				stderr: "Cannot create resource: resources/book.yaml already exists\n",
				stdout: ""
			});
		});

		it("requires a name", async () => {
			expect.assertions(1);

			expect((await kiln("resource", "create")).exitCode).toBe(1);
		});
	});

	describe("resource describe", () => {
		it("lists the keys a resource file may contain", async () => {
			expect.assertions(3);

			const result = await kiln("resource", "describe");

			expect(result.exitCode).toBe(0);
			expect(result.stdout).toContain("Core vocabulary\n");
			expect(result.stdout).toContain("  fields.<name>.type (required)\n");
		});

		it("prints the contract as JSON", async () => {
			expect.assertions(2);

			const result = await kiln("resource", "describe", "--json");

			expect(result.exitCode).toBe(0);
			expect(JSON.parse(result.stdout)).toMatchObject({
				constraints: [],
				core: { properties: { entity: { type: "string" } } },
				extensions: [],
				semanticConstraints: []
			});
		});

		it("describes the field constraints with the definitions that validate resources", async () => {
			expect.assertions(4);

			writeProjectFiles(project, {
				"kiln.config.mts": CONSTRAINED_CONFIG,
				"resources/book.yaml": BOOK.replace("type: string", "type: string\n    validate:\n      - positive")
			});

			const described = await kiln("resource", "describe");
			const validated = await kiln("resource", "validate");

			expect(described.exitCode).toBe(0);
			expect(described.stdout).toContain(
				"Field constraints\n  positive: Greater than zero.; fields: integer, number"
			);
			expect(validated.exitCode).toBe(1);
			expect(validated.stdout + validated.stderr).toContain(
				'constraint "positive" applies to integer, number fields, not string'
			);
		});
	});

	describe("resource inspect", () => {
		it("shows the owner of each key", async () => {
			expect.assertions(1);

			writeProjectFiles(project, { "resources/book.yaml": `${BOOK}shelf: A3\n` });

			await expect(kiln("resource", "inspect", "book")).resolves.toStrictEqual({
				exitCode: 0,
				stderr: "",
				stdout: [
					"resources/book.yaml (Book)",
					"",
					"  entity  [core]",
					"  fields  [core]",
					"  fields.title.type  [core]",
					"  generate  [core]",
					"  identity  [core]",
					"  identity.id  [core]",
					"  shelf  [unregistered]",
					""
				].join("\n")
			});
		});

		it("prints the inspection as JSON", async () => {
			expect.assertions(1);

			const result = await kiln("resource", "inspect", "Book", "--json");

			expect(JSON.parse(result.stdout)).toStrictEqual({
				file: "resources/book.yaml",
				registered: [
					{ owner: "core", path: "entity" },
					{ owner: "core", path: "fields" },
					{ owner: "core", path: "fields.title.type" },
					{ owner: "core", path: "generate" },
					{ owner: "core", path: "identity" },
					{ owner: "core", path: "identity.id" }
				],
				resource: "Book",
				unregistered: []
			});
		});

		it("fails on a resource that does not exist", async () => {
			expect.assertions(1);

			await expect(kiln("resource", "inspect", "Loan")).resolves.toStrictEqual({
				exitCode: 1,
				stderr: 'Resource "Loan" was not found in resources\n',
				stdout: ""
			});
		});
	});

	describe("resource validate", () => {
		it("passes when every resource is valid", async () => {
			expect.assertions(1);

			await expect(kiln("resource", "validate")).resolves.toStrictEqual({
				exitCode: 0,
				stderr: "",
				stdout: "valid  resources/author.yaml\nvalid  resources/book.yaml\n"
			});
		});

		it("fails when a resource has an unregistered key", async () => {
			expect.assertions(2);

			writeProjectFiles(project, { "resources/book.yaml": `${BOOK}shelf: A3\n` });

			const result = await kiln("resource", "validate");

			expect(result.exitCode).toBe(1);
			expect(result.stdout).toContain("unregistered  resources/book.yaml\n  unregistered key: shelf\n");
		});

		it("fails when a resource is invalid, and still reports the others", async () => {
			expect.assertions(3);

			writeProjectFiles(project, { "resources/loan.yaml": "entity: [unclosed\n" });

			const result = await kiln("resource", "validate");

			expect(result.exitCode).toBe(1);
			expect(result.stdout).toContain("valid  resources/book.yaml\n");
			expect(result.stdout).toContain("invalid  resources/loan.yaml\n");
		});

		it("validates only the named resource", async () => {
			expect.assertions(1);

			writeProjectFiles(project, { "resources/loan.yaml": "entity: [unclosed\n" });

			await expect(kiln("resource", "validate", "Book")).resolves.toStrictEqual({
				exitCode: 0,
				stderr: "",
				stdout: "valid  resources/book.yaml\n"
			});
		});

		it("prints the reports as JSON", async () => {
			expect.assertions(2);

			const result = await kiln("resource", "validate", "author", "--json");

			expect(result.exitCode).toBe(0);
			expect(JSON.parse(result.stdout)).toMatchObject([
				{ diagnostics: [], file: "resources/author.yaml", resource: "Author", status: "valid" }
			]);
		});
	});
});
