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
