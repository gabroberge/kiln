import type { SheriffConfig } from "@softarc/sheriff-core";
import type { RuleMatcherFn } from "@softarc/sheriff-core/src/lib/config/dependency-rules-config";

const testsFromSpecsOnly: RuleMatcherFn = ({ fromFilePath, to }) => {
	if (!to.startsWith("test:")) {
		return false;
	}

	return fromFilePath.endsWith(".spec.ts") || fromFilePath.endsWith(".e2e-spec.ts");
};

export const config: SheriffConfig = {
	depRules: {
		"package:cli": ["package:cli", "package:core", testsFromSpecsOnly],
		"package:core": ["package:core", testsFromSpecsOnly],
		root: ["package:*"],
		"test:cli": ["package:cli", "package:core", "test:*"],
		"test:core": ["package:core", "test:core"]
	},
	enableBarrelLess: true,
	entryPoints: {
		cli: "./packages/cli/src/cli.ts",
		core: "./packages/core/src/index.ts"
	},
	modules: {
		"packages/<package>": "package:<package>",
		"packages/<package>/src": "package:<package>",
		"packages/<package>/src/commands": "package:<package>",
		"packages/<package>/src/commands/<group>": "package:<package>",
		"packages/<package>/src/fixtures": "test:<package>",
		"packages/<package>/src/shared": "package:<package>",
		"packages/<package>/src/testing": "test:<package>"
	}
};
