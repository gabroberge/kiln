# @gabroberge/kiln-cli

The `kiln` command.

```
kiln generate                           Bring generated files up to date with the resources
kiln diff                               Show what generate would create, update and delete
kiln seal                               Record the generated files as accepted in kiln.lock
kiln check                              Verify that the working tree matches kiln.lock
kiln resource create <name>             Scaffold a resource file
kiln resource describe [--json]         Show what a resource file may contain with the configured plugins
kiln resource inspect <name> [--json]   Show which schema owns each key of a resource file
kiln resource validate [name] [--json]  Validate one resource file, or all of them
```

`--cwd <path>` sets the directory Kiln starts from. See the [reference](../../docs/reference.md#commands) for what each command does and its exit codes.
