import type { KilnConfig } from "@kiln/core";
import { defineKilnConfig } from "@kiln/core";
import { arktypePlugin } from "@kiln/plugin-arktype";

const config: KilnConfig = defineKilnConfig({
	plugins: [arktypePlugin()],
	schemas: "resources",
	srcRoot: "src/generated"
});

export default config;
