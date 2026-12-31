# Library example

A fictional library catalogue, generated with Kiln. It has three resources (`Author`, `Book`, `Loan`) and, composed in [kiln.config.mts](./kiln.config.mts), the standard constraints of `@gabroberge/kiln-core/constraints`, [`@gabroberge/kiln-plugin-arktype`](../../packages/plugin-arktype) and five plugins of its own:

| Plugin                                    | What it shows                                                                                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [layout](./src/plugins/layout.ts)         | A concern: where generated files go and how they are named. The other plugins read it.                                                             |
| [references](./src/plugins/references.ts) | A schema extension (`references`), a check that every target exists, and a derivation the other plugins read.                                      |
| [typescript](./src/plugins/typescript.ts) | A resource-scoped unit that renders a template into one interface per resource.                                                                    |
| [docs](./src/plugins/docs.ts)             | A semantic constraint, the wording of the field constraints, required for documented resources, and a generation-scoped unit that writes an index. |
| [catalogue](./src/plugins/catalogue.ts)   | A field constraint of the project's own (`isbn`), with its wording for the documentation and its expression for the schemas.                       |

The constraints are defined once, by `standardConstraints()` and by the catalogue plugin. The docs plugin and the ArkType plugin each translate them for what they generate, and neither defines one.

The resources are in [resources/](./resources). The generated files are committed with their seal, [kiln.lock](./kiln.lock):

- [src/generated/](./src/generated): the TypeScript interfaces
- [src/generated/schemas/](./src/generated/schemas): the ArkType schemas
- [docs/resources/](./docs/resources): the documentation pages

## Try it

Build the workspace once from the repository root with `bun run build`, then from this directory:

```sh
bunx kiln resource describe   # the keys a resource file may contain
bunx kiln resource validate
bunx kiln diff                # what generate would change
bunx kiln generate
bunx kiln seal                # record the generated files in kiln.lock
bunx kiln check               # what CI runs
```

Change a file in `resources/`, or remove one, and run `kiln diff` to see what follows from it.
