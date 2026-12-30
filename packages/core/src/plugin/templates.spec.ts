import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { sha256 } from "../shared/index.ts";
import { createTemporaryDirectory, removeTemporaryDirectory, writeFiles } from "../testing/temporary-directory.ts";
import type { TemplateSpec } from "./templates.ts";
import { createTemplateRegistry, templateFile } from "./templates.ts";

const HEADING = "# {{title}}\n{{#each tags}}- {{this}}\n{{/each}}";
const PLAIN = "{{title}} <b>&</b>\n";

describe("templates", () => {
	let directory: string;

	function template(name: string): TemplateSpec {
		return { file: path.join(directory, name) };
	}

	beforeEach(() => {
		directory = createTemporaryDirectory();

		writeFiles(directory, { "heading.hbs": HEADING, "plain.hbs": PLAIN });
	});

	afterEach(() => {
		removeTemporaryDirectory(directory);
	});

	describe(templateFile, () => {
		it("resolves a file next to the module that registers it", () => {
			expect.assertions(1);

			const moduleUrl = pathToFileURL(path.join(directory, "plugin.ts")).href;

			expect(templateFile(moduleUrl, "./heading.hbs")).toStrictEqual({
				file: path.join(directory, "heading.hbs")
			});
		});
	});

	describe(createTemplateRegistry, () => {
		it("renders the template with its data, keeping whitespace", () => {
			expect.assertions(1);

			const registry = createTemplateRegistry();

			registry.register("heading", template("heading.hbs"));

			expect(registry.freeze().render("heading", { tags: ["a", "b"], title: "Books" })).toBe(
				"# Books\n- a\n- b\n"
			);
		});

		it("does not escape values", () => {
			expect.assertions(1);

			const registry = createTemplateRegistry();

			registry.register("plain", template("plain.hbs"));

			expect(registry.freeze().render("plain", { title: "<Map<K, V>>" })).toBe("<Map<K, V>> <b>&</b>\n");
		});

		it("fails when the template refers to a value missing from its data", () => {
			expect.assertions(1);

			const registry = createTemplateRegistry();

			registry.register("plain", template("plain.hbs"));

			expect(() => registry.freeze().render("plain", {})).toThrow('"title" not defined');
		});

		it("fails to render a template nobody registered", () => {
			expect.assertions(1);

			expect(() => createTemplateRegistry().freeze().render("heading", {})).toThrow(
				'No template registered for "heading"'
			);
		});

		it("fails to register a file that does not exist", () => {
			expect.assertions(1);

			expect(() => {
				createTemplateRegistry().register("missing", template("missing.hbs"));
			}).toThrow("ENOENT");
		});

		it("reports the checksum of each source in id order", () => {
			expect.assertions(2);

			const registry = createTemplateRegistry();

			registry.register("plain", template("plain.hbs"));
			registry.register("heading", template("heading.hbs"));

			const templates = registry.freeze();

			expect(templates.ids()).toStrictEqual(["heading", "plain"]);
			expect(templates.checksums()).toStrictEqual([
				{ checksum: sha256(HEADING), id: "heading" },
				{ checksum: sha256(PLAIN), id: "plain" }
			]);
		});

		it("refuses a second registration under the same id", () => {
			expect.assertions(1);

			const registry = createTemplateRegistry();

			registry.register("heading", template("heading.hbs"));

			expect(() => {
				registry.register("heading", template("plain.hbs"));
			}).toThrow('Template "heading" is already registered');
		});

		describe("replacement", () => {
			it("substitutes the source and its checksum once", () => {
				expect.assertions(2);

				const registry = createTemplateRegistry();

				registry.register("heading", template("heading.hbs"));
				registry.replace("heading", template("plain.hbs"));

				const templates = registry.freeze();

				expect(templates.render("heading", { title: "Books" })).toBe("Books <b>&</b>\n");
				expect(templates.checksums()).toStrictEqual([{ checksum: sha256(PLAIN), id: "heading" }]);
			});

			it("refuses a second replacement", () => {
				expect.assertions(1);

				const registry = createTemplateRegistry();

				registry.register("heading", template("heading.hbs"));
				registry.replace("heading", template("plain.hbs"));

				expect(() => {
					registry.replace("heading", template("heading.hbs"));
				}).toThrow('Template "heading" was already replaced');
			});

			it("refuses to replace a template nobody registered", () => {
				expect.assertions(1);

				expect(() => {
					createTemplateRegistry().replace("heading", template("plain.hbs"));
				}).toThrow('Cannot replace unregistered template "heading"');
			});
		});

		it("refuses writes after freeze", () => {
			expect.assertions(2);

			const registry = createTemplateRegistry();

			registry.freeze();

			expect(() => {
				registry.register("heading", template("heading.hbs"));
			}).toThrow("Templates are frozen");
			expect(() => registry.freeze()).toThrow("Templates are frozen");
		});
	});
});
