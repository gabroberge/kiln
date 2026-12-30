import fs from "node:fs";
import path from "node:path";
import { stringify } from "yaml";

import { describeAuthoring } from "./authoring-contract.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { formatDiagnostic, ResourceValidationError } from "./diagnostics.ts";
import type { DocumentInspection } from "./document-inspection.ts";
import { inspectDocument } from "./document-inspection.ts";
import type { Generator } from "./generator.ts";
import { describeSymlink, ensureRepoDirectory, inspectRepoPath } from "./path-inspection.ts";
import { toRepoPath } from "./repo-path.ts";
import type { ResourceFile } from "./resource-discovery.ts";
import { readResourceFiles } from "./resource-discovery.ts";
import { parseResourceName } from "./resource-name.ts";
import { parseResourceSchema } from "./resource-schema.ts";
import { normalizeResource } from "./resource.ts";

export interface AuthoringInput {
	generator: Generator;
	repoRoot: string;
	/** Directory holding the resource files, absolute or relative to the repository root. */
	schemasDirectory: string;
}

export interface CreatedResource {
	entity: string;
	/** Repository-relative path of the new file. */
	relativePath: string;
}

export interface ResourceInspection extends DocumentInspection {
	file: string;
	resource: string;
}

/** The outcome of validating one resource file. */
export interface ResourceReport extends ResourceInspection {
	diagnostics: readonly Diagnostic[];
	status: ResourceStatus;
}

/**
 * - `valid`: passes validation and every key is registered.
 * - `unregistered`: passes validation, but has keys no schema declares.
 * - `invalid`: fails validation, or is not YAML.
 */
export type ResourceStatus = "invalid" | "unregistered" | "valid";

const UNKNOWN_RESOURCE = "(unknown)";

/**
 * Scaffolds a resource file for `name`. Nothing is overwritten: an existing file, an entity
 * already declared in another file and a destination behind a symlink are refused. The scaffold
 * is validated before it is written.
 */
export function createResource(input: AuthoringInput, name: string): CreatedResource {
	const { entity, fileName } = parseResourceName(name);
	const directory = toRepoPath(input.repoRoot, input.schemasDirectory);
	const relativePath = `${directory}/${fileName}`;
	const inspection = inspectRepoPath(input.repoRoot, relativePath);

	if (inspection.status === "symlink") {
		throw new Error(`Cannot create resource: ${describeSymlink(relativePath, inspection.at)}`);
	}

	if (inspection.status !== "missing") {
		throw new Error(`Cannot create resource: ${relativePath} already exists`);
	}

	const existing = readResourceFiles(input.repoRoot, directory).find((file) => entityOf(file) === entity);

	if (existing !== undefined) {
		throw new Error(`Cannot create resource: entity "${entity}" is already declared in ${existing.sourceFile}`);
	}

	const scaffold = { entity, fields: {}, generate: {}, identity: { id: true } };

	validate(input.generator, scaffold, relativePath);
	ensureRepoDirectory(input.repoRoot, directory);
	fs.writeFileSync(path.join(input.repoRoot, relativePath), stringify(scaffold), { flag: "wx" });

	return { entity, relativePath };
}

export function formatResourceReports(reports: readonly ResourceReport[]): string {
	return `${reports.map(formatResourceReport).join("\n")}\n`;
}

/** Classifies the keys of the resource `name` designates. Values are not validated. */
export function inspectResource(input: AuthoringInput, name: string): ResourceInspection {
	const file = findResourceFile(input, name);

	if ("error" in file) {
		throw new Error(`${file.sourceFile}: ${file.error}`);
	}

	return {
		file: file.sourceFile,
		resource: entityOf(file) ?? UNKNOWN_RESOURCE,
		...inspectDocument(describeAuthoring(input.generator), file.raw)
	};
}

/**
 * Runs the validation a generation would run, on the resource `name` designates or on every
 * resource file. Each file gets its own report: one that is not YAML or does not validate never
 * hides the others. Nothing is derived, emitted or written.
 */
export function validateResources(input: AuthoringInput, name?: string): ResourceReport[] {
	const contract = describeAuthoring(input.generator);
	let files = readResourceFiles(input.repoRoot, input.schemasDirectory);

	if (name !== undefined) {
		files = [findResourceFile(input, name)];
	}

	return files.map((file) => {
		if ("error" in file) {
			const diagnostic = { file: file.sourceFile, message: file.error, resource: UNKNOWN_RESOURCE };

			return reportOn(file, [diagnostic], { registered: [], unregistered: [] });
		}

		const diagnostics = validationDiagnostics(input.generator, file.raw, file.sourceFile);

		return reportOn(file, diagnostics, inspectDocument(contract, file.raw));
	});
}

function entityOf(file: ResourceFile): string | undefined {
	if ("raw" in file && typeof file.raw === "object" && file.raw !== null && "entity" in file.raw) {
		const { entity } = file.raw;

		if (typeof entity === "string" && entity !== "") {
			return entity;
		}
	}

	return undefined;
}

/** A name designates the resource that declares that entity, or else the file of that name. */
function findResourceFile(input: AuthoringInput, name: string): ResourceFile {
	const { entity, fileName } = parseResourceName(name);
	const files = readResourceFiles(input.repoRoot, input.schemasDirectory);
	const declaring = files.filter((file) => entityOf(file) === entity);

	if (declaring.length > 1) {
		const sources = declaring.map((file) => file.sourceFile).join(", ");

		throw new Error(`Resource entity "${entity}" is declared in several files: ${sources}`);
	}

	const stem = path.parse(fileName).name;
	const found = declaring[0] ?? files.find((file) => path.parse(file.sourceFile).name === stem);

	if (found === undefined) {
		throw new Error(`Resource "${name}" was not found in ${toRepoPath(input.repoRoot, input.schemasDirectory)}`);
	}

	return found;
}

function formatResourceReport(report: ResourceReport): string {
	const lines = [`${report.status}  ${report.file}`];

	for (const diagnostic of report.diagnostics) {
		lines.push("", indent(formatDiagnostic(diagnostic)));
	}

	for (const key of report.unregistered) {
		lines.push(`  unregistered key: ${key}`);
	}

	return lines.join("\n");
}

function indent(text: string): string {
	return text
		.split("\n")
		.map((line) => `  ${line}`)
		.join("\n");
}

function reportOn(
	file: ResourceFile,
	diagnostics: readonly Diagnostic[],
	inspection: DocumentInspection
): ResourceReport {
	let status: ResourceStatus = "valid";

	if (diagnostics.length > 0) {
		status = "invalid";
	} else if (inspection.unregistered.length > 0) {
		status = "unregistered";
	}

	return {
		diagnostics,
		file: file.sourceFile,
		resource: entityOf(file) ?? UNKNOWN_RESOURCE,
		status,
		...inspection
	};
}

function validate(generator: Generator, raw: unknown, sourceFile: string): void {
	generator.validate(normalizeResource(parseResourceSchema(raw, sourceFile), sourceFile));
}

function validationDiagnostics(generator: Generator, raw: unknown, sourceFile: string): readonly Diagnostic[] {
	try {
		validate(generator, raw, sourceFile);
	} catch (error) {
		if (error instanceof ResourceValidationError) {
			return error.diagnostics;
		}

		throw error;
	}

	return [];
}
