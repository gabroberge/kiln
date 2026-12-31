# Shop example

A fictional shop catalogue with two resources, `Category` and `Product`, generated with the plugins Kiln ships instead of plugins of its own:

| Plugin                                                                 | What it generates                                                                |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| [@gabroberge/kiln-plugin-arktype](../../packages/plugin-arktype)       | [src/generated/schemas/](./src/generated/schemas): the create and update schemas |
| [@gabroberge/kiln-plugin-relational](../../packages/plugin-relational) | Nothing: it describes the tables the persistence plugins generate from           |
| [@gabroberge/kiln-plugin-sequelize](../../packages/plugin-sequelize)   | [src/generated/models/](./src/generated/models): the Sequelize models            |

| [@gabroberge/kiln-plugin-drizzle](../../packages/plugin-drizzle) | [src/generated/db/](./src/generated/db): the Drizzle tables and relations, for PostgreSQL |

A project would use one persistence plugin; the example runs both from the same resources.

The resources are in [resources/](./resources). The generated files are committed with their seal, [kiln.lock](./kiln.lock), and the specs in [src/](./src) use them as an application would. The models are registered without a connection and the queries are built on a mock database, so the example needs no database.
