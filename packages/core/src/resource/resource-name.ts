/** The entity and file name a resource name stands for. */
export interface ResourceName {
	/** PascalCase, as written in the resource document. */
	entity: string;
	/** kebab-case with the `.yaml` extension. */
	fileName: string;
}

const RESOURCE_NAME = /^[A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*$/;
const WORD_BOUNDARY = /[-_]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/;

/**
 * Reads a name given in any common casing: `LibraryCard`, `libraryCard`, `library-card` and
 * `library_card` are the same resource. A name is never a path: separators, dots and
 * extensions are refused.
 */
export function parseResourceName(name: string): ResourceName {
	if (!RESOURCE_NAME.test(name)) {
		throw new Error(
			`Invalid resource name "${name}": use letters and digits, starting with a letter, optionally separated by "-" or "_"`
		);
	}

	const words = name.split(WORD_BOUNDARY);

	return {
		entity: words.map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`).join(""),
		fileName: `${words.map((word) => word.toLowerCase()).join("-")}.yaml`
	};
}
