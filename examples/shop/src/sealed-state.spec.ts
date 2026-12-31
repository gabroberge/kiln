import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

const EXAMPLE_ROOT = path.resolve(import.meta.dirname, "..");
const CLI_PACKAGE = path.dirname(createRequire(import.meta.url).resolve("@gabroberge/kiln-cli/package.json"));

describe("shop example", () => {
	it("matches its sealed state", () => {
		expect.assertions(1);

		const check = spawnSync(process.execPath, [path.join(CLI_PACKAGE, "dist/cli.mjs"), "check"], {
			cwd: EXAMPLE_ROOT,
			encoding: "utf8"
		});

		expect(check.stdout + check.stderr).toBe("Check passed: the working tree matches kiln.lock.\n");
	});
});
