import type { Command } from "commander";

import type { CommandHandler } from "../../shared/index.ts";
import { bindAction, withCwd } from "../../shared/index.ts";
import { checkHandler, diffHandler, generateHandler, sealHandler } from "./handlers.ts";

const COMMANDS: readonly (readonly [name: string, description: string, handler: CommandHandler])[] = [
	["generate", "Bring generated files up to date with the resources", generateHandler],
	["diff", "Show what generate would create, update and delete", diffHandler],
	["seal", "Record the generated files as accepted in kiln.lock", sealHandler],
	["check", "Verify that the working tree matches kiln.lock", checkHandler]
];

/** Registers the generation lifecycle commands on the root program. */
export function registerGenerationCommands(program: Command): void {
	for (const [name, description, handler] of COMMANDS) {
		program.command(name).description(description).allowExcessArguments(false).action(bindAction(handler, withCwd));
	}
}
