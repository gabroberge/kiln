/** True when both lists hold the same distinct values, in any order. */
export function sameMembers(left: readonly string[], right: readonly string[]): boolean {
	const members = new Set(left);

	return members.size === new Set(right).size && right.every((value) => members.has(value));
}
