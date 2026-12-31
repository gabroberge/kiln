# Kiln

Kiln generates files from resource definitions. A resource is a YAML document that describes one thing in your project: its fields, their constraints, and whatever else your plugins need to know. Plugins turn the validated resources into files; Kiln decides what to write, what to delete, and what it is allowed to touch.

Kiln itself generates nothing. Its built-in vocabulary describes entities, their fields and their enums; it has no knowledge of a language, a framework or a database, and everything that ends up in a generated file comes from a plugin.

What Kiln takes care of:

- validating every resource before anything is generated
- computing the full set of files in memory, then reconciling it with the working tree
- overwriting and deleting only files that carry its ownership marker, inside directories a plugin declared
- recording the accepted state in `kiln.lock`, so that CI can verify that generated files are up to date and unmodified

## Status

Kiln is under development and is not published to npm yet. To try it, clone this repository:

```sh
bun install
bun run build
```

It requires Node.js 26 or later and Bun.

## Quick start

A Kiln project has a `kiln.config.mts` at its root, which lists the plugins and says where the resource files are. This is the one of the [library example](./examples/library):

```ts
import type { KilnConfig } from "@gabroberge/kiln-core";
import { defineKilnConfig } from "@gabroberge/kiln-core";
import { standardConstraints } from "@gabroberge/kiln-core/constraints";
import { arktypePlugin } from "@gabroberge/kiln-plugin-arktype";

import { cataloguePlugin } from "./src/plugins/catalogue.ts";
import { docsPlugin } from "./src/plugins/docs.ts";
import { layoutPlugin } from "./src/plugins/layout.ts";
import { referencesPlugin } from "./src/plugins/references.ts";
import { typescriptPlugin } from "./src/plugins/typescript.ts";

const config: KilnConfig = defineKilnConfig({
	plugins: [
		standardConstraints(),
		cataloguePlugin(),
		layoutPlugin(),
		referencesPlugin(),
		typescriptPlugin(),
		docsPlugin(),
		arktypePlugin({ directory: "generated/schemas" })
	],
	schemas: "resources",
	srcRoot: "src"
});

export default config;
```

One of its resource files, `resources/author.yaml`:

```yaml
entity: Author
description: A person who wrote at least one book of the catalogue.
identity:
    id: true
fields:
    name:
        type: string
        required: true
        validate:
            - notBlank
            - maxLength: 120
    bornIn:
        type: integer
        nullable: true
        validate:
            - min: 1000
generate:
    docs: true
    types: true
```

The commands:

```sh
kiln diff       # preview what would be created, updated and deleted
kiln generate   # write it
kiln seal       # record the generated files in kiln.lock
kiln check      # verify the working tree against kiln.lock, for CI
```

## Documentation

- [Architecture](./docs/architecture.md): how a generation works and what Kiln guarantees
- [Writing plugins](./docs/plugins.md)
- [Reference](./docs/reference.md): configuration, resource files, commands, and the files Kiln writes

## Packages

| Package                                                              | Contents                                                              |
| -------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [`@gabroberge/kiln-core`](./packages/core)                           | The engine and the plugin API                                         |
| [`@gabroberge/kiln-cli`](./packages/cli)                             | The `kiln` command                                                    |
| [`@gabroberge/kiln-plugin-arktype`](./packages/plugin-arktype)       | Plugin: ArkType schemas for creating and updating a resource          |
| [`@gabroberge/kiln-plugin-relational`](./packages/plugin-relational) | Plugin: resources described as tables, for the persistence plugins    |
| [`@gabroberge/kiln-plugin-sequelize`](./packages/plugin-sequelize)   | Plugin: Sequelize models, written with sequelize-typescript           |
| [`@gabroberge/kiln-plugin-drizzle`](./packages/plugin-drizzle)       | Plugin: Drizzle tables and relations for PostgreSQL, MySQL and SQLite |

## Development

```sh
bun run build
bun run test
bun run lint
bun run typecheck
bun run format
```

## License

MIT
