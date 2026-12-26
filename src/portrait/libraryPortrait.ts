export interface LibraryPortrait {
	id: string
	name: string
	group: string
	artist: string
	license: string
	width: number
	height: number
}

export const portraitUrl = (id: string): string => `/portraits/${id}.webp`

export function filterPortraits(portraits: LibraryPortrait[], group: string, query: string): LibraryPortrait[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean)
	return portraits.filter((portrait) => {
		const text = `${portrait.name} ${portrait.group}`.toLowerCase()
		return (!group || portrait.group === group) && words.every((word) => text.includes(word))
	})
}
