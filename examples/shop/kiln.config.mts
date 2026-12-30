import type { KilnConfig } from "@kiln/core";
import { defineKilnConfig } from "@kiln/core";
import { arktypePlugin } from "@kiln/plugin-arktype";
import { relationalPlugin } from "@kiln/plugin-relational";

const config: KilnConfig = defineKilnConfig({
	plugins: [arktypePlugin(), relationalPlugin()],
	schemas: "resources",
	srcRoot: "src/generated"
});

export default config;
