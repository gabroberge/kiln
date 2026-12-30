/** Orders strings by UTF-16 code unit, so that sorted output never depends on the locale. */
export function compareText(left: string, right: string): number {
	if (left === right) {
		return 0;
	}

	if (left < right) {
		return -1;
	}

	return 1;
}
