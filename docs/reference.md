# Reference

## Configuration

`kiln.config.mts` marks the root of a project. Kiln looks for it in the starting directory, then in each parent. Its default export is the configuration:

| Key       | Meaning                                                       |
| --------- | ------------------------------------------------------------- |
| `plugins` | The plugins, in composition order                             |
| `schemas` | Directory of the resource files, relative to the project root |
| `srcRoot` | Source root handed to plugins, relative to the project root   |

No other key is accepted. `defineKilnConfig` from `@gabroberge/kiln-core` checks the value where it is written.

## Resource files

One YAML file (`.yaml` or `.yml`) per resource, directly in the `schemas` directory; subdirectories are not read. The core vocabulary:

| Key             | Required | Meaning                                       |
| --------------- | -------- | --------------------------------------------- |
| `entity`        | yes      | Name of the resource, unique in the project   |
| `identity.id`   | yes      | Whether the resource has a primary identifier |
| `fields`        | yes      | Map of field name to field                    |
| `generate`      | yes      | Map of plugin-owned flags; may be empty       |
| `enums`         | no       | Map of enum name to `{ typeName, values }`    |
| `schemaVersion` | no       | `1`                                           |

A field:

| Key        | Required | Meaning                                                                           |
| ---------- | -------- | --------------------------------------------------------------------------------- |
| `type`     | yes      | `string`, `integer`, `number`, `boolean`, `datetime` or `enum`                    |
| `enum`     | no       | Name of an entry of `enums`; used when `type` is `enum`                           |
| `required` | no       | Whether a value must be provided when the resource is created                     |
| `nullable` | no       | Whether null is an accepted value                                                 |
| `default`  | no       | A string, number or boolean                                                       |
| `validate` | no       | List of constraints: a name, or a single-key map giving the name and its argument |

The constraints a `validate` list may name are the ones the configured plugins define; the core defines none. Every other key belongs to a plugin. What the configured plugins accept is shown by `kiln resource describe`. A key that no schema declares does not stop generation, but `kiln resource validate` reports it.

## Commands

`--cwd <path>` is accepted before any command and sets the directory Kiln starts from. Every command exits with 1 on an error, with one message on the standard error output.

### `kiln generate`

Brings the generated files up to date: creates, updates and deletes what reconciliation calls for. Nothing is written when a resource is invalid or when a destination cannot be written safely.

### `kiln diff`

Shows what `generate` would do, without touching the generated files, the receipt or `kiln.lock`. Exits with 0 whether or not there are changes.

### `kiln seal`

Records the generated files as accepted in `kiln.lock`, with the checksum of each file as it is on disk. It is refused when:

- no generation was applied for the current resources and plugins, or the last one was interrupted
- a generated file is missing, is not a regular file, or lost its ownership marker
- a file under an owned root carries the ownership marker but is not part of the generation

### `kiln check`

Verifies the working tree against `kiln.lock` without writing anything. Exits with 0 when there is nothing to report and with 1 otherwise. The findings:

| Finding               | Message                                                     |
| --------------------- | ----------------------------------------------------------- |
| `not-sealed`          | nothing is sealed yet: kiln.lock is missing                 |
| `intent-changed`      | resources, plugins or templates changed since the last seal |
| `owned-roots-changed` | owned output roots changed since the last seal              |
| `unsealed-artifact`   | generated artifact is not sealed                            |
| `obsolete-artifact`   | sealed artifact is no longer generated                      |
| `missing-file`        | sealed file is missing                                      |
| `modified-file`       | sealed file was modified                                    |
| `unmarked-file`       | sealed file no longer carries the ownership marker          |
| `not-a-file`          | sealed path is not a regular file                           |
| `leftover-file`       | generated file that is no longer part of the generation     |

### `kiln resource create <name>`

Creates a resource file with the required keys. The name may be written in any common casing: `LibraryCard`, `libraryCard`, `library-card` and `library_card` all create `library-card.yaml` for the entity `LibraryCard`. An existing file is never overwritten.

### `kiln resource describe [--json]`

Lists the keys a resource file may contain with the configured plugins: the core vocabulary, each schema extension, the semantic constraints and the field constraints, each with the field types it applies to and the argument it takes. With `--json`, prints the schemas as JSON Schema.

### `kiln resource inspect <name> [--json]`

Shows which schema owns each key of a resource file, and the keys no schema declares.

### `kiln resource validate [name] [--json]`

Validates one resource file, or all of them. Each file is reported as `valid`, `unregistered` (it has keys no schema declares) or `invalid`. Exits with 1 unless every file is `valid`.

Checks across resources always read every file, and run only once each file is valid on its own. With a name, the report is limited to that resource.

## Files Kiln writes

| Path                 | Commit it? | Contents                           |
| -------------------- | ---------- | ---------------------------------- |
| `kiln.lock`          | yes        | The sealed state                   |
| `.kiln/pending.json` | no         | The receipt of the last generation |
| `.kiln/cache/`       | no         | Cached desired states              |

Add `.kiln/` to `.gitignore`.

### `kiln.lock`

```json
{
	"artifacts": [
		{
			"checksum": "35518101ea962a0e59f2dae213010f8ecd09b4e67b87d7f5904bcd7ca5d39102",
			"path": "docs/resources/README.md"
		}
	],
	"generationFingerprint": "e19bac09ee429e334c8a44df7ba5089be2a9ce81db64717ba3eeb33184494ae1",
	"ownedRoots": ["docs/resources", "src/generated"],
	"version": 1
}
```

`artifacts` lists every generated file with the SHA-256 of its contents, in path order. `ownedRoots` are the roots the plugins declared when it was sealed. A lockfile Kiln cannot read is an error, never treated as missing.

### `.kiln/pending.json`

Same shape, with artifact paths instead of checksums and a `phase`: `applying` while a generation is writing, `applied` once it has finished. `kiln seal` removes it once the intent it describes is sealed.
