import type { UserConfig } from "tsdown";
import { defineConfig } from "tsdown";

const config: UserConfig = defineConfig({
	clean: true,
	copy: ["src/table.hbs", "src/schema.hbs", "src/relations.hbs"],
	dts: true,
	entry: ["src/index.ts"],
	format: ["esm"]
});

export default config;
