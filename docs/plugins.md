# Writing plugins

A plugin is an object with a name, a generation identity and a `register` function. Everything it contributes goes through the registry it receives. The samples below come from the [library example](../examples/library), where each plugin is one file of [src/plugins](../examples/library/src/plugins).

```ts
import type { Plugin } from "@gabroberge/kiln-core";

export function layoutPlugin(): Plugin {
	return {
		generationIdentity: { version: 1 },
		name: "library-layout",
		register(registry): void {
			// ...
		}
	};
}
```

Plugin names are unique within a configuration. `composePlugins(name, plugins)` groups several plugins under one name.

## Generation identity

`generationIdentity` is any JSON value. It is part of the [fingerprint](./architecture.md#generation-identity), and it is the only way Kiln learns that a plugin changed: **change it whenever the plugin would generate something different from the same resources.** A version number that you increment is enough. Template sources are the exception: Kiln checksums them itself.

## Generation units

A unit returns files in memory. It never writes anything itself.

```ts
registry.unit(
	resourceUnit("library.docs.page", ({ concerns, constraints, derivations, resource, validatedResource }) => {
		const overlay = validatedResource.require(DOCS_SCHEMA);

		if (overlay.generate.docs !== true) {
			return [];
		}

		// ...

		return [page(`${layout.docsDirectory}/${layout.fileName(resource.entity)}.md`, sections)];
	})
);
```

- `resourceUnit(id, emit)` runs once per resource. Returning no file for a resource is how a unit opts out of it.
- `generationUnit(id, emit)` runs once for the whole set, with `resources`, `validated` and `derived` covering every resource. The example uses one for the documentation index.

A generated file is `{ relativePath, contents }`. The path is relative to the repository root. The contents must carry the ownership marker on a line of their own, in whatever comment syntax suits the file:

```ts
import { GENERATED_CODE_MARKER } from "@gabroberge/kiln-core";

const contents = `<!-- ${GENERATED_CODE_MARKER} -->\n\n${body}\n`;
```

Two units producing the same path is an error.

## Owned roots

A plugin declares where it generates. Kiln writes nowhere else, and looks only there for files to clean up.

```ts
registry.ownedRoot(({ concerns, srcRoot }) => [path.posix.join(srcRoot, concerns.require(LAYOUT).modelsDirectory)]);
```

The locator returns directories or single files, absolute or relative to the repository root. It receives `srcRoot`, the configured source root relative to the repository root, as units do, along with `repoRoot` (absolute), the resources, their validated state, and the concerns and capabilities. Keep a root narrow: it should hold generated files only.

## Schema extensions

The core vocabulary of a resource file is closed. A plugin that needs more declares a schema with [ArkType](https://arktype.io) and registers it:

```ts
const referencesOverlayType: Type<ReferencesOverlay> = type({
	"+": "ignore",
	"references?": {
		"[string]": {
			"required?": type("boolean").describe("whether the reference must be set"),
			to: type("string > 0").describe("the entity of the resource the reference points to")
		}
	}
});

const REFERENCES_SCHEMA: ResourceSchemaHandle<ReferencesOverlay> = defineResourceSchema(
	"library.references",
	referencesOverlayType
);

// in register():
registry.schema(REFERENCES_SCHEMA);
```

The schema is applied to the whole document, so it must ignore the keys it does not own (`"+": "ignore"`). Each resource is parsed once; `validatedResource.require(REFERENCES_SCHEMA)` returns the typed result. Descriptions given with `.describe()` appear in `kiln resource describe`.

Flags that turn generation on or off for a resource conventionally live under `generate`, an open bag every plugin can extend.

## Validation beyond the schema

A **semantic constraint** is a conditional requirement, declared as data. It is enforced and listed by `kiln resource describe`:

```ts
registry.semanticConstraint({
	description: "A documented resource says what it is.",
	id: "library.docs.description",
	owner: DOCS_SCHEMA.id,
	requires: [{ path: "description" }],
	when: { equals: true, path: "generate.docs" }
});
```

For anything else, `registry.validate(({ report, resource, validated }) => { ... })` registers a function that calls `report(message, field?)` for each problem. Validators run after every schema accepted the resource, and all reports are collected before the generation is refused.

A validator sees one resource. A check that involves several, such as a reference to a resource that has to exist, is registered with `registry.validateSet`:

```ts
registry.validateSet(({ report, resources, validated }) => {
	for (const resource of resources.all()) {
		for (const reference of referencesOf(validated.require(resource.entity))) {
			if (resources.get(reference.target) === undefined) {
				report(
					resource,
					`points to "${reference.target}", which is not a resource`,
					`references.${reference.name}`
				);
			}
		}
	}
});
```

These checks run once every resource is valid on its own, and before anything is derived. `report(resource, message, field?)` names the resource a problem belongs to; reports are collected like those of a validator, and `kiln resource validate` shows each one on its resource.

## Field constraints

The entries of a field's `validate` list name constraints. What a constraint means and how it shows in a generated file are two things, registered separately and usually by different plugins.

### Defining a constraint

A definition says what the constraint means: its name, the field types it applies to, and the type of its argument, as an ArkType type.

```ts
export const ISBN: Constraint<undefined> = defineConstraint({
	description: "The text is an ISBN-13, with or without hyphens.",
	fieldTypes: ["string"],
	name: "isbn"
});

registry.constraint(ISBN);
```

Kiln validates every resource against the definitions before anything is generated. A `validate` entry is refused when it names a constraint nobody defined, sits on a field of another type, or carries an argument the definition does not accept. `kiln resource describe` lists the same definitions. A constraint without `argument` takes none, and one without `fieldTypes` applies to every field.

Kiln defines no constraint itself. `standardConstraints()`, from `@gabroberge/kiln-core/constraints`, is a plugin that defines `min`, `max`, `minLength`, `maxLength` and `notBlank` through `registry.constraint`, as any plugin would; the same entry point exports their definitions (`MIN`, `MAX`, `MIN_LENGTH`, `MAX_LENGTH`, `NOT_BLANK`). A project adds it to its configuration, or leaves it out and defines its own vocabulary. Two definitions cannot share a name.

### Interpreting a constraint

A plugin that translates constraints declares an interpretation, typed by what its interpreters receive about the field and what they return, and gives each constraint it knows its translation:

```ts
export const DOCS_WORDING: Interpretation<undefined, string> = defineInterpretation("library.docs.wording");

registry.interpretConstraint(DOCS_WORDING, MIN, (minimum) => `at least ${minimum}`);
```

The interpreter receives the argument with the type of the definition. It does not check it again: the resource was validated. A unit translates a `validate` entry with `constraints.interpret(DOCS_WORDING, validator, input)`.

Interpretations are independent of each other. A schema plugin and a documentation plugin each interpret `min` in their own interpretation, and neither defines it. Any plugin may interpret a constraint in an interpretation it imports, which is how a constraint of your own gets its wording in the documentation. Two interpreters of one constraint in the same interpretation are refused when plugins register.

A constraint does not need a translation in every interpretation. The plugin that consumes one says when it does:

```ts
registry.requireInterpretation(
	DOCS_WORDING,
	(_resource, validated) => validated.require(DOCS_SCHEMA).generate.docs === true
);
```

A resource for which the condition holds and that uses a constraint without that translation is invalid, with a diagnostic on the field. Without such a requirement, `constraints.interprets(DOCS_WORDING, name)` tells whether a translation exists, and `constraints.interpret` fails when it does not.

A plugin that only needs the argument of a constraint, such as a column length taken from `maxLength`, reads it with `constraintArgumentOf(field, MAX_LENGTH)`.

## Derivations

A derivation computes a value per resource after validation and before emission, so that several units, or several plugins, share one computation:

```ts
export const REFERENCES: Derivation<Reference[]> = defineDerivation<Reference[]>("library.references");

registry.derivation(REFERENCES, { compute: ({ validated }) => referencesOf(validated) });
```

A unit reads it with `derivations.require(REFERENCES)`. A derivation that uses another one lists it in `dependsOn` and reads it from `context.derivations`; cycles are refused. Derived values are never persisted.

## Concerns and capabilities

Both are typed slots that one plugin fills and others read.

- A **concern** is a policy of the project, such as naming or layout.
- A **capability** is an optional behavior, such as a helper that renders a piece of output.

```ts
export const LAYOUT: Concern<Layout> = defineConcern<Layout>("library.layout");

// the provider
registry.concern(LAYOUT, { docsDirectory: "docs/resources", fileName: kebabCase, modelsDirectory: "generated" });

// a consumer
registry.requireConcern(LAYOUT);
// ...and in a unit
const layout = concerns.require(LAYOUT);
```

`requireConcern` and `requireCapability` make the generator fail at startup when nobody provides the slot. `replaceConcern` lets a project override a concern that a plugin provides; a slot can be replaced once.

## Templates

Templates are [Handlebars](https://handlebarsjs.com) files, registered by id and rendered by units:

```ts
registry.template(MODEL_TEMPLATE, templateFile(import.meta.url, "./typescript-model.hbs"));

// in a unit
const contents = templates.render(MODEL_TEMPLATE, { entity, enums, imports, properties });
```

Nothing is escaped and whitespace is kept as written. A template that refers to a value missing from its data fails instead of rendering an empty string. `replaceTemplate` lets a project substitute its own source for a plugin's template, once.

## Rules of the road

- Do not read or write files, the clock or the environment in a unit or a derivation. Output must be a function of the resources.
- Throw an `Error` with a message naming the resource file when something cannot be generated. The CLI prints it and nothing is written.
- Keep ids namespaced (`library.docs.page`): units, schemas, derivations, concerns and templates each share one namespace across all plugins.
