import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "../testing/temporary-directory.ts";
import { listOwnedFiles } from "./owned-files.ts";

describe("owned files", () => {
	let repo: string;

	beforeEach(() => {
		repo = createTemporaryDirectory();
	});

	afterEach(() => {
		removeTemporaryDirectory(repo);
	});

	describe(listOwnedFiles, () => {
		it("lists the files under every root, nested ones included, in path order", () => {
			expect.assertions(1);

			writeFiles(repo, {
				"docs/index.md": "",
				"notes/book.md": "",
				"notes/shelf/a.md": "",
				"src/main.ts": ""
			});

			expect(listOwnedFiles(repo, ["notes", "docs"])).toStrictEqual([
				"docs/index.md",
				"notes/book.md",
				"notes/shelf/a.md"
			]);
		});

		it("lists a root that is a single file", () => {
			expect.assertions(1);

			writeFiles(repo, { "docs/index.md": "", "docs/other.md": "" });

			expect(listOwnedFiles(repo, ["docs/index.md"])).toStrictEqual(["docs/index.md"]);
		});

		it("lists a file once when roots overlap", () => {
			expect.assertions(1);

			writeFiles(repo, { "notes/shelf/a.md": "" });

			expect(listOwnedFiles(repo, ["notes", "notes/shelf"])).toStrictEqual(["notes/shelf/a.md"]);
		});

		it("ignores a root that does not exist", () => {
			expect.assertions(1);

			expect(listOwnedFiles(repo, ["notes"])).toStrictEqual([]);
		});

		it("neither lists nor follows symlinks inside a root", () => {
			expect.assertions(1);

			writeFiles(repo, { "notes/book.md": "", "private/diary.md": "" });
			fs.symlinkSync(path.join(repo, "private"), path.join(repo, "notes/linked"));
			fs.symlinkSync(path.join(repo, "private/diary.md"), path.join(repo, "notes/diary.md"));

			expect(listOwnedFiles(repo, ["notes"])).toStrictEqual(["notes/book.md"]);
		});

		it("does not search a root that is, or is reached through, a symlink", () => {
			expect.assertions(1);

			writeFiles(repo, { "private/shelf/diary.md": "" });
			fs.symlinkSync(path.join(repo, "private"), path.join(repo, "notes"));

			expect(listOwnedFiles(repo, ["notes", "notes/shelf"])).toStrictEqual([]);
		});
	});
});
