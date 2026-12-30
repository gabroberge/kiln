/** A problem found in one resource. `resource` is the entity name of the resource under validation. */
export interface Diagnostic {
	field?: string;
	file: string;
	message: string;
	resource: string;
}

/** Thrown when a resource fails validation. Carries every diagnostic found for it. */
export class ResourceValidationError extends Error {
	public readonly diagnostics: readonly Diagnostic[];

	constructor(diagnostics: readonly Diagnostic[]) {
		super(diagnostics.map(formatDiagnostic).join("\n\n"));

		this.name = "ResourceValidationError";
		this.diagnostics = diagnostics;
	}
}

export function formatDiagnostic(diagnostic: Diagnostic): string {
	const lines = [diagnostic.file, `  Resource "${diagnostic.resource}":`];

	if (diagnostic.field !== undefined) {
		lines.push(`  field "${diagnostic.field}":`);
	}

	for (const line of diagnostic.message.split("\n")) {
		lines.push(`    ${line}`);
	}

	return lines.join("\n");
}

/**
 * Applies `validate` to every item. When some items fail validation, the diagnostics of all of
 * them are thrown together, so that one run reports every invalid resource.
 */
export function validateEach<TItem, TResult>(items: readonly TItem[], validate: (item: TItem) => TResult): TResult[] {
	const results: TResult[] = [];
	const diagnostics: Diagnostic[] = [];

	for (const item of items) {
		try {
			results.push(validate(item));
		} catch (error) {
			if (!(error instanceof ResourceValidationError)) {
				throw error;
			}

			diagnostics.push(...error.diagnostics);
		}
	}

	if (diagnostics.length > 0) {
		throw new ResourceValidationError(diagnostics);
	}

	return results;
}
