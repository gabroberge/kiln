import type {
	Capabilities,
	Constraints,
	Interpretation,
	InterpretationRequirement,
	ResourceSchemaHandle,
	ResourceSetValidationContext,
	ResourceSetValidator,
	ResourceValidator,
	ValidatedResource
} from "../plugin/index.ts";
import { issueValidatedResource } from "../plugin/index.ts";
import type { Diagnostic, Resource } from "../resource/index.ts";
import { ResourceValidationError, applySchema, constraintNameOf } from "../resource/index.ts";

export interface ResourceValidationParts {
	capabilities: Capabilities;
	constraints: Constraints;
	interpretationRequirements: readonly InterpretationRequirement[];
	schemas: readonly ResourceSchemaHandle<unknown>[];
	validators: readonly ResourceValidator[];
}

/**
 * Validates one resource in two stages: every plugin overlay, then the semantic checks. The
 * second runs only when the first found nothing, and each reports all of its findings together.
 * The core vocabulary was checked when the resource was parsed.
 */
export function validateResource(resource: Resource, parts: ResourceValidationParts): ValidatedResource {
	const origin = { file: resource.source.file, resource: resource.entity };
	const validated = issueValidatedResource(resource.entity, applyOverlays(resource, parts.schemas));
	const diagnostics: Diagnostic[] = [];

	function report(message: string, field?: string): void {
		if (field === undefined) {
			diagnostics.push({ ...origin, message });
		} else {
			diagnostics.push({ ...origin, field, message });
		}
	}

	reportFieldReferences(resource, parts.constraints, report);

	const required = parts.interpretationRequirements
		.filter(({ when }) => when(resource, validated))
		.map(({ interpretation }) => interpretation);

	reportMissingInterpretations(resource, parts.constraints, required, report);

	for (const validate of parts.validators) {
		validate({ capabilities: parts.capabilities, report, resource, validated });
	}

	if (diagnostics.length > 0) {
		throw new ResourceValidationError(diagnostics);
	}

	return validated;
}

/**
 * Runs the checks that involve several resources, on a set whose resources are each valid on
 * their own. Every validator runs, and all their findings are thrown together.
 */
export function validateResourceSet(
	validators: readonly ResourceSetValidator[],
	context: Omit<ResourceSetValidationContext, "report">
): void {
	const diagnostics: Diagnostic[] = [];

	function report(resource: Resource, message: string, field?: string): void {
		const origin = { file: resource.source.file, resource: resource.entity };

		if (field === undefined) {
			diagnostics.push({ ...origin, message });
		} else {
			diagnostics.push({ ...origin, field, message });
		}
	}

	for (const validate of validators) {
		validate({ ...context, report });
	}

	if (diagnostics.length > 0) {
		throw new ResourceValidationError(diagnostics);
	}
}

function applyOverlays(resource: Resource, schemas: readonly ResourceSchemaHandle<unknown>[]): Map<string, unknown> {
	const origin = { file: resource.source.file, resource: resource.entity };
	const values = new Map<string, unknown>();
	const diagnostics = new Map<string, Diagnostic>();

	for (const schema of schemas) {
		const outcome = applySchema(schema.type, resource, origin);

		if (outcome.ok) {
			values.set(schema.id, outcome.value);
		} else {
			for (const diagnostic of outcome.diagnostics) {
				diagnostics.set(`${diagnostic.field ?? ""}\n${diagnostic.message}`, diagnostic);
			}
		}
	}

	if (diagnostics.size > 0) {
		throw new ResourceValidationError([...diagnostics.values()]);
	}

	return values;
}

function reportFieldReferences(
	resource: Resource,
	constraints: Constraints,
	report: (message: string, field: string) => void
): void {
	for (const [name, field] of Object.entries(resource.fields)) {
		if (field.type === "enum" && field.enum !== undefined && resource.enums?.[field.enum] === undefined) {
			report(`enum "${field.enum}" is not defined on this resource`, name);
		}

		for (const violation of constraints.violations(field)) {
			report(violation, name);
		}
	}
}

/** A constraint that is not defined is reported as such, not once more per interpretation. */
function reportMissingInterpretations(
	resource: Resource,
	constraints: Constraints,
	required: readonly Interpretation<never, unknown>[],
	report: (message: string, field: string) => void
): void {
	for (const [name, field] of Object.entries(resource.fields)) {
		const used = new Set(
			(field.validate ?? []).map(constraintNameOf).filter((constraint) => constraints.has(constraint))
		);

		for (const interpretation of required) {
			for (const constraint of used) {
				if (!constraints.interprets(interpretation, constraint)) {
					report(`constraint "${constraint}" has no "${interpretation.id}" interpretation`, name);
				}
			}
		}
	}
}
