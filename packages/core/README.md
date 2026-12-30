# @kiln/core

The Kiln engine and the API plugins are written against.

- For plugin authors: `defineKilnConfig`, the `Plugin` type, the registry, and the `define*` functions for schemas, concerns, capabilities, constraints and derivations. See [Writing plugins](../../docs/plugins.md).
- For tools built on Kiln: `loadPlanInput`, then `generate`, `diff`, `seal` and `check`, which are what the `kiln` command calls. See [Architecture](../../docs/architecture.md).

```ts
import { check, formatCheckResult, loadPlanInput } from "@kiln/core";

const result = check(await loadPlanInput(process.cwd()));

console.log(formatCheckResult(result));
```

The package has no dependency on a framework. It uses [ArkType](https://arktype.io) for schemas, [yaml](https://eemeli.org/yaml) to read resource files and [Handlebars](https://handlebarsjs.com) for templates.
