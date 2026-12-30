import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { assertSha256Hex, checksumFile, isSha256Hex, sha256 } from "./checksum.ts";

const EMPTY_DIGEST = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const ABC_DIGEST = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

describe("checksum", () => {
	describe(sha256, () => {
		it("hashes text", () => {
			expect.assertions(1);

			expect(sha256("abc")).toBe(ABC_DIGEST);
		});

		it("hashes bytes the same way as the text they encode", () => {
			expect.assertions(1);

			expect(sha256(Buffer.from("abc", "utf8"))).toBe(ABC_DIGEST);
		});
	});

	describe(checksumFile, () => {
		let directory: string;

		beforeEach(() => {
			directory = fs.mkdtempSync(path.join(os.tmpdir(), "kiln-checksum-"));
		});

		afterEach(() => {
			fs.rmSync(directory, { force: true, recursive: true });
		});

		it("hashes the bytes on disk", () => {
			expect.assertions(1);

			const file = path.join(directory, "empty.txt");
			fs.writeFileSync(file, "");

			expect(checksumFile(file)).toBe(EMPTY_DIGEST);
		});
	});

	describe(isSha256Hex, () => {
		it.each([
			[EMPTY_DIGEST, true],
			[EMPTY_DIGEST.toUpperCase(), false],
			[EMPTY_DIGEST.slice(1), false],
			[`${EMPTY_DIGEST}0`, false],
			["", false]
		])("answers for %j", (value, expected) => {
			expect.assertions(1);

			expect(isSha256Hex(value)).toBe(expected);
		});
	});

	describe(assertSha256Hex, () => {
		it("returns a well-formed digest", () => {
			expect.assertions(1);

			expect(assertSha256Hex(ABC_DIGEST, "kiln.lock")).toBe(ABC_DIGEST);
		});

		it("names the origin of a malformed digest", () => {
			expect.assertions(1);

			expect(() => assertSha256Hex("abc", "kiln.lock: generationFingerprint")).toThrow(
				"kiln.lock: generationFingerprint: expected a SHA-256 hex digest"
			);
		});
	});
});
