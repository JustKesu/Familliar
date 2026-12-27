import { topCrop, sourceRect } from '../portrait/cropMath'
import { portraitUrl, type LibraryPortrait } from '../portrait/libraryPortrait'
import { renderPortrait } from '../portrait/renderPortrait'

/** Only species the library really shows. The others (Tiefling, Halfling, Drow…) keep the letter: a wrong picture is worse than none (D43). */
const GROUPS: [RegExp, string][] = [
	[/^Human\b/, 'Humans'],
	[/^Kalashtar\b/, 'Humans'],
	[/^Elf\b(?!.*Drow)/, 'Elves'],
	[/^Eladrin\b/, 'Elves'],
	[/^Khoravar\b/, 'Elves'],
	[/^Dwarf\b/, 'Dwarves'],
	[/^Orc\b/, 'Orcs'],
	[/^Goblin\b/, 'Goblins'],
	[/^Dragonborn\b/, 'Dragonfolk'],
	[/^Lizardfolk\b/, 'Lizardfolk'],
]

export async function portraitsFor(species: string): Promise<LibraryPortrait[]> {
	const group = GROUPS.find(([name]) => name.test(species))?.[1]
	if (!group) return []
	try {
		const { default: portraits } = await import('../portrait/portraitLibrary.json')
		return portraits.filter((portrait) => portrait.group === group)
	} catch {
		return []
	}
}

/** A portrait is a bonus: a picture that does not load or a name on no list leaves the character without one, never without a save. */
export async function drawPortrait(answer: unknown, offered: readonly LibraryPortrait[]): Promise<string | undefined> {
	const name = isRecord(answer) && typeof answer.portrait === 'string' ? answer.portrait.trim().toLowerCase() : ''
	const picked = offered.find((portrait) => portrait.name.toLowerCase() === name)
	if (!picked) return undefined
	try {
		const image = new Image()
		image.src = portraitUrl(picked.id)
		await image.decode()
		const size = { width: image.naturalWidth, height: image.naturalHeight }
		return renderPortrait(image, sourceRect(size, topCrop(size)), getComputedStyle(document.documentElement).getPropertyValue('--surface').trim())
	} catch {
		return undefined
	}
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
