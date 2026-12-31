# @gabroberge/kiln-plugin-sequelize

A Kiln plugin that generates [Sequelize](https://sequelize.org) models, written with [sequelize-typescript](https://github.com/sequelize/sequelize-typescript) for Sequelize 6. It generates from the tables [`@gabroberge/kiln-plugin-relational`](../plugin-relational) describes, which must be in the same configuration.

```ts
import { defineKilnConfig } from "@gabroberge/kiln-core";
import { standardConstraints } from "@gabroberge/kiln-core/constraints";
import { relationalPlugin } from "@gabroberge/kiln-plugin-relational";
import { sequelizePlugin } from "@gabroberge/kiln-plugin-sequelize";

export default defineKilnConfig({
	plugins: [standardConstraints(), relationalPlugin(), sequelizePlugin()],
	schemas: "resources",
	srcRoot: "src"
});
```

A resource asks for its model with `generate.sequelize`:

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
    sequelize: true
```

```ts
// src/models/product.model.ts
@Table({ tableName: "products", timestamps: false })
export class Product extends Model<InferAttributes<Product>, InferCreationAttributes<Product>> {
	@PrimaryKey
	@AutoIncrement
	@Column({ type: DataType.INTEGER })
	declare id: CreationOptional<number>;

	@AllowNull(false)
	@Unique
	@Column({ type: DataType.STRING(32) })
	declare sku: string;

	@ForeignKey(() => Category)
	@AllowNull(false)
	@Column({ field: "category_id", type: DataType.INTEGER })
	declare categoryId: number;

	@BelongsTo(() => Category, "categoryId")
	declare category?: NonAttribute<Category>;
}
```

`Category` gets `@HasMany(() => Product, "categoryId") declare products?`, because the reference names an `inverse`. `src/models/index.ts` exports `models`, the list to give to `new Sequelize({ models })`.

## What is generated

| Field type | Column type                               | Property type           |
| ---------- | ----------------------------------------- | ----------------------- |
| `string`   | `STRING`, or `STRING(n)` with `maxLength` | `string`                |
| `integer`  | `INTEGER`                                 | `number`                |
| `number`   | `DOUBLE`                                  | `number`                |
| `boolean`  | `BOOLEAN`                                 | `boolean`               |
| `datetime` | `DATE`                                    | `Date`                  |
| `enum`     | `ENUM` of the values                      | the union of the values |

The identifier is an auto-incremented `INTEGER`, or a `UUID` that defaults to `UUIDV4` when the relational plugin is configured with `identifier: "uuid"`; a reference then is a `UUID` column. A property is `CreationOptional` when its column has a default or accepts `NULL`. With `timestamps`, the model has `createdAt` and `updatedAt`.

A reference to a resource that does not set `generate.sequelize` is refused.

## Compiling the models

The models use legacy decorators on `declare` fields, so that no class field shadows the accessors Sequelize defines. The project needs `experimentalDecorators`, and a compiler that emits those decorators: `tsc` does. A transform that drops decorators on `declare` fields leaves the models without columns.

## Options

| Option            | Default  | Meaning                                                                    |
| ----------------- | -------- | -------------------------------------------------------------------------- |
| `directory`       | `models` | Directory of the generated models, relative to the source root             |
| `importExtension` | none     | Extension at the end of the imports between generated files, such as `.js` |

The templates are registered as `sequelize.model` and `sequelize.models`; `registry.replaceTemplate` substitutes another one.
