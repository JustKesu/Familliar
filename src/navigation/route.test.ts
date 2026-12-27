import { describe, expect, it } from 'vitest'
import { formatRoute, parseRoute, type Route } from './route'

describe('route parse/format round trip', () => {
	const cases: { route: Route; hash: string }[] = [
		{ route: { view: 'list' }, hash: '#/' },
		{ route: { view: 'new' }, hash: '#/new' },
		{ route: { view: 'sheet', id: 'abc-123' }, hash: '#/character/abc-123' },
		{ route: { view: 'edit', id: 'abc-123' }, hash: '#/character/abc-123/edit' },
		{ route: { view: 'level-up', id: 'abc-123' }, hash: '#/character/abc-123/level-up' },
		{ route: { view: 'level-up', id: 'abc-123', levelClass: { className: 'Sorcerer', classSource: 'XPHB' } }, hash: '#/character/abc-123/level-up/Sorcerer/XPHB' },
		{ route: { view: 'level-up', id: 'abc', levelClass: { className: 'Blood Hunter', classSource: 'A/B' } }, hash: '#/character/abc/level-up/Blood%20Hunter/A%2FB' },
		{ route: { view: 'markup-demo' }, hash: '#/markup-demo' },
		{ route: { view: 'dm', tab: 'encounters' }, hash: '#/dm' },
		{ route: { view: 'dm', tab: 'bestiary' }, hash: '#/dm/bestiary' },
		{ route: { view: 'dm', tab: 'npcs' }, hash: '#/dm/npcs' },
		{ route: { view: 'dm', tab: 'npcs', newNpc: true }, hash: '#/dm/npcs/new' },
		{ route: { view: 'dm', tab: 'encounters', encounter: 'new' }, hash: '#/dm/encounter/new' },
		{ route: { view: 'dm', tab: 'encounters', generate: true }, hash: '#/dm/generate' },
		{ route: { view: 'dm', tab: 'encounters', generate: { id: 'e 1' } }, hash: '#/dm/generate/e%201' },
		{ route: { view: 'dm', tab: 'encounters', encounter: { id: 'enc-1' } }, hash: '#/dm/encounter/enc-1' },
		{ route: { view: 'dm', tab: 'encounters', encounter: { id: 'a/b c' } }, hash: '#/dm/encounter/a%2Fb%20c' },
		{ route: { view: 'dm', tab: 'encounters', encounter: { id: 'enc-1', run: true } }, hash: '#/dm/encounter/enc-1/run' },
	]

	for (const { route, hash } of cases) {
		it(`round-trips ${JSON.stringify(route)}`, () => {
			expect(formatRoute(route)).toBe(hash)
			expect(parseRoute(hash)).toEqual(route)
		})
	}

	it('parses "" the same as "#/"', () => {
		expect(parseRoute('')).toEqual({ view: 'list' })
	})

	it('round-trips an id that needs URL-encoding', () => {
		const route: Route = { view: 'sheet', id: 'a/b c' }
		const hash = formatRoute(route)
		expect(parseRoute(hash)).toEqual(route)
	})
})

describe('route parse — invalid and trailing-slash hashes fall back to the list', () => {
	const invalid = [
		'#/character',
		'#/character/',
		'#/character/abc/',
		'#/character/abc/edit/',
		'#/character/abc/level-up/',
		'#/character/abc/level-up/Sorcerer',
		'#/character/abc/level-up/Sorcerer/XPHB/',
		'#/character//edit',
		'#/nope',
		'#/new/',
		'#/markup-demo/',
		'#/dm/',
		'#/dm/bestiary/',
		'#/dm/nope',
		'#/dm/encounter',
		'#/dm/encounter/',
		'#/dm/encounter/new/',
		'#/dm/encounter/abc/edit',
		'#/dm/encounter/abc/run/',
		'#/dm/encounter/new/run',
		'#character/abc',
		'#/character/%',
		'#/character/abc/level-up/Blood%2/XPHB',
	]

	for (const hash of invalid) {
		it(`treats ${JSON.stringify(hash)} as the list`, () => {
			expect(parseRoute(hash)).toEqual({ view: 'list' })
		})
	}

	it('D513: a wizard opened from a fight carries the fight; no other view does', () => {
		for (const route of [
			{ view: 'level-up', id: 'a b', fight: 'enc/1' },
			{ view: 'level-up', id: 'abc', levelClass: { className: 'Blood Hunter', classSource: 'XPHB' }, fight: 'enc' },
			{ view: 'edit', id: 'abc', fight: 'enc' },
		] as const) {
			expect(parseRoute(formatRoute(route))).toEqual(route)
		}
		for (const hash of ['#/character/abc?fight=enc', '#/dm?fight=enc', '#/character/abc/edit?fight=', '#/character/abc/edit?fight=%']) {
			expect(parseRoute(hash)).toEqual({ view: 'list' })
		}
	})
})
