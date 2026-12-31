import type { KilnConfig } from "@gabroberge/kiln-core";
import { defineKilnConfig } from "@gabroberge/kiln-core";
import { standardConstraints } from "@gabroberge/kiln-core/constraints";
import { arktypePlugin } from "@gabroberge/kiln-plugin-arktype";
import { drizzlePlugin } from "@gabroberge/kiln-plugin-drizzle";
import { relationalPlugin } from "@gabroberge/kiln-plugin-relational";
import { sequelizePlugin } from "@gabroberge/kiln-plugin-sequelize";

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
