import type { KilnConfig } from "@kiln/core";
import { defineKilnConfig } from "@kiln/core";
import { arktypePlugin } from "@kiln/plugin-arktype";
import { relationalPlugin } from "@kiln/plugin-relational";
import { sequelizePlugin } from "@kiln/plugin-sequelize";

const config: KilnConfig = defineKilnConfig({
	plugins: [arktypePlugin(), relationalPlugin(), sequelizePlugin({ importExtension: ".ts" })],
	schemas: "resources",
	srcRoot: "src/generated"
});

export default config;
