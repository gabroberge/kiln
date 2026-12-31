# @gabroberge/kiln-plugin-relational

A Kiln plugin that describes each resource as a relational table. It generates nothing: the persistence plugins, such as `@gabroberge/kiln-plugin-sequelize` and `@gabroberge/kiln-plugin-drizzle`, generate from its description, so that a resource is written the same way whichever one is used.

```ts
import { defineKilnConfig } from "@gabroberge/kiln-core";
import { relationalPlugin } from "@gabroberge/kiln-plugin-relational";

export default defineKilnConfig({
	plugins: [relationalPlugin()],
	schemas: "resources",
	srcRoot: "src"
});
```

## What a resource can say

```yaml
entity: Product
table: products
timestamps: true
identity:
    id: true
fields:
    sku:
        type: string
        required: true
        unique: true
    categoryId:
        type: integer
        required: true
        references:
            resource: Category
            inverse: products
```

| Key                                 | Meaning                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------- |
| `table`                             | Name of the table. By default the entity in snake case: `GiftCard` is stored in `gift_card` |
| `timestamps`                        | Whether the table records when a row was created and last updated                           |
| `fields.<name>.unique`              | Whether two rows may not share a value                                                      |
| `fields.<name>.references.resource` | The entity whose identifier the field holds                                                 |
| `fields.<name>.references.as`       | Name under which the referenced row is reachable. By default the field name without `Id`    |
| `fields.<name>.references.inverse`  | Name of the collection the referenced resource gets. Without it, there is none              |

A column is named after its field in snake case. It accepts `NULL` when the field sets `nullable`, and also when a row can be created without a value for it: the field is not `required` and has no `default`. A resource with `identity.id` has an identifier column named `id`. The length of a column is the argument of the standard `maxLength` constraint, when the field declares it.

The plugin refuses a reference to a resource that does not exist or has no identifier, a reference whose field is not of the type of identifiers, and names that collide on either side of a reference.

## Options

| Option       | Default   | Meaning                                                                                                |
| ------------ | --------- | ------------------------------------------------------------------------------------------------------ |
| `identifier` | `integer` | How identifiers are stored: `integer`, or `uuid`. A reference is then an `integer` or a `string` field |

The naming rules are the concern `RELATIONAL_CONVENTIONS`; a plugin changes them with `registry.replaceConcern`.

## For persistence plugins

A persistence plugin generates for the resources that set a flag of its own in `generate`. `registerPersistence(registry, flag)` makes it require this plugin and refuse a reference from a resource that sets the flag to one that does not; `persistedTablesOf(context, flag)` returns the tables of the resources that set it.

`RELATIONAL_TABLE` is a derivation: a unit reads the table of its resource with `derivations.require(RELATIONAL_TABLE)`. `relationalTablesOf(context)` returns the tables of the whole generation, and `inverseReferencesOf(tables, entity)` the collections a resource gets from the references that point to it.
