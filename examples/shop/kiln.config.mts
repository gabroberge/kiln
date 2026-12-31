import type { KilnConfig } from "@kiln/core";
import { defineKilnConfig } from "@kiln/core";
import { standardConstraints } from "@kiln/core/constraints";
import { arktypePlugin } from "@kiln/plugin-arktype";
import { drizzlePlugin } from "@kiln/plugin-drizzle";
import { relationalPlugin } from "@kiln/plugin-relational";
import { sequelizePlugin } from "@kiln/plugin-sequelize";

const config: KilnConfig = defineKilnConfig({
	plugins: [
		standardConstraints(),
		arktypePlugin(),
		relationalPlugin(),
		sequelizePlugin({ importExtension: ".ts" }),
		drizzlePlugin({ dialect: "postgresql", importExtension: ".ts" })
	],
	schemas: "resources",
	srcRoot: "src/generated"
});

export default config;
