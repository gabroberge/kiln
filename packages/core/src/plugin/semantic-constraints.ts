/** A condition on a resource document: the path holds a value, or holds exactly `equals`. */
export interface AuthoringPredicate {
	readonly equals?: unknown;
	/** Dot-separated path into the document, such as `generate.docs`. */
	readonly path: string;
}

export interface AuthoringRequirement extends AuthoringPredicate {
	/** Replaces the default diagnostic when the requirement is not met. */
	readonly message?: string;
}

/**
 * A conditional requirement a schema cannot express: when `when` holds, every entry of `requires`
 * must hold too. The same record documents the rule and enforces it.
 */
export interface SemanticConstraint {
	readonly description: string;
	readonly id: string;
	/** Id of the schema handle the constraint belongs to. */
	readonly owner: string;
	readonly requires: readonly AuthoringRequirement[];
	readonly when: AuthoringPredicate;
}

export function formatPredicate(predicate: AuthoringPredicate): string {
	if (Object.hasOwn(predicate, "equals")) {
		return `${predicate.path} = ${JSON.stringify(predicate.equals)}`;
	}

	return predicate.path;
}

/**
 * A path with a placeholder, such as `fields.<name>.label`, documents a rule but cannot be read
 * from a document, so it is not enforced.
 */
export function isConcretePath(path: string): boolean {
	return path !== "" && !path.includes("<") && !path.includes("*");
}

export function predicateHolds(document: unknown, predicate: AuthoringPredicate): boolean {
	if (!isConcretePath(predicate.path)) {
		return false;
	}

	const value = readPath(document, predicate.path);

	if (Object.hasOwn(predicate, "equals")) {
		return Object.is(value, predicate.equals);
	}

	return value !== undefined;
}

/** Messages for the requirements of `constraint` that `document` does not meet. */
export function unmetRequirements(document: unknown, constraint: SemanticConstraint): string[] {
	if (!predicateHolds(document, constraint.when)) {
		return [];
	}

	return constraint.requires
		.filter((requirement) => isConcretePath(requirement.path) && !predicateHolds(document, requirement))
		.map((requirement) => unmetMessage(constraint, requirement));
}

function readPath(document: unknown, path: string): unknown {
	let current = document;

	for (const segment of path.split(".")) {
		if (
			typeof current !== "object" ||
			current === null ||
			Array.isArray(current) ||
			!Object.hasOwn(current, segment)
		) {
			return undefined;
		}

		current = (current as Record<string, unknown>)[segment];
	}

	return current;
}

function unmetMessage(constraint: SemanticConstraint, requirement: AuthoringRequirement): string {
	if (requirement.message !== undefined && requirement.message !== "") {
		return requirement.message;
	}

	if (Object.hasOwn(requirement, "equals")) {
		return `${formatPredicate(constraint.when)} requires ${formatPredicate(requirement)}`;
	}

	return `${requirement.path} is required when ${formatPredicate(constraint.when)}`;
}
