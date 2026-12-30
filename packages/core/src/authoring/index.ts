export type { AuthoringContract, AuthoringExtension } from "./authoring-contract.ts";
export { describeAuthoring } from "./authoring-contract.ts";
export type { DocumentInspection, RegisteredKey } from "./document-inspection.ts";
export type {
	AuthoringInput,
	CreatedResource,
	ResourceInspection,
	ResourceReport,
	ResourceStatus
} from "./resource-authoring.ts";
export { createResource, formatResourceReports, inspectResource, validateResources } from "./resource-authoring.ts";
