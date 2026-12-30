import type { UserConfig } from "tsdown";
import { defineConfig } from "tsdown";

const config: UserConfig = defineConfig({
	clean: true,
	copy: ["src/model.hbs", "src/models.hbs"],
	dts: true,
	entry: ["src/index.ts"],
	format: ["esm"]
});

export default config;
