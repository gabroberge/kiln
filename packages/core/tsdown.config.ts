import type { UserConfig } from "tsdown";
import { defineConfig } from "tsdown";

const config: UserConfig = defineConfig({
	clean: true,
	dts: true,
	entry: ["src/index.ts", "src/engine.ts", "src/constraints.ts"],
	format: ["esm"]
});

export default config;
