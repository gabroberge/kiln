import type { ViteUserConfig } from "vitest/config";
import { defineConfig } from "vitest/config";

const config: ViteUserConfig = defineConfig({
	test: {
		coverage: {
			include: ["src/**/*.ts"],
			provider: "v8",
			reporter: ["json", "text-summary"]
		},
		environment: "node",
		globals: false,
		include: ["src/**/*.spec.ts"],
		isolate: false,
		maxWorkers: 4,
		passWithNoTests: true,
		pool: "threads"
	}
});

export default config;
