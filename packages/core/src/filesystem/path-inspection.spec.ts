import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "../testing/temporary-directory.ts";
import {
	describeSymlink,
	ensureRepoDirectory,
	inspectRepoPath,
	isAbsentPathError,
	readRepoFile,
	readRepoTextFile
} from "./path-inspection.ts";

describe("path-inspection", () => {
	let repo: string;
	let outside: string;

	beforeEach(() => {
		repo = createTemporaryDirectory();
		outside = createTemporaryDirectory();

		writeFiles(repo, { "docs/guide/intro.md": "intro", "notes.txt": "notes" });
		writeFiles(outside, { "secret/plan.md": "plan" });
	});

	afterEach(() => {
		vi.restoreAllMocks();
		removeTemporaryDirectory(repo);
		removeTemporaryDirectory(outside);
	});

	describe(inspectRepoPath, () => {
		it("reports a regular file", () => {
			expect.assertions(1);

			expect(inspectRepoPath(repo, "docs/guide/intro.md")).toStrictEqual({
				absolutePath: path.join(repo, "docs/guide/intro.md"),
				status: "file"
			});
		});

		it("reports a directory", () => {
			expect.assertions(1);

			expect(inspectRepoPath(repo, "docs/guide").status).toBe("directory");
		});

		it.each(["docs/guide/missing.md", "absent/deeper/file.md"])("reports %s as missing", (relativePath) => {
			expect.assertions(1);

			expect(inspectRepoPath(repo, relativePath).status).toBe("missing");
		});

		it("reports a path below a regular file as neither a file nor a directory", () => {
			expect.assertions(1);

			expect(inspectRepoPath(repo, "notes.txt/child.md").status).toBe("other");
		});

		it("rejects a path that leaves the repository", () => {
			expect.assertions(1);

			expect(() => inspectRepoPath(repo, "../elsewhere")).toThrow("escapes the repository root");
		});

		describe("when the destination is a symlink", () => {
			it.each([
				["to a file inside the repository", (): string => path.join(repo, "notes.txt")],
				["to a file outside the repository", (): string => path.join(outside, "secret/plan.md")],
				["to nothing", (): string => path.join(repo, "nowhere")]
			])("reports the symlink %s", (_label, target) => {
				expect.assertions(1);

				fs.symlinkSync(target(), path.join(repo, "docs/link.md"));

				expect(inspectRepoPath(repo, "docs/link.md")).toStrictEqual({
					absolutePath: path.join(repo, "docs/link.md"),
					at: "docs/link.md",
					status: "symlink"
				});
			});
		});

		describe("when an ancestor is a symlink", () => {
			it.each([
				["inside the repository", (): string => path.join(repo, "docs")],
				["outside the repository", (): string => path.join(outside, "secret")]
			])("reports the symlinked ancestor pointing %s", (_label, target) => {
				expect.assertions(1);

				fs.symlinkSync(target(), path.join(repo, "linked"));

				expect(inspectRepoPath(repo, "linked/guide/intro.md")).toStrictEqual({
					absolutePath: path.join(repo, "linked/guide/intro.md"),
					at: "linked",
					status: "symlink"
				});
			});
		});

		describe("when the filesystem refuses access", () => {
			beforeEach(() => {
				vi.spyOn(fs, "lstatSync").mockImplementation(() => {
					throw Object.assign(new Error("permission denied"), { code: "EACCES" });
				});
			});

			it("lets the error through instead of reporting a missing path", () => {
				expect.assertions(1);

				expect(() => inspectRepoPath(repo, "docs/guide/intro.md")).toThrow("permission denied");
			});
		});
	});

	describe(isAbsentPathError, () => {
		it.each([
			["ENOENT", true],
			["ENOTDIR", true],
			["EACCES", false],
			["EIO", false]
		])("answers for %s", (code, expected) => {
			expect.assertions(1);

			expect(isAbsentPathError(Object.assign(new Error(code), { code }))).toBe(expected);
		});

		it("is false for a value that is not an error", () => {
			expect.assertions(1);

			expect(isAbsentPathError({ code: "ENOENT" })).toBe(false);
		});
	});

	describe(describeSymlink, () => {
		it("names a symlinked destination", () => {
			expect.assertions(1);

			expect(describeSymlink("docs/link.md", "docs/link.md")).toBe('"docs/link.md" is a symbolic link');
		});

		it("names a symlinked ancestor", () => {
			expect.assertions(1);

			expect(describeSymlink("linked/guide/intro.md", "linked")).toBe(
				'"linked/guide/intro.md" passes through a symbolic link at "linked"'
			);
		});
	});

	describe(ensureRepoDirectory, () => {
		it("creates every missing segment and returns the absolute path", () => {
			expect.assertions(2);

			const created = ensureRepoDirectory(repo, "docs/api/v1");

			expect(created).toBe(path.join(repo, "docs/api/v1"));
			expect(fs.statSync(created).isDirectory()).toBe(true);
		});

		it("accepts a directory that already exists", () => {
			expect.assertions(1);

			expect(ensureRepoDirectory(repo, "docs/guide")).toBe(path.join(repo, "docs/guide"));
		});

		it("refuses to pass through a symlink, and creates nothing behind it", () => {
			expect.assertions(2);

			fs.symlinkSync(path.join(outside, "secret"), path.join(repo, "linked"));

			expect(() => ensureRepoDirectory(repo, "linked/api")).toThrow(
				'Cannot create directory: "linked/api" passes through a symbolic link at "linked"'
			);
			expect(fs.existsSync(path.join(outside, "secret/api"))).toBe(false);
		});

		it("refuses to pass through a regular file", () => {
			expect.assertions(1);

			expect(() => ensureRepoDirectory(repo, "notes.txt/api")).toThrow(
				'Cannot create directory: "notes.txt" is not a directory'
			);
		});
	});

	describe(readRepoFile, () => {
		it("reads the bytes of a regular file", () => {
			expect.assertions(1);

			expect(readRepoFile(repo, "notes.txt")).toStrictEqual(Buffer.from("notes"));
		});

		it.each(["missing.txt", "docs"])("returns undefined for %s, which is not a regular file", (relativePath) => {
			expect.assertions(1);

			expect(readRepoFile(repo, relativePath)).toBeUndefined();
		});
	});

	describe(readRepoTextFile, () => {
		it("reads a regular file as UTF-8 text", () => {
			expect.assertions(1);

			expect(readRepoTextFile(repo, "docs/guide/intro.md")).toBe("intro");
		});

		it("does not read through a symlink", () => {
			expect.assertions(1);

			fs.symlinkSync(path.join(outside, "secret/plan.md"), path.join(repo, "plan.md"));

			expect(readRepoTextFile(repo, "plan.md")).toBeUndefined();
		});
	});
});
