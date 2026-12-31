# Shop example

A fictional shop catalogue with two resources, `Category` and `Product`, generated with the plugins Kiln ships instead of plugins of its own:

| Plugin                                                | What it generates                                                                |
| ----------------------------------------------------- | -------------------------------------------------------------------------------- |
| [@kiln/plugin-arktype](../../packages/plugin-arktype) | [src/generated/schemas/](./src/generated/schemas): the create and update schemas |

The resources are in [resources/](./resources). The generated files are committed with their seal, [kiln.lock](./kiln.lock), and [src/schemas.spec.ts](./src/schemas.spec.ts) uses them as an application would.
