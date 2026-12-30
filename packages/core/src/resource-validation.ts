import type { Constraints } from "./constraints.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { ResourceValidationError } from "./diagnostics.ts";
import type { Capabilities, ResourceSetValidationContext, ResourceSetValidator, ResourceValidator } from "./plugin.ts";
import { applySchema, constraintNameOf, resourceSchemaType } from "./resource-schema.ts";
import type { Resource } from "./resource.ts";
import type { ResourceSchemaHandle, ValidatedResource } from "./schema-handles.ts";
import { issueValidatedResource } from "./schema-handles.ts";

export interface ResourceValidationParts {
	capabilities: Capabilities;
	constraints: Constraints;
	schemas: readonly ResourceSchemaHandle<unknown>[];
	validators: readonly ResourceValidator[];
}

/**
 * Validates one resource in three stages: the core vocabulary, then every plugin overlay, then
 * the semantic checks. A stage runs only when the previous one found nothing, and reports all of
 * its findings together.
 */
export function validateResource(resource: Resource, parts: ResourceValidationParts): ValidatedResource {
	const origin = { file: resource.source.file, resource: resource.entity };
	const core = applySchema(resourceSchemaType, resource, origin);

	if (!core.ok) {
		throw new ResourceValidationError(core.diagnostics);
	}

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

		for (const validator of field.validate ?? []) {
			const constraint = constraintNameOf(validator);

			if (!constraints.has(constraint)) {
				const registered = constraints.names().join(", ");

				report(`constraint "${constraint}" is not registered\nregistered: ${registered || "(none)"}`, name);
			}
		}
	}
}
