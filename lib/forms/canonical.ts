/**
 * Deterministic JSON: object keys sorted at every level, no whitespace.
 * Two equal values always serialize to the same string, so their hashes match
 * no matter the key order the database or the client happened to use.
 */
export function canonicalJson(value: unknown): string {
	if (value === null || typeof value !== 'object') {
		if (typeof value === 'number' && !Number.isFinite(value)) {
			throw new TypeError('canonicalJson: non-finite numbers are not allowed');
		}
		if (value === undefined) return 'null';
		return JSON.stringify(value);
	}
	if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
	const entries = Object.keys(value as Record<string, unknown>)
		.filter((k) => (value as Record<string, unknown>)[k] !== undefined)
		.sort()
		.map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`);
	return `{${entries.join(',')}}`;
}

/** What a signature commits to: the form identity plus its answers. */
export function signedContent(formKey: string, formRevision: string, formData: unknown) {
	return canonicalJson({formData, formKey, formRevision});
}
