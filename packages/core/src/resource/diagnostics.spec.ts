import { describe, expect, it } from "vitest";

import { compareText } from "../shared/index.ts";
import { formatDiagnostic, ResourceValidationError } from "./diagnostics.ts";

describe("diagnostics", () => {
	describe(formatDiagnostic, () => {
		it("renders the file, the resource and the indented message", () => {
			expect.assertions(1);

			const text = formatDiagnostic({
				file: "resources/book.yaml",
				message: "entity must be a string\nfields must be an object",
				resource: "Book"
			});

			expect(text).toBe(
				[
					"resources/book.yaml",
					'  Resource "Book":',
					"    entity must be a string",
					"    fields must be an object"
				].join("\n")
			);
		});

		it("names the field when the diagnostic has one", () => {
			expect.assertions(1);

			const text = formatDiagnostic({
				field: "title",
				file: "resources/book.yaml",
				message: "type must be a string",
				resource: "Book"
			});

			expect(text).toBe(
				["resources/book.yaml", '  Resource "Book":', '  field "title":', "    type must be a string"].join(
					"\n"
				)
			);
		});
	});

	describe(ResourceValidationError, () => {
		it("carries its diagnostics and joins them in its message", () => {
			expect.assertions(2);

			const diagnostics = [
				{ file: "resources/book.yaml", message: "first", resource: "Book" },
				{ file: "resources/book.yaml", message: "second", resource: "Book" }
			];
			const error = new ResourceValidationError(diagnostics);

			expect(error.diagnostics).toStrictEqual(diagnostics);
			expect(error.message).toBe(diagnostics.map(formatDiagnostic).join("\n\n"));
		});
	});

	describe(compareText, () => {
		it("orders by code unit rather than by locale", () => {
			expect.assertions(1);

			expect(["b", "a", "B", "é", "a"].sort(compareText)).toStrictEqual(["B", "a", "a", "b", "é"]);
		});
	});
});
