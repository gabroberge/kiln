import Handlebars from "handlebars";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

import { sha256 } from "./checksum.ts";
import { compareText } from "./text-order.ts";

export interface TemplateChecksum {
	checksum: string;
	id: string;
}

export interface TemplateRegistry {
	freeze(): Templates;
	register(id: string, spec: TemplateSpec): void;
	/** Replaces a registered template. A template can be replaced only once. */
	replace(id: string, spec: TemplateSpec): void;
}

/** The frozen templates of a generator. */
export interface Templates {
	/** Checksum of each template source as it was compiled, in id order. */
	checksums(): TemplateChecksum[];
	ids(): string[];
	/** Renders the template as authored: nothing is escaped and whitespace is significant. */
	render(id: string, data: object): string;
}

export interface TemplateSpec {
	/** Absolute path of a Handlebars source file. */
	file: string;
}

interface CompiledTemplate {
	checksum: string;
	render: Handlebars.TemplateDelegate;
	replaced: boolean;
}

/**
 * Templates are compiled when registered, in a Handlebars environment of their own. A template
 * that refers to a value missing from its data fails instead of rendering an empty string.
 */
export function createTemplateRegistry(): TemplateRegistry {
	const environment = Handlebars.create();
	const templates = new Map<string, CompiledTemplate>();
	let frozen = false;

	function assertWritable(): void {
		if (frozen) {
			throw new Error("Templates are frozen");
		}
	}

	function compile(spec: TemplateSpec, replaced: boolean): CompiledTemplate {
		const source = fs.readFileSync(spec.file, "utf8");

		return {
			checksum: sha256(source),
			render: environment.compile(source, { noEscape: true, strict: true }),
			replaced
		};
	}

	function ids(): string[] {
		return [...templates.keys()].sort(compareText);
	}

	return {
		freeze(): Templates {
			assertWritable();

			frozen = true;

			return Object.freeze({
				checksums: () => ids().map((id) => ({ checksum: templates.get(id)?.checksum ?? "", id })),
				ids,
				render(id: string, data: object): string {
					const template = templates.get(id);

					if (template === undefined) {
						throw new Error(`No template registered for "${id}"`);
					}

					return template.render(data);
				}
			});
		},
		register(id, spec): void {
			assertWritable();

			if (templates.has(id)) {
				throw new Error(`Template "${id}" is already registered`);
			}

			templates.set(id, compile(spec, false));
		},
		replace(id, spec): void {
			assertWritable();

			const existing = templates.get(id);

			if (existing === undefined) {
				throw new Error(`Cannot replace unregistered template "${id}"`);
			}

			if (existing.replaced) {
				throw new Error(`Template "${id}" was already replaced`);
			}

			templates.set(id, compile(spec, true));
		}
	};
}

/** Resolves a template file next to the module that registers it: `templateFile(import.meta.url, "./book.hbs")`. */
export function templateFile(moduleUrl: string, relativePath: string): TemplateSpec {
	return { file: fileURLToPath(new URL(relativePath, moduleUrl)) };
}
