# @gabroberge/kiln-core

The Kiln engine and the API plugins are written against.

The package has three entry points:

- `@gabroberge/kiln-core`, for plugin authors: `defineKilnConfig`, the `Plugin` type, the registry, and the `define*` functions for schemas, concerns, capabilities, constraints and derivations. See [Writing plugins](../../docs/plugins.md).
- `@gabroberge/kiln-core/engine`, for tools built on Kiln: `loadPlanInput`, then `generate`, `diff`, `seal` and `check`, which are what the `kiln` command calls, and the resource authoring functions. See [Architecture](../../docs/architecture.md).
- `@gabroberge/kiln-core/constraints`, an optional plugin: `standardConstraints()` defines the field constraints `min`, `max`, `minLength`, `maxLength` and `notBlank` through the plugin API. The engine does not depend on it.

None exposes the functions that write to the working tree: a plugin returns files, and only a generation writes them.

```ts
import { check, formatCheckResult, loadPlanInput } from "@gabroberge/kiln-core/engine";

const result = check(await loadPlanInput(process.cwd()));

console.log(formatCheckResult(result));
```

The package has no dependency on a framework. It uses [ArkType](https://arktype.io) for schemas, [yaml](https://eemeli.org/yaml) to read resource files and [Handlebars](https://handlebarsjs.com) for templates.
