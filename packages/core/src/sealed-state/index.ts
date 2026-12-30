export type { Lockfile, SealedArtifact } from "./lockfile.ts";
export { KILN_LOCK_PATH, readLockfile, writeLockfile } from "./lockfile.ts";
export { clearPendingReceipt, readPendingReceipt, writePendingReceipt } from "./pending-receipt.ts";
export type { RecordedArtifacts } from "./recorded-artifacts.ts";
export { readRecordedArtifacts } from "./recorded-artifacts.ts";
export type { SealAdmission, SealIntent } from "./seal-admission.ts";
export { admitSeal, receiptMatchesIntent } from "./seal-admission.ts";
