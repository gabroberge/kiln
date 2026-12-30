import { describe, expect, it } from "vitest";

import { GENERATED_CODE_MARKER, hasOwnershipMarker } from "./ownership-marker.ts";

describe("ownership-marker", () => {
	describe(hasOwnershipMarker, () => {
		it.each([
			["a bare line", GENERATED_CODE_MARKER],
			["a line comment", `// ${GENERATED_CODE_MARKER}`],
			["a hash comment", `# ${GENERATED_CODE_MARKER}`],
			["a double-dash comment", `-- ${GENERATED_CODE_MARKER}`],
			["a block comment", `/* ${GENERATED_CODE_MARKER} */`],
			["a documentation comment line", `/**\n * ${GENERATED_CODE_MARKER}\n */`],
			["a markup comment", `<!-- ${GENERATED_CODE_MARKER} -->`],
			["an indented comment", `\t\t// ${GENERATED_CODE_MARKER}  `],
			["a later line with CRLF endings", `export {};\r\n// ${GENERATED_CODE_MARKER}\r\n`]
		])("detects the marker in %s", (_label, contents) => {
			expect.assertions(1);

			expect(hasOwnershipMarker(contents)).toBe(true);
		});

		it.each([
			["an empty file", ""],
			["a sentence that mentions the marker", `// This file has no ${GENERATED_CODE_MARKER} line of its own`],
			["a string literal", `const marker = "${GENERATED_CODE_MARKER}";`],
			["text after the marker", `// ${GENERATED_CODE_MARKER} (really)`],
			["another casing", `// ${GENERATED_CODE_MARKER.toLowerCase()}`]
		])("does not detect the marker in %s", (_label, contents) => {
			expect.assertions(1);

			expect(hasOwnershipMarker(contents)).toBe(false);
		});
	});
});
