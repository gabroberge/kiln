# @kiln/plugin-arktype

A Kiln plugin that generates two [ArkType](https://arktype.io) schemas per resource: what creates it, and what updates it.

```ts
import { defineKilnConfig } from "@kiln/core";
import { arktypePlugin } from "@kiln/plugin-arktype";

export default defineKilnConfig({
	plugins: [arktypePlugin()],
	schemas: "resources",
	srcRoot: "src"
});
```

A resource asks for its schemas with `generate.arktype`:

```yaml
entity: Product
identity:
    id: true
fields:
    name:
        type: string
        required: true
        maxLength: 120
        validate:
            - notBlank
    stock:
        type: integer
        validate:
            - min: 0
    version:
        type: integer
arktype:
    update:
        required:
            - version
generate:
    arktype: true
```

```ts
// src/schemas/product.schema.ts
export interface CreateProduct {
	name: string;
	stock?: number;
	version?: number;
}

export const createProductSchema: Type<CreateProduct> = type({
	name: "/\\S/ & string <= 120",
	"stock?": "number.integer >= 0",
	"version?": "number.integer"
});

export interface UpdateProduct extends Partial<CreateProduct> {
	version: number;
}

export const updateProductSchema: Type<UpdateProduct> = createProductSchema.partial().merge({
	version: "number.integer"
});
```

Each schema is annotated with its type, so the generated files compile under `isolatedDeclarations`.

## What is generated

The create schema has one property per field. A field is optional unless it sets `required`, and accepts `null` only when it sets `nullable`. The identifier is not part of it, and a field's `default` is not applied: the schema describes what a caller may send.

The update schema is the create schema with every property optional. The fields listed in `arktype.update.required` stay mandatory, whether or not creation requires them.

| Field type | ArkType expression             |
| ---------- | ------------------------------ |
| `string`   | `string`                       |
| `integer`  | `number.integer`               |
| `number`   | `number`                       |
| `boolean`  | `boolean`                      |
| `datetime` | `string.date.iso`              |
| `enum`     | the union of the enum's values |

## Field constraints

The plugin registers the constraints a field can name in `validate`:

| Constraint     | Fields              | Meaning                         |
| -------------- | ------------------- | ------------------------------- |
| `min: n`       | `integer`, `number` | not below `n`                   |
| `max: n`       | `integer`, `number` | not above `n`                   |
| `minLength: n` | `string`            | at least `n` characters         |
| `notBlank`     | `string`            | something other than whitespace |

Another plugin adds one by registering `arktypeConstraint(name)`, which contributes the ArkType expression of the constraint:

```ts
import { arktypeConstraint } from "@kiln/plugin-arktype";

registry.constraint(arktypeConstraint("email"), () => "string.email");
```

## Options

| Option      | Default   | Meaning                                                         |
| ----------- | --------- | --------------------------------------------------------------- |
| `directory` | `schemas` | Directory of the generated schemas, relative to the source root |

The template is registered as `arktype.schema`; `registry.replaceTemplate` substitutes another one.
