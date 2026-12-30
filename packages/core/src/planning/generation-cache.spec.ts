import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { markedFile } from "../testing/plugins.ts";
import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "../testing/temporary-directory.ts";
import type { DesiredState } from "./desired-state.ts";
import { generationCachePath, readGenerationCache, writeGenerationCache } from "./generation-cache.ts";

const KEY = "a".repeat(64);
const OTHER_KEY = "b".repeat(64);

function desiredState(): DesiredState {
	return { files: [markedFile("notes/book.md", "# Book\n")], ownedRoots: ["notes"] };
}

function entry(overrides: Readonly<Record<string, unknown>>): string {
	const state = desiredState();

	return JSON.stringify({ desired: state.files, key: KEY, ownedRoots: state.ownedRoots, version: 1, ...overrides });
}

describe("generation cache", () => {
	let repo: string;

	beforeEach(() => {
		repo = createTemporaryDirectory();
	});

	afterEach(() => {
		removeTemporaryDirectory(repo);
	});

	describe(generationCachePath, () => {
		it("places the entry under the metadata directory", () => {
			expect.assertions(1);

			expect(generationCachePath(KEY)).toBe(`.kiln/cache/${KEY}.json`);
		});

		it("refuses a key that is not a SHA-256 digest", () => {
			expect.assertions(1);

			expect(() => generationCachePath("../../kiln.lock")).toThrow("Generation cache key");
		});
	});

	describe(readGenerationCache, () => {
		it("returns the state stored under the key", () => {
			expect.assertions(1);

			writeGenerationCache(repo, KEY, desiredState());

			expect(readGenerationCache(repo, KEY)).toStrictEqual(desiredState());
		});

		it("misses when nothing is stored under the key", () => {
			expect.assertions(1);

			writeGenerationCache(repo, KEY, desiredState());

			expect(readGenerationCache(repo, OTHER_KEY)).toBeUndefined();
		});

		it.each([
			["is not JSON", "{"],
			["is not an object", "[]"],
			["has an unsupported version", entry({ version: 2 })],
			["was stored for another key", entry({ key: OTHER_KEY })],
			["has an unknown property", entry({ extra: true })],
			["lacks its owned roots", entry({ ownedRoots: undefined })],
			["has an artifact that leaves the repository", entry({ desired: [markedFile("../book.md", "")] })],
			["has an artifact outside its owned roots", entry({ ownedRoots: ["docs"] })],
			[
				"has an artifact without the marker",
				entry({ desired: [{ contents: "", relativePath: "notes/book.md" }] })
			],
			[
				"has two artifacts with the same path",
				entry({ desired: [markedFile("notes/a", ""), markedFile("notes/a", "")] })
			]
		])("misses when the entry %s", (_label, contents) => {
			expect.assertions(1);

			writeFiles(repo, { [generationCachePath(KEY)]: contents });

			expect(readGenerationCache(repo, KEY)).toBeUndefined();
		});

		it("misses when the cache directory is a symlink", () => {
			expect.assertions(1);

			writeFiles(repo, { [`elsewhere/${KEY}.json`]: entry({}) });
			fs.mkdirSync(path.join(repo, ".kiln"));
			fs.symlinkSync(path.join(repo, "elsewhere"), path.join(repo, ".kiln/cache"));

			expect(readGenerationCache(repo, KEY)).toBeUndefined();
		});

		it("misses for a key that is not a SHA-256 digest", () => {
			expect.assertions(1);

			expect(readGenerationCache(repo, "../../kiln")).toBeUndefined();
		});
	});

	describe(writeGenerationCache, () => {
		it("replaces the entry stored under the key", () => {
			expect.assertions(1);

			const replacement = { files: [markedFile("notes/author.md", "# Author\n")], ownedRoots: ["notes"] };

			writeGenerationCache(repo, KEY, desiredState());
			writeGenerationCache(repo, KEY, replacement);

			expect(readGenerationCache(repo, KEY)).toStrictEqual(replacement);
		});

		it("does not fail when the entry cannot be written", () => {
			expect.assertions(2);

			writeFiles(repo, { ".kiln": "not a directory\n" });

			expect(() => {
				writeGenerationCache(repo, KEY, desiredState());
			}).not.toThrow();
			expect(fs.readFileSync(path.join(repo, ".kiln"), "utf8")).toBe("not a directory\n");
		});

		it("does not write through a symlinked metadata directory", () => {
			expect.assertions(1);

			fs.mkdirSync(path.join(repo, "elsewhere"));
			fs.symlinkSync(path.join(repo, "elsewhere"), path.join(repo, ".kiln"));

			writeGenerationCache(repo, KEY, desiredState());

			expect(fs.readdirSync(path.join(repo, "elsewhere"))).toStrictEqual([]);
		});
	});
});
