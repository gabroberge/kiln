# @gabroberge/kiln-plugin-drizzle

A Kiln plugin that generates [Drizzle](https://orm.drizzle.team) tables and their relations, for PostgreSQL, MySQL or SQLite. It targets Drizzle 1.0 and its `defineRelations`, and generates from the tables [`@gabroberge/kiln-plugin-relational`](../plugin-relational) describes, which must be in the same configuration.

```ts
import { defineKilnConfig } from "@gabroberge/kiln-core";
import { standardConstraints } from "@gabroberge/kiln-core/constraints";
import { drizzlePlugin } from "@gabroberge/kiln-plugin-drizzle";
import { relationalPlugin } from "@gabroberge/kiln-plugin-relational";

export default defineKilnConfig({
	plugins: [standardConstraints(), relationalPlugin(), drizzlePlugin({ dialect: "postgresql" })],
	schemas: "resources",
	srcRoot: "src"
});
```

A resource asks for its table with `generate.drizzle`:

```yaml
entity: Product
table: products
identity:
    id: true
fields:
    sku:
        type: string
        required: true
        unique: true
        validate:
            - maxLength: 32
    categoryId:
        type: integer
        required: true
        references:
            resource: Category
            inverse: products
generate:
    drizzle: true
```

```ts
// src/db/product.table.ts
export const product = pgTable("products", {
	id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
	sku: varchar("sku", { length: 32 }).notNull().unique(),
	categoryId: integer("category_id")
		.notNull()
		.references(() => category.id)
});
```

```ts
// src/db/relations.ts
export const relations = defineRelations(schema, (r) => ({
	category: {
		products: r.many.product({ from: r.category.id, to: r.product.categoryId })
	},
	product: {
		category: r.one.category({ from: r.product.categoryId, to: r.category.id })
	}
}));
```

`src/db/schema.ts` exports every table. A table is exported under its entity, starting with a lower-case letter. A reference gives its table a `one` relation, and the referenced table a `many` relation when the reference names an `inverse`.

## What is generated

| Field type | PostgreSQL                          | MySQL                      | SQLite                           |
| ---------- | ----------------------------------- | -------------------------- | -------------------------------- |
| `string`   | `text`, `varchar` with `maxLength`  | `varchar` (255 by default) | `text`                           |
| `integer`  | `integer`                           | `int`                      | `integer`                        |
| `number`   | `doublePrecision`                   | `double`                   | `real`                           |
| `boolean`  | `boolean`                           | `boolean`                  | `integer` in `boolean` mode      |
| `datetime` | `timestamp` with time zone          | `datetime`                 | `integer` in `timestamp_ms` mode |
| `enum`     | a `pgEnum` named `<table>_<column>` | `mysqlEnum`                | `text` restricted to the values  |

The identifier is a generated integer. With `identifier: "uuid"` in the relational plugin, it is a `uuid` that defaults to a random one in PostgreSQL, and a text column filled with `crypto.randomUUID()` in MySQL and SQLite; a reference has the same column type. With `timestamps`, the table has `createdAt` and `updatedAt`, set by the application when a row is inserted and updated.

A reference to a resource that does not set `generate.drizzle` is refused.

The generated tables rely on type inference, as Drizzle tables do: a project that enables `isolatedDeclarations` has to leave it off for them.

## Options

| Option            | Default | Meaning                                                                    |
| ----------------- | ------- | -------------------------------------------------------------------------- |
| `dialect`         |         | `postgresql`, `mysql` or `sqlite`. Required                                |
| `directory`       | `db`    | Directory of the generated files, relative to the source root              |
| `importExtension` | none    | Extension at the end of the imports between generated files, such as `.js` |

The templates are registered as `drizzle.table`, `drizzle.schema` and `drizzle.relations`; `registry.replaceTemplate` substitutes another one.
