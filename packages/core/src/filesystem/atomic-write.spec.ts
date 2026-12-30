import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "../testing/temporary-directory.ts";
import { writeFileAtomic, writeMetadataFile } from "./atomic-write.ts";

describe("atomic-write", () => {
	let repo: string;

	beforeEach(() => {
		repo = createTemporaryDirectory();
	});

	afterEach(() => {
		removeTemporaryDirectory(repo);
	});

	describe(writeFileAtomic, () => {
		it("creates the file and leaves no temporary file behind", () => {
			expect.assertions(2);

			writeFileAtomic(path.join(repo, "kiln.lock"), "sealed\n");

			expect(fs.readFileSync(path.join(repo, "kiln.lock"), "utf8")).toBe("sealed\n");
			expect(fs.readdirSync(repo)).toStrictEqual(["kiln.lock"]);
		});

		it("replaces an existing file", () => {
			expect.assertions(1);

			writeFiles(repo, { "kiln.lock": "old\n" });
			writeFileAtomic(path.join(repo, "kiln.lock"), "new\n");

			expect(fs.readFileSync(path.join(repo, "kiln.lock"), "utf8")).toBe("new\n");
		});

		it("keeps the permissions of the file it replaces", () => {
			expect.assertions(1);

			const script = path.join(repo, "run.sh");

			writeFiles(repo, { "run.sh": "old\n" });
			fs.chmodSync(script, 0o755);
			writeFileAtomic(script, "new\n");

			expect(fs.statSync(script).mode % 0o1000).toBe(0o755);
		});

		it("does not create the directory of the file", () => {
			expect.assertions(2);

			expect(() => {
				writeFileAtomic(path.join(repo, "missing/kiln.lock"), "sealed\n");
			}).toThrow("ENOENT");
			expect(fs.readdirSync(repo)).toStrictEqual([]);
		});

		describe("when the destination cannot be replaced", () => {
			beforeEach(() => {
				writeFiles(repo, { "output/keep.txt": "keep" });
			});

			it("fails, removes its temporary file and leaves the destination as it was", () => {
				expect.assertions(2);

				expect(() => {
					writeFileAtomic(path.join(repo, "output"), "contents");
				}).toThrow(/EISDIR|ENOTEMPTY|EEXIST|EPERM/);
				expect(fs.readdirSync(repo)).toStrictEqual(["output"]);
			});
		});
	});

	describe(writeMetadataFile, () => {
		it("creates the metadata directories it needs", () => {
			expect.assertions(1);

			writeMetadataFile(repo, ".kiln/cache/entry.json", "{}\n");

			expect(fs.readFileSync(path.join(repo, ".kiln/cache/entry.json"), "utf8")).toBe("{}\n");
		});

		it.each(["kiln.lock", "src/.kiln/pending.json", ".kiln", ".kilned/pending.json"])(
			"refuses %s, which is outside the metadata directory",
			(relativePath) => {
				expect.assertions(1);

				expect(() => {
					writeMetadataFile(repo, relativePath, "{}\n");
				}).toThrow("must be inside .kiln");
			}
		);

		describe("when the metadata directory is a symlink", () => {
			let outside: string;

			beforeEach(() => {
				outside = createTemporaryDirectory();
				fs.symlinkSync(outside, path.join(repo, ".kiln"));
			});

			afterEach(() => {
				removeTemporaryDirectory(outside);
			});

			it("refuses to write through it", () => {
				expect.assertions(2);

				expect(() => {
					writeMetadataFile(repo, ".kiln/pending.json", "{}\n");
				}).toThrow('".kiln" is a symbolic link');
				expect(fs.readdirSync(outside)).toStrictEqual([]);
			});
		});
	});
});
