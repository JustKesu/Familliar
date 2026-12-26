import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { portraitsFor } from '../npcGen/aiPortrait'
import { topCrop } from './cropMath'
import { filterPortraits } from './libraryPortrait'
import portraits from './portraitLibrary.json'

describe('portrait library', () => {
	it('has one image file and one credits line per entry, and nothing without a license', () => {
		const files = readdirSync('public/portraits').filter((name) => name.endsWith('.webp'))
		expect(files.sort()).toEqual(portraits.map(({ id }) => `${id}.webp`).sort())
		const credits = readFileSync('public/portraits/CREDITS.txt', 'utf8').split('\n')
		for (const { id, artist, license } of portraits) {
			expect(credits).toContain(`${id}.webp | ${artist} | ${license}`)
			expect(['GNU GPL v2+', 'CC BY-SA 4.0']).toContain(license)
			expect(artist).toMatch(/\S/)
		}
	})

	it('filters by group and by every word of the search', () => {
		expect(filterPortraits(portraits, 'Elves', '').every(({ group }) => group === 'Elves')).toBe(true)
		expect(filterPortraits(portraits, '', 'mage FEMALE red').map(({ id }) => id)).toEqual(['humans-mage-red-female'])
		expect(filterPortraits(portraits, 'Elves', 'lich')).toEqual([])
	})

	it('offers the AI only pictures of the same species', async () => {
		const groups = async (species: string) => [...new Set((await portraitsFor(species)).map(({ group }) => group))]
		expect(await groups('Elf; High Elf Lineage')).toEqual(['Elves'])
		expect(await groups('Dragonborn (Red)')).toEqual(['Dragonfolk'])
		for (const species of ['Elf; Drow Lineage', 'Tiefling; Infernal Legacy', 'Halfling', 'Hobgoblin']) expect(await groups(species)).toEqual([])
	})

	it('starts the crop at the top of a tall figure', () => {
		expect(topCrop({ width: 200, height: 400 })).toEqual({ zoom: 1, cx: 100, cy: 100 })
	})
})
