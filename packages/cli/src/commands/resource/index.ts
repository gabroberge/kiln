import type { Command } from "commander";

import { bindAction, withCwd, writeCliResult } from "../../shared/index.ts";
import { createHandler, describeHandler, inspectHandler, validateHandler } from "./handlers.ts";

interface JsonFlag {
	json?: boolean;
}

interface OptionalName {
	name?: string;
}

const JSON_OPTION = ["--json", "print the result as JSON"] as const;

/** Registers the `resource` command group and returns its nested `Command`. */
export function registerResourceCommands(program: Command): Command {
	const resource = program
		.command("resource")
		.description("Author resource schema files")
		.allowExcessArguments(false);

	resource.action((_, command: Command) => {
		writeCliResult({ exitCode: 1, stdout: command.helpInformation() });
	});

	resource
		.command("create <name>")
		.description("Scaffold a resource file")
		.allowExcessArguments(false)
		.action(bindAction(createHandler, (command, name) => ({ ...withCwd(command), name: String(name) })));

	resource
		.command("describe")
		.description("Show what a resource file may contain with the configured plugins")
		.option(...JSON_OPTION)
		.allowExcessArguments(false)
		.action(bindAction(describeHandler, (command) => ({ ...withCwd(command), json: wantsJson(command) })));

	resource
		.command("inspect <name>")
		.description("Show which schema owns each key of a resource file")
		.option(...JSON_OPTION)
		.allowExcessArguments(false)
		.action(
			bindAction(inspectHandler, (command, name) => ({
				...withCwd(command),
				json: wantsJson(command),
				name: String(name)
			}))
		);

	resource
		.command("validate [name]")
		.description("Validate one resource file, or all of them")
		.option(...JSON_OPTION)
		.allowExcessArguments(false)
		.action(
			bindAction(validateHandler, (command, name) => ({
				...withCwd(command),
				json: wantsJson(command),
				...nameOption(name)
			}))
		);

	return resource;
}

function nameOption(name: unknown): OptionalName {
	if (typeof name === "string") {
		return { name };
	}

	return {};
}

function wantsJson(command: Command): boolean {
	return command.opts<JsonFlag>().json === true;
}
