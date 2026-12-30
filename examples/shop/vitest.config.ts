import ts from "typescript";
import type { ViteUserConfig } from "vitest/config";
import { defineConfig, mergeConfig } from "vitest/config";

import rootConfig from "../../vitest.config.ts";

// The generated models decorate `declare` fields. TypeScript emits those decorators; the default
// transform of Vitest drops them, so the models go through TypeScript itself.
const config: ViteUserConfig = mergeConfig(
	rootConfig,
	defineConfig({
		plugins: [
			{
				enforce: "pre",
				name: "shop-models",
				transform(code, id) {
					if (!id.endsWith(".model.ts")) {
						return null;
					}

					return ts.transpileModule(code, {
						compilerOptions: {
							experimentalDecorators: true,
							module: ts.ModuleKind.ESNext,
							target: ts.ScriptTarget.ES2023,
							verbatimModuleSyntax: true
						},
						fileName: id
					}).outputText;
				}
			}
		],
		test: { testTimeout: 30_000 }
	})
);

export default config;
