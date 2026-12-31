import type { SheriffConfig } from "@softarc/sheriff-core";
import type { RuleMatcherFn } from "@softarc/sheriff-core/src/lib/config/dependency-rules-config";

const testsFromSpecsOnly: RuleMatcherFn = ({ fromFilePath, to }) => {
	if (!to.startsWith("test:")) {
		return false;
	}

	return fromFilePath.endsWith(".spec.ts") || fromFilePath.endsWith(".e2e-spec.ts");
};

/** The subsystems of core, each with the subsystems it may import. A subsystem never imports one that is not listed. */
const coreLayers: Record<string, string[]> = {
	authoring: ["shared", "filesystem", "resource", "plugin", "generator"],
	filesystem: ["shared"],
	generator: ["shared", "filesystem", "resource", "plugin"],
	operations: ["shared", "filesystem", "resource", "plugin", "sealed-state", "planning"],
	planning: ["shared", "filesystem", "resource", "plugin", "sealed-state", "generator"],
	plugin: ["shared", "resource"],
	project: ["shared", "resource", "plugin", "planning"],
	resource: ["shared", "filesystem"],
	"sealed-state": ["shared", "filesystem"],
	shared: [],
	vocabulary: ["plugin"]
};

const coreLayerRules = Object.fromEntries(
	Object.entries(coreLayers).map(([layer, imports]) => [
		`layer:${layer}`,
		[...imports.map((imported) => `layer:${imported}`), testsFromSpecsOnly]
	])
);

const coreLayerModules = Object.fromEntries(
	Object.keys(coreLayers).map((layer) => [`packages/<package>/src/${layer}`, ["package:<package>", `layer:${layer}`]])
);

export const config: SheriffConfig = {
	depRules: {
		...coreLayerRules,
		"package:cli": ["package:cli", "package:core", testsFromSpecsOnly],
		"package:core": ["package:core", testsFromSpecsOnly],
		"package:plugin-arktype": ["package:plugin-arktype", "package:core"],
		"package:plugin-drizzle": ["package:plugin-drizzle", "package:plugin-relational", "package:core"],
		"package:plugin-relational": ["package:plugin-relational", "package:core"],
		"package:plugin-sequelize": ["package:plugin-sequelize", "package:plugin-relational", "package:core"],
		root: ["package:*"],
		"test:cli": ["package:cli", "package:core", "test:*"],
		"test:core": ["package:core", "test:core"]
	},
	enableBarrelLess: true,
	entryPoints: {
		cli: "./packages/cli/src/cli.ts",
		core: "./packages/core/src/index.ts",
		"plugin-arktype": "./packages/plugin-arktype/src/index.ts",
		"plugin-drizzle": "./packages/plugin-drizzle/src/index.ts",
		"plugin-relational": "./packages/plugin-relational/src/index.ts",
		"plugin-sequelize": "./packages/plugin-sequelize/src/index.ts"
	},
	modules: {
		...coreLayerModules,
		"packages/<package>": "package:<package>",
		"packages/<package>/src": "package:<package>",
		"packages/<package>/src/commands": "package:<package>",
		"packages/<package>/src/commands/<group>": "package:<package>",
		"packages/<package>/src/fixtures": "test:<package>",
		"packages/<package>/src/testing": "test:<package>"
	}
};
