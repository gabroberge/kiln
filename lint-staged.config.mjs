// @ts-check
/**
 * An example compiles with options of its own, which its `typecheck` script applies.
 *
 * @param {readonly string[]} files
 * @returns {string[]}
 */
function typecheck(files) {
	const checked = files.filter((file) => !file.includes("/examples/"));

	if (checked.length === 0) {
		return [];
	}

	return [`tsc-files --noEmit -p tsconfig.eslint.json ${checked.join(" ")}`];
}

/**
 * @type {import("lint-staged").Configuration}
 */
export default {
	"**/*.md": "oxfmt --no-error-on-unmatched-pattern",
	"**/*.{ts,json}": ["eslint --fix", "oxfmt --no-error-on-unmatched-pattern"],
	"**/*.ts": typecheck
};
