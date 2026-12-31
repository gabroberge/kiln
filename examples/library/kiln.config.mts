import type { KilnConfig } from "@kiln/core";
import { defineKilnConfig } from "@kiln/core";
import { standardConstraints } from "@kiln/core/constraints";
import { arktypePlugin } from "@kiln/plugin-arktype";

import { cataloguePlugin } from "./src/plugins/catalogue.ts";
import { docsPlugin } from "./src/plugins/docs.ts";
import { layoutPlugin } from "./src/plugins/layout.ts";
import { referencesPlugin } from "./src/plugins/references.ts";
import { typescriptPlugin } from "./src/plugins/typescript.ts";

const config: KilnConfig = defineKilnConfig({
	plugins: [
		standardConstraints(),
		cataloguePlugin(),
		layoutPlugin(),
		referencesPlugin(),
		typescriptPlugin(),
		docsPlugin(),
		arktypePlugin({ directory: "generated/schemas" })
	],
	schemas: "resources",
	srcRoot: "src"
});

export default config;
