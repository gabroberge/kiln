# Shop example

A fictional shop catalogue with two resources, `Category` and `Product`, generated with the plugins Kiln ships instead of plugins of its own:

| Plugin                                                      | What it generates                                                                |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| [@kiln/plugin-arktype](../../packages/plugin-arktype)       | [src/generated/schemas/](./src/generated/schemas): the create and update schemas |
| [@kiln/plugin-relational](../../packages/plugin-relational) | Nothing: it describes the tables the persistence plugins generate from           |
| [@kiln/plugin-sequelize](../../packages/plugin-sequelize)   | [src/generated/models/](./src/generated/models): the Sequelize models            |

The resources are in [resources/](./resources). The generated files are committed with their seal, [kiln.lock](./kiln.lock), and the specs in [src/](./src) use them as an application would. The models are registered without a connection, so the example needs no database.
