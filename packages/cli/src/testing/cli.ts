import { vi } from "vitest";

import { run } from "../program.ts";

export interface CliRun {
	exitCode: number;
	stderr: string;
	stdout: string;
}

/** Runs the program in-process with `args` and returns what it wrote and the exit code it set. */
export async function runCli(args: readonly string[]): Promise<CliRun> {
	const output = { stderr: "", stdout: "" };

	const stdout = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
		output.stdout += String(chunk);

		return true;
	});

	const stderr = vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
		output.stderr += String(chunk);

		return true;
	});

	try {
		await run(["node", "kiln", ...args]);

		return { ...output, exitCode: Number(process.exitCode ?? 0) };
	} finally {
		stdout.mockRestore();
		stderr.mockRestore();
		process.exitCode = 0;
	}
}
