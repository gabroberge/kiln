import type { AuthoringInput } from "@gabroberge/kiln-core/engine";
import {
	createGenerator,
	createResource,
	describeAuthoring,
	formatResourceReports,
	inspectResource,
	loadProject,
	validateResources
} from "@gabroberge/kiln-core/engine";

import type { CliCommandOptions, CliCommandResult } from "../../shared/index.ts";
import { formatAuthoringContract, formatResourceInspection } from "./format.ts";

export interface NamedResourceOptions extends CliCommandOptions {
	name: string;
}

export interface ReportOptions extends CliCommandOptions {
	json: boolean;
}

export async function createHandler(options: NamedResourceOptions): Promise<CliCommandResult> {
	const created = createResource(await loadAuthoringInput(options.cwd), options.name);

	return { exitCode: 0, stdout: `Created ${created.relativePath} (entity ${created.entity})` };
}

export async function describeHandler(options: ReportOptions): Promise<CliCommandResult> {
	const { generator } = await loadAuthoringInput(options.cwd);
	const contract = describeAuthoring(generator);

	return { exitCode: 0, stdout: render(options, contract, formatAuthoringContract(contract)) };
}

export async function inspectHandler(options: NamedResourceOptions & ReportOptions): Promise<CliCommandResult> {
	const inspection = inspectResource(await loadAuthoringInput(options.cwd), options.name);

	return { exitCode: 0, stdout: render(options, inspection, formatResourceInspection(inspection)) };
}

/** Exits with 1 unless every reported resource is valid: unregistered keys fail too. */
export async function validateHandler(
	options: Partial<NamedResourceOptions> & ReportOptions
): Promise<CliCommandResult> {
	const reports = validateResources(await loadAuthoringInput(options.cwd), options.name);
	let exitCode: CliCommandResult["exitCode"] = 0;

	if (reports.some((report) => report.status !== "valid")) {
		exitCode = 1;
	}

	return { exitCode, stdout: render(options, reports, formatResourceReports(reports)) };
}

async function loadAuthoringInput(cwd: string): Promise<AuthoringInput> {
	const { config, repoRoot } = await loadProject(cwd);

	return { generator: createGenerator(config.plugins), repoRoot, schemasDirectory: config.schemas };
}

function render(options: ReportOptions, value: unknown, text: string): string {
	if (options.json) {
		return JSON.stringify(value, undefined, 2);
	}

	return text;
}
