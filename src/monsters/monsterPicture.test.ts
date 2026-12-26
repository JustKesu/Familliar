import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import portraits from '../portrait/portraitLibrary.json'
import type { Monster } from './monsterData'
import { MONSTER_PICTURES, monsterPicture } from './monsterPicture'

it('every row names a real monster and a picture in the library', () => {
	const monsters = JSON.parse(readFileSync('data/monsters.json', 'utf8')) as Monster[]
	const names = new Set(monsters.map(({ name }) => name))
	const ids = new Set(portraits.map(({ id }) => id))
	for (const [name, id] of Object.entries(MONSTER_PICTURES)) {
		expect(names, name).toContain(name)
		expect(ids, id).toContain(id)
	}
})

it('a monster without its own picture gets none', () => {
	expect(monsterPicture('Ogre')).toBe('/portraits/monsters-ogre.webp')
	expect(monsterPicture('Ogre Zombie')).toBeUndefined()
	expect(monsterPicture('constructor')).toBeUndefined()
	expect(monsterPicture(undefined)).toBeUndefined()
})
