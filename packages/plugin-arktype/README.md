# @gabroberge/kiln-plugin-arktype

A Kiln plugin that generates two [ArkType](https://arktype.io) schemas per resource: what creates it, and what updates it.

```ts
import { defineKilnConfig } from "@gabroberge/kiln-core";
import { standardConstraints } from "@gabroberge/kiln-core/constraints";
import { arktypePlugin } from "@gabroberge/kiln-plugin-arktype";

export default defineKilnConfig({
	plugins: [standardConstraints(), arktypePlugin()],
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
        validate:
            - notBlank
            - maxLength: 120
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

The plugin defines no constraint. It gives the standard ones, which `standardConstraints()` defines, their ArkType expression:

| Constraint     | Expression    |
| -------------- | ------------- |
| `min: n`       | `<type> >= n` |
| `max: n`       | `<type> <= n` |
| `minLength: n` | `string >= n` |
| `maxLength: n` | `string <= n` |
| `notBlank`     | `/\S/`        |

A plugin that defines a constraint of its own gives it an expression in `ARKTYPE_EXPRESSION`. The expressions of a field are intersected, and `base` is the expression of the field's type:

```ts
import { ARKTYPE_EXPRESSION } from "@gabroberge/kiln-plugin-arktype";

registry.constraint(EVEN);
registry.interpretConstraint(ARKTYPE_EXPRESSION, EVEN, (_argument, { base }) => `${base} % 2`);
```

A resource that generates schemas and uses a constraint without an expression is invalid.

## Options

| Option      | Default   | Meaning                                                         |
| ----------- | --------- | --------------------------------------------------------------- |
| `directory` | `schemas` | Directory of the generated schemas, relative to the source root |

The template is registered as `arktype.schema`; `registry.replaceTemplate` substitutes another one.
