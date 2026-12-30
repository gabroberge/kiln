import { describe, expect, it } from "vitest";

import {
	assertWithinOwnedRoots,
	canonicalRepoPath,
	canonicalRepoPathFrom,
	canonicalRepoPathList,
	isWithinOwnedRoots,
	toRepoPath
} from "./repo-path.ts";

const REPO = "/work/project";

describe("repo-path", () => {
	describe(canonicalRepoPath, () => {
		it.each([
			["src/generated/book.ts", "src/generated/book.ts"],
			["./src//generated/./book.ts", "src/generated/book.ts"],
			["src/models/../generated/book.ts", "src/generated/book.ts"],
			[String.raw`src\generated\book.ts`, "src/generated/book.ts"]
		])("normalizes %s", (input, expected) => {
			expect.assertions(1);

			expect(canonicalRepoPath(REPO, input)).toBe(expected);
		});

		it("rejects an empty path", () => {
			expect.assertions(1);

			expect(() => canonicalRepoPath(REPO, "")).toThrow("Generated path must be a non-empty relative path");
		});

		it.each(["/etc/passwd", String.raw`C:\temp\book.ts`, String.raw`\\server\share\book.ts`])(
			"rejects the absolute path %s",
			(input) => {
				expect.assertions(1);

				expect(() => canonicalRepoPath(REPO, input)).toThrow("must be relative to the repository root");
			}
		);

		it.each(["..", "../sibling/book.ts", "src/../../book.ts", ".", "src/.."])(
			"rejects %s, which leaves the repository",
			(input) => {
				expect.assertions(1);

				expect(() => canonicalRepoPath(REPO, input)).toThrow("escapes the repository root");
			}
		);
	});

	describe(canonicalRepoPathFrom, () => {
		it("prefixes the failure with the origin of the value", () => {
			expect.assertions(1);

			expect(() => canonicalRepoPathFrom(REPO, "../out", "kiln.lock: ownedRoots")).toThrow(
				'kiln.lock: ownedRoots: Generated path "../out" escapes the repository root'
			);
		});
	});

	describe(canonicalRepoPathList, () => {
		it("sorts by code unit and collapses duplicates", () => {
			expect.assertions(1);

			const paths = ["src/b", "src/Z", "./src/b", "src/a"];

			expect(canonicalRepoPathList(REPO, paths, "fixture", "collapse")).toStrictEqual([
				"src/Z",
				"src/a",
				"src/b"
			]);
		});

		it("rejects duplicates when asked to", () => {
			expect.assertions(1);

			expect(() => canonicalRepoPathList(REPO, ["src/a", "src/./a"], "fixture", "reject")).toThrow(
				'fixture: duplicate path "src/a"'
			);
		});
	});

	describe(toRepoPath, () => {
		it("makes an absolute path inside the repository relative", () => {
			expect.assertions(1);

			expect(toRepoPath(REPO, "/work/project/docs/api")).toBe("docs/api");
		});

		it("canonicalizes a relative path", () => {
			expect.assertions(1);

			expect(toRepoPath(REPO, "docs/./api")).toBe("docs/api");
		});

		it("rejects an absolute path outside the repository", () => {
			expect.assertions(1);

			expect(() => toRepoPath(REPO, "/work/other/docs")).toThrow("escapes the repository root");
		});
	});

	describe(isWithinOwnedRoots, () => {
		it.each([
			["src/generated/book.ts", true],
			["src/generated", true],
			["src/generated-extra/book.ts", false],
			["src/book.ts", false]
		])("answers for %s", (relativePath, expected) => {
			expect.assertions(1);

			expect(isWithinOwnedRoots(relativePath, ["src/generated"])).toBe(expected);
		});
	});

	describe(assertWithinOwnedRoots, () => {
		it("names the first path outside every owned root", () => {
			expect.assertions(1);

			expect(() => {
				assertWithinOwnedRoots(["docs/api/book.md", "src/book.ts"], ["docs/api"], "Generated path");
			}).toThrow('Generated path "src/book.ts" is outside Kiln-owned output roots');
		});

		it("accepts paths inside an owned root", () => {
			expect.assertions(1);

			expect(() => {
				assertWithinOwnedRoots(["docs/api/book.md"], ["docs/api"], "Generated path");
			}).not.toThrow();
		});
	});
});
