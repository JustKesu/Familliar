/** Case, diacritics, apostrophes, hyphens and repeated spaces never decide a match: phones type ’ for ', and players leave it out ("hunters mark"). */
export function foldSearch(value: string): string {
	return value
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.replace(/['‘’ʼ´`]/g, '')
		.replace(/×/g, 'x')
		.replace(/[-‐‑–—\s]+/g, ' ')
}

/** An empty query matches everything. */
export function matchesSearch(name: string, query: string): boolean {
	return foldSearch(name).includes(foldSearch(query).trim())
}
