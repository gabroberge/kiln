import { createHash } from "node:crypto";
import fs from "node:fs";

const SHA256_HEX = /^[0-9a-f]{64}$/;

export function assertSha256Hex(value: string, origin: string): string {
	if (!isSha256Hex(value)) {
		throw new Error(`${origin}: expected a SHA-256 hex digest`);
	}

	return value;
}

export function checksumFile(absolutePath: string): string {
	return sha256(fs.readFileSync(absolutePath));
}

export function isSha256Hex(value: string): boolean {
	return SHA256_HEX.test(value);
}

export function sha256(data: Uint8Array | string): string {
	return createHash("sha256").update(data).digest("hex");
}
