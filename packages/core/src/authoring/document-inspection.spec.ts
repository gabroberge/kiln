import { type } from "arktype";
import { describe, expect, it } from "vitest";

import { createGenerator } from "../generator/index.ts";
import type { Plugin } from "../plugin/index.ts";
import { defineResourceSchema } from "../plugin/index.ts";
import { namingPlugin, notesPlugin } from "../testing/plugins.ts";
import { resourceSchema } from "../testing/resources.ts";
import type { AuthoringContract } from "./authoring-contract.ts";
import { describeAuthoring } from "./authoring-contract.ts";
import { inspectDocument } from "./document-inspection.ts";

const CATALOG = defineResourceSchema(
	"fixture.catalog",
	type({
		"+": "ignore",
		"catalog?": type({ kind: "'shelf'", row: "number" }).or({ box: "string", kind: "'archive'" }),
		"enums?": { "[string]": { "+": "ignore", "label?": "string" } },
		fields: { "[string]": { "+": "ignore", "help?": "string" } },
		"labels?": { "[string]": "string" }
	})
);

const catalogPlugin: Plugin = {
	generationIdentity: 1,
	name: "fixture-catalog",
	register(registry): void {
		registry.schema(CATALOG);
	}
};

function contract(): AuthoringContract {
	return describeAuthoring(createGenerator([namingPlugin(), notesPlugin(), catalogPlugin]));
}

describe("document inspection", () => {
	describe(inspectDocument, () => {
		it("attributes each key to the core or to the handle that declares it", () => {
			expect.assertions(1);

			const document = resourceSchema("Book", {
				fields: { title: { help: "Shown on the spine.", required: true, type: "string" } },
				generate: { notes: true },
				summary: "A book."
			});

			expect(inspectDocument(contract(), document)).toStrictEqual({
				registered: [
					{ owner: "core", path: "entity" },
					{ owner: "core", path: "fields" },
					{ owner: "fixture.catalog", path: "fields.title.help" },
					{ owner: "core", path: "fields.title.required" },
					{ owner: "core", path: "fields.title.type" },
					{ owner: "core", path: "generate" },
					{ owner: "fixture.notes", path: "generate.notes" },
					{ owner: "core", path: "identity" },
					{ owner: "core", path: "identity.id" },
					{ owner: "fixture.notes", path: "summary" }
				],
				unregistered: []
			});
		});

		it("reports keys no schema declares, at every depth", () => {
			expect.assertions(1);

			const document = resourceSchema("Book", {
				fields: { title: { helpp: "Typo.", type: "string" } },
				generate: { note: true },
				sumary: "Typo."
			});

			expect(inspectDocument(contract(), document).unregistered).toStrictEqual([
				"fields.title.helpp",
				"generate.note",
				"sumary"
			]);
		});

		it("does not report field and enum names", () => {
			expect.assertions(2);

			const document = resourceSchema("Book", {
				enums: { Genre: { label: "Genre", typeName: "Genre", values: ["novel"] } },
				fields: { genre: { enum: "Genre", type: "enum" } }
			});

			const inspection = inspectDocument(contract(), document);

			expect(inspection.unregistered).toStrictEqual([]);
			expect(inspection.registered.map((key) => key.path)).toStrictEqual([
				"entity",
				"enums",
				"enums.Genre.label",
				"enums.Genre.typeName",
				"enums.Genre.values",
				"fields",
				"fields.genre.enum",
				"fields.genre.type",
				"generate",
				"identity",
				"identity.id"
			]);
		});

		it("does not report the keys of a map of scalars a schema declares", () => {
			expect.assertions(1);

			const document = resourceSchema("Book", { labels: { en: "Book", fr: "Livre" } });

			expect(inspectDocument(contract(), document).unregistered).toStrictEqual([]);
		});

		it("accepts the keys of any branch of a union", () => {
			expect.assertions(2);

			const shelved = resourceSchema("Book", { catalog: { kind: "shelf", row: 3 } });
			const mistyped = resourceSchema("Book", { catalog: { box: "B-12", kind: "archive", rowe: 3 } });

			expect(inspectDocument(contract(), shelved).unregistered).toStrictEqual([]);
			expect(inspectDocument(contract(), mistyped).unregistered).toStrictEqual(["catalog.rowe"]);
		});

		it("reports the keys of a plugin that is not composed", () => {
			expect.assertions(1);

			const core = describeAuthoring(createGenerator([]));
			const document = resourceSchema("Book", { generate: { notes: true }, summary: "A book." });

			expect(inspectDocument(core, document).unregistered).toStrictEqual(["generate.notes", "summary"]);
		});

		it("does not judge values", () => {
			expect.assertions(1);

			const document = { entity: 12, fields: "none", generate: { notes: "yes" } };

			expect(inspectDocument(contract(), document)).toStrictEqual({
				registered: [
					{ owner: "core", path: "entity" },
					{ owner: "core", path: "fields" },
					{ owner: "core", path: "generate" },
					{ owner: "fixture.notes", path: "generate.notes" }
				],
				unregistered: []
			});
		});

		it.each([undefined, "entity: Book", ["entity"]])(
			"finds no key in a document that is not a map: %j",
			(document) => {
				expect.assertions(1);

				expect(inspectDocument(contract(), document)).toStrictEqual({ registered: [], unregistered: [] });
			}
		);
	});
});
