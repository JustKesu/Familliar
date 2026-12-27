// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { useEffect, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadChosenClassFeatureChoices } from '../classFeatureChoices/classFeatureChoiceData'
import { loadChosenClassOptionalFeatures, loadChosenOptionalFeatureOptions, loadGrantedOptions } from '../optionalFeatures/optionalFeatureData'
import { loadFeatGrantedSpells } from '../spells/featSpells'
import { loadOptionalFeatureGrantedSpells } from '../spells/optionalFeatureSpells'
import { loadRaceSpells } from '../spells/raceSpells'
import type { Character } from '../storage/character'
import { loadAcFormulaKeys } from './armourClassData'
import { loadClassAndSubclassSpellInfo } from './combinedSpells'
import { loadDamageResponseData } from './damageResponseData'
import { loadGrantedClassFeatures } from './grantedClassFeatures'
import { loadGrantedSenses } from './grantedSenses'
import { loadOptionOwners } from './optionOwners'
import { loadSpeciesTraits } from './speciesTraitNames'
import { useCharacterBuild, useSheetLoads } from './useSheetLoads'
import { loadWeaponAttackData } from './weaponAttackData'

afterEach(() => {
	cleanup()
	vi.unstubAllGlobals()
})

const XPHB = 'XPHB'
const CHARACTER: Character = {
	id: 'c',
	name: 'Load reader',
	classes: [
		{ className: 'Warlock', classSource: XPHB, subclass: 'Fiend Patron', level: 5 },
		{ className: 'Druid', classSource: XPHB, subclass: 'Circle of the Land', level: 10 },
	],
	species: { name: 'Dwarf', source: XPHB },
	background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
	inventory: [{ name: 'Longsword', source: XPHB, quantity: 1 }],
	play: { circleLand: 'Arid Land' },
}

/** Everything useCharacterBuild leaves out, each with a value a load would notice. */
const PLAY_ONLY = {
	top: { currentHp: 3, currencyCopper: 500, appearance: 'a', backstory: 'b', notes: 'n', portrait: 'p' },
	play: {
		temporaryHitPoints: 4,
		deathSaves: { successes: 1, failures: 1 },
		resourceUses: { 'Wild Shape': 1 },
		spentSpellSlots: { ordinary: { 1: 1 } },
		spentHitDice: { 'Druid|XPHB': 1 },
		concentratingOn: { name: 'Bless', source: XPHB },
		heroicInspiration: true,
		conditions: ['Prone'],
		exhaustion: 1,
		portentDice: [null],
		soulTrinkets: 1,
	},
}

describe('useCharacterBuild (D514)', () => {
	it('keeps the same object while only play fields change and passes any other change on', () => {
		const { result, rerender } = renderHook(({ character }) => useCharacterBuild(character), { initialProps: { character: CHARACTER } })
		const first = result.current
		rerender({ character: { ...CHARACTER, ...PLAY_ONLY.top, play: { ...CHARACTER.play, ...PLAY_ONLY.play } } as Character })
		expect(result.current).toBe(first)
		const otherLand = { ...CHARACTER, play: { circleLand: 'Polar Land' } } as Character
		rerender({ character: otherLand })
		expect(result.current).toBe(otherLand)
		const otherItems = { ...otherLand, inventory: [] }
		rerender({ character: otherItems })
		expect(result.current).toBe(otherItems)
	})

	it('leaves out only fields that no load of the sheet reads', async () => {
		vi.stubGlobal('fetch', async (path: string) => ({ ok: true, status: 200, json: async () => JSON.parse(readFileSync(path.replace(/^\//, ''), 'utf8')) as unknown }))
		const read = new Set<string>()
		function watched<T extends object>(target: T, ignored: object): T {
			return new Proxy(target, {
				get(object, key, receiver) {
					if (typeof key === 'string' && key in ignored) read.add(key)
					return Reflect.get(object, key, receiver) as unknown
				},
			})
		}
		const character = watched({ ...CHARACTER, play: watched({ ...CHARACTER.play }, PLAY_ONLY.play) } as Character, PLAY_ONLY.top)
		await Promise.all([
			loadClassAndSubclassSpellInfo(character, null),
			loadFeatGrantedSpells(character),
			loadChosenClassOptionalFeatures(character.classes, character.optionalFeatureChoices ?? []),
			loadOptionOwners(character.classes),
			loadChosenOptionalFeatureOptions(character.optionalFeatureChoices ?? [], character.fightingStyles),
			loadGrantedOptions(character),
			loadOptionalFeatureGrantedSpells(character),
			loadRaceSpells(character),
			loadGrantedSenses(character),
			loadChosenClassFeatureChoices(character),
			loadGrantedClassFeatures(character),
			loadSpeciesTraits(character),
			loadAcFormulaKeys(character, false),
			loadWeaponAttackData(character),
			loadDamageResponseData(character),
		])
		expect([...read]).toEqual([])
	}, 30_000)
})

describe('useSheetLoads (D514)', () => {
	/** Three loads, each writing its own state, as the sheet has thirteen; `drawn` holds what every render showed. */
	function useThree(promises: Promise<string>[], drawn: string[]): void {
		const load = useSheetLoads()
		const [a, setA] = useState('-')
		const [b, setB] = useState('-')
		const [c, setC] = useState('-')
		useEffect(() => load(promises[0], setA, () => setA('failed')), [promises])
		useEffect(() => load(promises[1], setB, () => setB('failed')), [promises])
		useEffect(() => load(promises[2], setC, () => setC('failed')), [promises])
		drawn.push(a + b + c)
	}
	const tick = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)))

	it('shows loads that are already in memory in one render, a failed one included', async () => {
		const drawn: string[] = []
		const promises = [Promise.resolve('1'), Promise.reject<string>(new Error('no')), Promise.resolve().then(() => '3')]
		renderHook(() => useThree(promises, drawn))
		await tick()
		expect(drawn).toEqual(['---', '1failed3'])
	})

	it('does not hold finished loads back for one still on the network', async () => {
		const drawn: string[] = []
		let arrive = (_: string) => {}
		const promises = [Promise.resolve('1'), Promise.resolve('2'), new Promise<string>((resolve) => (arrive = resolve))]
		renderHook(() => useThree(promises, drawn))
		await tick()
		expect(drawn.at(-1)).toBe('12-')
		arrive('3')
		await tick()
		expect(drawn.at(-1)).toBe('123')
	})

	it('drops what a replaced character still had on the way', async () => {
		const drawn: string[] = []
		let arrive = (_: string) => {}
		const old = [new Promise<string>((resolve) => (arrive = resolve)), Promise.resolve('2'), Promise.resolve('3')]
		const { rerender } = renderHook(({ promises }) => useThree(promises, drawn), { initialProps: { promises: old } })
		rerender({ promises: ['x', 'y', 'z'].map((value) => Promise.resolve(value)) })
		arrive('1')
		await tick()
		expect(drawn.at(-1)).toBe('xyz')
		expect(drawn.some((text) => /[123]/.test(text))).toBe(false)
	})
})
