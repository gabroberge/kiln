import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

interface CliRun {
	exitCode: number | null;
	stderr: string;
	stdout: string;
}

const EXAMPLE_ROOT = path.resolve(import.meta.dirname, "..");
const CLI_PACKAGE = path.dirname(createRequire(import.meta.url).resolve("@gabroberge/kiln-cli/package.json"));
const CLI = path.join(CLI_PACKAGE, "dist/cli.mjs");
const COPIED = ["kiln.config.mts", "resources", "src/plugins"];

function kiln(cwd: string, ...args: string[]): CliRun {
	const result = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });

	return { exitCode: result.status, stderr: result.stderr, stdout: result.stdout };
}

describe("library example", () => {
	describe("as committed", () => {
		it("matches its sealed state", () => {
			expect.assertions(1);

			expect(kiln(EXAMPLE_ROOT, "check")).toStrictEqual({
				exitCode: 0,
				stderr: "",
				stdout: "Check passed: the working tree matches kiln.lock.\n"
			});
		});

		it("has nothing left to generate", () => {
			expect.assertions(1);

			expect(kiln(EXAMPLE_ROOT, "diff").stdout).toBe("No changes: the working tree is up to date.\n");
		});
	});

	describe("in a fresh copy", () => {
		let project: string;

		function exists(relativePath: string): boolean {
			return fs.existsSync(path.join(project, relativePath));
		}

		function read(relativePath: string): string {
			return fs.readFileSync(path.join(project, relativePath), "utf8");
		}

		function write(relativePath: string, contents: string): void {
			fs.writeFileSync(path.join(project, relativePath), contents);
		}

		// The copy stays inside the example so that its configuration resolves the same packages.
		beforeEach(() => {
			project = fs.mkdtempSync(path.join(EXAMPLE_ROOT, ".tmp-lifecycle-"));

			for (const entry of COPIED) {
				fs.cpSync(path.join(EXAMPLE_ROOT, entry), path.join(project, entry), { recursive: true });
			}
		});

		afterEach(() => {
			fs.rmSync(project, { force: true, recursive: true });
		});

		it("generates what is committed", () => {
			expect.assertions(4);

			const generated = kiln(project, "generate");

			expect(generated.stdout).toBe("Generated: 10 created.\n");
			expect(read("src/generated/book.ts")).toBe(
				fs.readFileSync(path.join(EXAMPLE_ROOT, "src/generated/book.ts"), "utf8")
			);
			expect(read("docs/resources/README.md")).toBe(
				fs.readFileSync(path.join(EXAMPLE_ROOT, "docs/resources/README.md"), "utf8")
			);
			expect(kiln(project, "seal").stdout).toBe("Sealed 10 artifacts in kiln.lock.\n");
		});

		it("follows a change to a resource in the documentation and in the schemas", () => {
			expect.assertions(5);

			kiln(project, "generate");
			kiln(project, "seal");

			write("resources/author.yaml", read("resources/author.yaml").replace("maxLength: 120", "maxLength: 80"));

			expect(kiln(project, "check").exitCode).toBe(1);
			expect(kiln(project, "generate").stdout).toBe("Generated: 2 updated.\n");
			expect(read("docs/resources/author.md")).toContain("at most 80 characters");
			expect(read("src/generated/schemas/author.schema.ts")).toContain("string <= 80");

			kiln(project, "seal");

			expect(kiln(project, "check").exitCode).toBe(0);
		});

		it("removes what a removed resource generated", () => {
			expect.assertions(5);

			kiln(project, "generate");
			kiln(project, "seal");
			fs.rmSync(path.join(project, "resources/loan.yaml"));

			expect(kiln(project, "diff").stdout).toBe(
				[
					"Changes to generate:",
					"",
					"  update  docs/resources/README.md",
					"  delete  docs/resources/loan.md",
					"  delete  src/generated/loan.ts",
					"  delete  src/generated/schemas/loan.schema.ts",
					""
				].join("\n")
			);

			kiln(project, "generate");

			expect(exists("src/generated/loan.ts")).toBe(false);
			expect(read("docs/resources/README.md")).not.toContain("Loan");
			expect(kiln(project, "seal").stdout).toBe("Sealed 7 artifacts in kiln.lock.\n");
			expect(kiln(project, "check").exitCode).toBe(0);
		});

		it("notices a generated file edited by hand", () => {
			expect.assertions(2);

			kiln(project, "generate");
			kiln(project, "seal");
			write("src/generated/author.ts", `${read("src/generated/author.ts")}\nexport type Pseudonym = string;\n`);

			const checked = kiln(project, "check");

			expect(checked.exitCode).toBe(1);
			expect(checked.stdout).toContain("src/generated/author.ts: sealed file was modified");
		});

		it("refuses a documented resource without a description", () => {
			expect.assertions(3);

			write("resources/author.yaml", read("resources/author.yaml").replace(/^description: .*\n/m, ""));

			const validated = kiln(project, "resource", "validate", "Author");

			expect(validated.exitCode).toBe(1);
			expect(validated.stdout).toContain("description is required when generate.docs = true");
			expect(kiln(project, "generate").exitCode).toBe(1);
		});

		it("refuses a reference to a resource that does not exist, and writes nothing", () => {
			expect.assertions(4);

			write("resources/book.yaml", read("resources/book.yaml").replace("to: Author", "to: Publisher"));

			const generated = kiln(project, "generate");

			expect(generated.exitCode).toBe(1);
			expect(generated.stderr).toBe(
				[
					"resources/book.yaml",
					'  Resource "Book":',
					'  field "references.author":',
					'    points to "Publisher", which is not a resource',
					""
				].join("\n")
			);
			expect(exists("src/generated")).toBe(false);
			expect(kiln(project, "resource", "validate").stdout).toContain(
				'points to "Publisher", which is not a resource'
			);
		});

		it("refuses a constraint declared against its definition, and writes nothing", () => {
			expect.assertions(5);

			write("resources/author.yaml", read("resources/author.yaml").replace("min: 1000", "min: early"));
			write("resources/book.yaml", read("resources/book.yaml").replace("- isbn", "- isbn: 13"));
			write("resources/loan.yaml", read("resources/loan.yaml").replace("- notBlank", "- max: 2"));

			const generated = kiln(project, "generate");

			expect(generated.exitCode).toBe(1);
			expect(generated.stderr).toContain('constraint "min" argument must be a number (was "early")');
			expect(generated.stderr).toContain('constraint "isbn" takes no argument');
			expect(generated.stderr).toContain('constraint "max" applies to integer, number fields, not string');
			expect(exists("src/generated")).toBe(false);
		});

		it("describes the constraints with the definitions that validate the resources", () => {
			expect.assertions(2);

			const described = kiln(project, "resource", "describe");

			expect(described.stdout).toContain(
				"  isbn: The text is an ISBN-13, with or without hyphens.; fields: string\n"
			);
			expect(described.stdout).toContain(
				"  min: The value is at least the argument.; argument: a number; fields: integer, number\n"
			);
		});

		it("takes the standard constraints from the configuration, not from the plugins that word them", () => {
			expect.assertions(3);

			write("kiln.config.mts", read("kiln.config.mts").replace("standardConstraints(),", ""));

			const validated = kiln(project, "resource", "validate", "Author");

			expect(validated.exitCode).toBe(1);
			expect(validated.stdout).toContain('constraint "notBlank" is not registered');
			expect(validated.stdout).toContain("registered: isbn");
		});

		it("refuses a documented resource whose constraint has no wording for the documentation", () => {
			expect.assertions(3);

			write(
				"src/plugins/catalogue.ts",
				read("src/plugins/catalogue.ts").replace(/^\s+registry\.interpretConstraint\(.*\n/m, "")
			);

			const validated = kiln(project, "resource", "validate", "Book");

			expect(validated.exitCode).toBe(1);
			expect(validated.stdout).toContain('constraint "isbn" has no "library.docs.wording" interpretation');

			write("resources/book.yaml", read("resources/book.yaml").replace("docs: true", "docs: false"));

			expect(kiln(project, "resource", "validate", "Book").exitCode).toBe(0);
		});

		it("refuses a reference to a resource that has no generated type", () => {
			expect.assertions(2);

			write("resources/author.yaml", read("resources/author.yaml").replace(/^\s+types: true\n/m, "\n"));

			const validated = kiln(project, "resource", "validate");

			expect(validated.exitCode).toBe(1);
			expect(validated.stdout).toContain('needs "Author" to set generate.types');
		});
	});
});
