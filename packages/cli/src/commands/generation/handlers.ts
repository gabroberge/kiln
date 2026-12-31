import {
	check,
	diff,
	formatCheckResult,
	formatDiffResult,
	formatGenerateResult,
	formatSealResult,
	generate,
	loadPlanInput,
	seal
} from "@gabroberge/kiln-core/engine";

import type { CliCommandOptions, CliCommandResult } from "../../shared/index.ts";

/** Exits with 1 when the working tree is not what was sealed, so that it can gate a pipeline. */
export async function checkHandler(options: CliCommandOptions): Promise<CliCommandResult> {
	const result = check(await loadPlanInput(options.cwd));
	let exitCode: CliCommandResult["exitCode"] = 1;

	if (result.ok) {
		exitCode = 0;
	}

	return { exitCode, stdout: formatCheckResult(result) };
}

/** A preview: pending changes are its output, not a failure. */
export async function diffHandler(options: CliCommandOptions): Promise<CliCommandResult> {
	return { exitCode: 0, stdout: formatDiffResult(diff(await loadPlanInput(options.cwd))) };
}

export async function generateHandler(options: CliCommandOptions): Promise<CliCommandResult> {
	return { exitCode: 0, stdout: formatGenerateResult(generate(await loadPlanInput(options.cwd))) };
}

export async function sealHandler(options: CliCommandOptions): Promise<CliCommandResult> {
	return { exitCode: 0, stdout: formatSealResult(seal(await loadPlanInput(options.cwd))) };
}
