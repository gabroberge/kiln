import type { KilnConfig } from "@kiln/core";
import { defineKilnConfig } from "@kiln/core";

import { docsPlugin } from "./src/plugins/docs.ts";
import { layoutPlugin } from "./src/plugins/layout.ts";
import { referencesPlugin } from "./src/plugins/references.ts";
import { typescriptPlugin } from "./src/plugins/typescript.ts";

const config: KilnConfig = defineKilnConfig({
	plugins: [layoutPlugin(), referencesPlugin(), typescriptPlugin(), docsPlugin()],
	schemas: "resources",
	srcRoot: "src"
});

export default config;
