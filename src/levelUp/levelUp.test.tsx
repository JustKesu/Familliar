// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { levelGainsFor, type LevelGains, type LevelUpClass } from './levelGains'
import { CLASSES, RESOLVER } from './levelGains.fixtures'
import { levelUpStepConditions, unknownLevelUpSteps } from './levelUpSteps'
import { heldPicksFrom, overwrittenHeldPicks } from './heldPicks'
import { LevelUpButton } from './LevelUpButton'
import { emptyWizardData, isStepComplete, saveCharacter, visibleSteps, wizardDataFromCharacter } from '../creation/wizardState'
import type { Character, CharacterClassFeatureChoice, FeatAsiChoice } from '../storage/character'
import type { CharacterStore } from '../storage/characterStore'

/* Build order step 8, slice 8d3: the Level up button and the walk it opens. */

afterEach(cleanup)

function single(className: string, subclass: string | null, level: number): Character {
	return { id: 'c1', name: 'Aria', classes: [{ className, classSource: 'XPHB', subclass, level }] }
}

function gainsOf(character: Character): LevelGains {
	return levelGainsFor(character, character.classes[0], CLASSES, RESOLVER)
}

function walkedSteps(character: Character): readonly string[] {
	const gains = gainsOf(character)
	return visibleSteps({ ...levelUpStepConditions(gains), characterLevel: gains.level })
}

async function fixtureGains(character: Character, target: LevelUpClass): Promise<LevelGains> {
	return levelGainsFor(character, target, CLASSES, RESOLVER)
}

async function noNewClasses(): Promise<[]> {
	return []
}

describe('which steps a level up walks', () => {
	it('walks the feat/ASI step for a Fighter going from 3 to 4', () => {
		expect(walkedSteps(single('Fighter', 'Champion', 3))).toEqual(['class', 'featAsi', 'hitPoints', 'review'])
	})

	it('walks only hit points and review for a Fighter going from 4 to 5, and lists Extra Attack as granted', () => {
		const fighter = single('Fighter', 'Champion', 4)
		expect(walkedSteps(fighter)).toEqual(['hitPoints', 'review'])
		expect(gainsOf(fighter).newFeatures.map((feature) => feature.name)).toEqual(['Extra Attack'])
	})

	it('walks the class step for a character reaching its subclass level', () => {
		expect(walkedSteps(single('Cleric', null, 2))).toContain('class')
	})

	it('walks an unknown step rather than hiding it, with the reason the app cannot answer', () => {
		const gains = gainsOf(single('Fighter', 'Psi Warrior', 4))
		const steps = visibleSteps(levelUpStepConditions(gains))
		expect(steps).toContain('class')
		expect(steps).toContain('spells')
		expect(unknownLevelUpSteps(gains).class).toContain('Psi Warrior')
	})
})

describe('LevelUpButton', () => {
	it('offers no usable button at level 20 and says why, without asking the data', () => {
		const loadGains = vi.fn(fixtureGains)
		render(<LevelUpButton character={single('Fighter', 'Champion', 20)} onLevelUp={() => {}} loadGains={loadGains} />)

		const button = screen.getByRole('button', { name: /level up/i })
		expect((button as HTMLButtonElement).disabled).toBe(true)
		expect(button.textContent).toContain('Level 20 is the highest character level')
		expect(button.title).toBe('Maximum level')
		expect(loadGains).not.toHaveBeenCalled()
	})

	it('keeps the maximum-level tooltip off a button that is only unavailable for another reason', async () => {
		const noHistory: Character = {
			id: 'c3',
			name: 'Cal',
			classes: [
				{ className: 'Fighter', classSource: 'XPHB', subclass: 'Champion', level: 3 },
				{ className: 'Rogue', classSource: 'XPHB', subclass: 'Thief', level: 2 },
			],
		}
		render(<LevelUpButton character={noHistory} onLevelUp={() => {}} loadGains={fixtureGains} />)

		const button = await screen.findByRole('button', { name: /no level history/i })
		expect((button as HTMLButtonElement).disabled).toBe(true)
		expect(button.hasAttribute('title')).toBe(false)
	})

	it('F-10: a held class whose load rejects disables only its own row, the other class and "+ New class…" stay reachable', async () => {
		const multiclass: Character = {
			id: 'c4',
			name: 'Dee',
			classes: [
				{ className: 'Fighter', classSource: 'XPHB', subclass: 'Champion', level: 3 },
				{ className: 'Rogue', classSource: 'XPHB', subclass: 'Thief', level: 2 },
			],
			levelOrder: [
				{ className: 'Fighter', classSource: 'XPHB' },
				{ className: 'Fighter', classSource: 'XPHB' },
				{ className: 'Fighter', classSource: 'XPHB' },
				{ className: 'Rogue', classSource: 'XPHB' },
				{ className: 'Rogue', classSource: 'XPHB' },
			],
		}
		const loadGains = vi.fn(async (character: Character, target: LevelUpClass) => {
			if (target.className === 'Rogue') throw new Error('offline')
			return fixtureGains(character, target)
		})
		render(<LevelUpButton character={multiclass} onLevelUp={() => {}} loadGains={loadGains} loadNewClasses={noNewClasses} />)

		const user = userEvent.setup()
		await user.click(await screen.findByRole('button', { name: 'Level up to 6' }))
		const rogue = screen.getByRole('button', { name: 'Rogue 2 → 3' }) as HTMLButtonElement
		expect(rogue.disabled).toBe(true)
		expect(rogue.title).toContain('offline')
		expect((screen.getByRole('button', { name: 'Fighter 3 → 4' }) as HTMLButtonElement).disabled).toBe(false)
		expect((screen.getByRole('button', { name: '+ New class…' }) as HTMLButtonElement).disabled).toBe(false)
	})

	it('F-10: when every held class fails to load the button stays usable for "+ New class…"', async () => {
		const failing = vi.fn(async () => {
			throw new Error('offline')
		})
		render(<LevelUpButton character={single('Fighter', 'Champion', 4)} onLevelUp={() => {}} loadGains={failing} loadNewClasses={noNewClasses} />)

		const user = userEvent.setup()
		await user.click(await screen.findByRole('button', { name: 'Level up to 5' }))
		expect((screen.getByRole('button', { name: 'Fighter 4 → 5' }) as HTMLButtonElement).disabled).toBe(true)
		expect((screen.getByRole('button', { name: '+ New class…' }) as HTMLButtonElement).disabled).toBe(false)
	})

	it('D329: offers no usable button for a multiclass character without a level history and says why', async () => {
		const multiclass: Character = {
			id: 'c2',
			name: 'Bree',
			classes: [
				{ className: 'Fighter', classSource: 'XPHB', subclass: 'Champion', level: 3 },
				{ className: 'Rogue', classSource: 'XPHB', subclass: 'Thief', level: 2 },
			],
		}
		render(<LevelUpButton character={multiclass} onLevelUp={() => {}} loadGains={fixtureGains} />)

		const button = await screen.findByRole('button', { name: /no level history/i })
		expect((button as HTMLButtonElement).disabled).toBe(true)
		expect(button.textContent).toContain('Cannot tell which class each level came from (no level history).')
	})

	it('hands the next level’s gains to the walk when clicked', async () => {
		const onLevelUp = vi.fn()
		render(<LevelUpButton character={single('Fighter', 'Champion', 4)} onLevelUp={onLevelUp} loadGains={fixtureGains} loadNewClasses={noNewClasses} />)

		const user = userEvent.setup()
		await user.click(await screen.findByRole('button', { name: 'Level up to 5' }))
		// D330: a single class opens the class window too.
		await user.click(screen.getByRole('button', { name: 'Fighter 4 → 5' }))
		expect(onLevelUp).toHaveBeenCalledWith(expect.objectContaining({ level: 5, unresolved: null }))
	})
})

describe('the hit points step during a level up', () => {
	/* Build order step 8, slice 8d5: a level-up walk asks about only the new level, leaving older levels without a stored entry on their D92 defaults. */
	it('completes once the single new-level entry is recorded, for a character with no stored hit point history', () => {
		const character = single('Fighter', 'Champion', 9)
		const gains = gainsOf(character)
		const conditions = { ...levelUpStepConditions(gains), characterLevel: 10, hitDieFaces: 10 }
		expect(conditions.levelUpTargetLevel).toBe(10)

		const seed = wizardDataFromCharacter(character, { subclasses: [], spellLevels: [] })
		expect(isStepComplete('hitPoints', seed, conditions)).toBe(false)

		const withNewLevel = { ...seed, hitPointLevels: [...seed.hitPointLevels, { level: 10, kind: 'average' as const, dieResult: 6 }] }
		expect(isStepComplete('hitPoints', withNewLevel, conditions)).toBe(true)
	})
})

describe('saving a level up', () => {
	function store(): CharacterStore {
		return {
			create: vi.fn(),
			update: vi.fn((id: string) => ({ id, name: 'Aria', classes: [] })),
		} as unknown as CharacterStore
	}

	/** A level-3 Fighter whose creation-time picks carry no level. */
	function storedFighter(): Character {
		return {
			...single('Fighter', 'Champion', 3),
			classSkills: ['athletics', 'perception'],
			masteries: [{ name: 'Longsword' }, { name: 'Greataxe' }, { name: 'Shortbow' }],
			expertiseSkills: [],
			optionalFeatureChoices: [{ featureType: 'EI', choices: [{ name: 'Agonizing Blast' }] }],
			hitPointLevels: [
				{ level: 2, kind: 'average', dieResult: 6 },
				{ level: 3, kind: 'average', dieResult: 6 },
			],
		}
	}

	const lookups = { subclasses: [{ name: 'Champion', source: 'XPHB', featureType: null }], spellLevels: [] }

	function levelledData(character: Character) {
		const seed = wizardDataFromCharacter(character, lookups)
		return {
			...seed,
			classChoice: { className: 'Fighter', classSource: 'XPHB', level: 4 },
			masteries: [...seed.masteries, 'Rapier'],
			classOptionalFeatureChoices: [{ featureType: 'EI', choices: [{ name: 'Agonizing Blast' }, { name: 'Repelling Blast' }] }],
			// Annotated, not inferred: the overwrite cases below replace this with a `feat` pick, which a literal 'asi' type would refuse.
			featAsiChoices: [{ level: 4, kind: 'asi', increases: { strength: 2 } }] as FeatAsiChoice[],
			hitPointLevels: [...seed.hitPointLevels, { level: 4, kind: 'roll' as const, dieResult: 7 }],
		}
	}

	function conditions(character: Character) {
		return { ...levelUpStepConditions(gainsOf(character)), featAsiEligibleLevelCount: 1, characterLevel: 4, hitDieFaces: 10 }
	}

	it('writes the new level once, and every pick made during the walk carries that level', () => {
		const characterStore = store()
		const character = storedFighter()

		saveCharacter(characterStore, levelledData(character), undefined, conditions(character), undefined, character, 4)

		expect(characterStore.update).toHaveBeenCalledTimes(1)
		const input = vi.mocked(characterStore.update).mock.calls[0][1]
		expect(input.classes).toEqual([{ className: 'Fighter', classSource: 'XPHB', subclass: 'Champion', level: 4 }])
		// Creation-time picks keep carrying no level; 8e tells the two apart by exactly that.
		expect(input.masteries).toEqual([{ name: 'Longsword' }, { name: 'Greataxe' }, { name: 'Shortbow' }, { name: 'Rapier', level: 4 }])
		expect(input.optionalFeatureChoices).toEqual([
			{ featureType: 'EI', choices: [{ name: 'Agonizing Blast' }, { name: 'Repelling Blast', level: 4 }] },
		])
		expect(input.hitPointLevels).toContainEqual({ level: 4, kind: 'roll', dieResult: 7 })
	})

	/* D107: currentHp raises by exactly the caller-resolved maxHp delta, never up to the new max. */
	describe('currentHp (D107)', () => {
		it('raises currentHp by exactly the given delta when the character already has one below max', () => {
			const characterStore = store()
			const character = { ...storedFighter(), currentHp: 20 }

			saveCharacter(characterStore, levelledData(character), undefined, conditions(character), undefined, character, 4, 28)

			const input = vi.mocked(characterStore.update).mock.calls[0][1]
			expect(input.currentHp).toBe(28)
		})

		it('leaves currentHp unset for a character that never had one, even when a default is given', () => {
			const characterStore = store()
			const character = storedFighter()
			expect(character.currentHp).toBeUndefined()

			saveCharacter(characterStore, levelledData(character), undefined, conditions(character), undefined, character, 4)

			const input = vi.mocked(characterStore.update).mock.calls[0][1]
			expect(input.currentHp).toBeUndefined()
		})

		it('leaves currentHp as it was when no default is given (caller could not resolve maxHp)', () => {
			const characterStore = store()
			const character = { ...storedFighter(), currentHp: 20 }

			saveCharacter(characterStore, levelledData(character), undefined, conditions(character), undefined, character, 4)

			const input = vi.mocked(characterStore.update).mock.calls[0][1]
			expect(input.currentHp).toBe(20)
		})
	})

	it('refuses a walk that does not raise the character by exactly one level', () => {
		const characterStore = store()
		const character = storedFighter()
		const levelled = levelledData(character)
		const data = {
			...levelled,
			classChoice: { className: 'Fighter', classSource: 'XPHB', level: 5 },
			hitPointLevels: [...levelled.hitPointLevels, { level: 5, kind: 'average' as const, dieResult: 6 }],
		}

		expect(() =>
			saveCharacter(characterStore, data, undefined, { ...conditions(character), characterLevel: 5 }, undefined, character, 4),
		).toThrow(/exactly one level/)
		expect(characterStore.update).not.toHaveBeenCalled()
	})

	/* D108: a level that grants no subclass or fighting style (Fighter 4) must not let a walk overwrite either, nor drop any other earlier pick. */
	describe('refuses a walk that changes a pick made at an earlier level', () => {
		function heldFighter(): Character {
			return {
				...storedFighter(),
				fightingStyles: [{ className: 'Fighter', classSource: 'XPHB', name: 'Defense' }],
				expertiseSkills: [{ name: 'athletics' }],
				featAsiChoices: [{ level: 4, kind: 'asi', increases: { strength: 2 } }],
				optionalFeatureChoices: [{ featureType: 'EI', choices: [{ name: 'Agonizing Blast' }, { name: 'Repelling Blast' }] }],
			}
		}

		const overwrites: [string, (data: ReturnType<typeof levelledData>) => ReturnType<typeof levelledData>][] = [
			['the subclass', (data) => ({ ...data, subclass: { name: 'Battle Master', source: 'XPHB', featureType: 'MV:B' } })],
			// D345 (F-20b): the Fighter may swap its style for another, but not leave the step without one.
			['the fighting style, removed', (data) => ({ ...data, fightingStyle: null })],
			['a class skill', (data) => ({ ...data, classSkills: ['athletics', 'intimidation'] })],
			['a weapon mastery', (data) => ({ ...data, masteries: ['Longsword', 'Greataxe', 'Rapier'] })],
			['an expertise', (data) => ({ ...data, expertiseSkills: ['perception'] })],
			['a feat/ASI pick', (data) => ({ ...data, featAsiChoices: [{ level: 4, kind: 'feat' as const, name: 'Alert', source: 'XPHB' }] })],
			[
				// D345 allows one swap per kind, so two lost picks are the overwrite.
				'a class optional-feature pick',
				(data) => ({ ...data, classOptionalFeatureChoices: [{ featureType: 'EI', choices: [{ name: 'Armor of Shadows' }] }] }),
			],
		]

		it.each(overwrites)('%s', (_label, change) => {
			const characterStore = store()
			const character = heldFighter()

			expect(() =>
				saveCharacter(characterStore, change(levelledData(character)), undefined, conditions(character), undefined, character, 4),
			).toThrow(/cannot change one made at an earlier level/)
			expect(characterStore.update).not.toHaveBeenCalled()
		})

		it('a subclass optional-feature pick or a class feature choice', () => {
			const character: Character = {
				...single('Fighter', 'Battle Master', 3),
				optionalFeatureChoices: [{ featureType: 'MV:B', choices: [{ name: 'Trip Attack' }, { name: 'Riposte' }] }],
				classFeatureChoices: [{ className: 'Fighter', classSource: 'XPHB', featureName: 'Test Order', grantedAtLevel: 1, optionName: 'First' }],
			}
			const seed = wizardDataFromCharacter(character, { subclasses: [{ name: 'Battle Master', source: 'XPHB', featureType: 'MV:B' }], spellLevels: [] })
			const data = { ...seed, classChoice: { className: 'Fighter', classSource: 'XPHB', level: 4 } }

			expect(overwrittenHeldPicks(character, data)).toEqual([])
			// D345 (F-20b): one maneuver may be replaced per level up, not two.
			expect(overwrittenHeldPicks(character, { ...data, optionalFeatureChoices: ['Trip Attack', 'Parry'] })).toEqual([])
			expect(overwrittenHeldPicks(character, { ...data, optionalFeatureChoices: ['Parry', 'Feinting Attack'] })).toEqual(['option Trip Attack', 'option Riposte'])
			expect(
				overwrittenHeldPicks(character, { ...data, classFeatureChoices: [{ ...character.classFeatureChoices![0], optionName: 'Second' }] }),
			).toEqual(['Test Order First'])
		})

		it('D463: one arcanum may be replaced by another of its level, never two and never left empty', () => {
			const WARLOCK = { className: 'Warlock', classSource: 'XPHB' }
			const arcanum = (spellLevel: number, optionName: string) => ({ ...WARLOCK, featureName: `Mystic Arcanum (level ${spellLevel} spell)`, grantedAtLevel: 2 * spellLevel - 1, optionName, optionSource: 'XPHB' })
			const warlock: Character = { id: 'w', name: 'Vera', classes: [{ ...WARLOCK, subclass: null, level: 13 }], classFeatureChoices: [arcanum(6, 'Eyebite'), arcanum(7, 'Plane Shift')] }
			const now = (choices: CharacterClassFeatureChoice[]) => ({ ...emptyWizardData(), classChoice: { ...WARLOCK, level: 14 }, classFeatureChoices: choices })
			expect(overwrittenHeldPicks(warlock, now([arcanum(6, 'True Seeing'), arcanum(7, 'Plane Shift')]))).toEqual([])
			expect(overwrittenHeldPicks(warlock, now([arcanum(6, 'True Seeing'), arcanum(7, 'Forcecage')]))).toHaveLength(2)
			expect(overwrittenHeldPicks(warlock, now([arcanum(7, 'Plane Shift')]))).toHaveLength(1)
		})

		it('D345 (F-20b): the Fighter may replace its own style, a Paladin may not', () => {
			const fighterWithStyle: Character = { ...single('Fighter', 'Champion', 4), fightingStyles: [{ className: 'Fighter', classSource: 'XPHB', name: 'Archery' }] }
			const seed = wizardDataFromCharacter(fighterWithStyle, { subclasses: [], spellLevels: [] })
			const data = { ...seed, classChoice: { className: 'Fighter', classSource: 'XPHB', level: 5 } }
			expect(overwrittenHeldPicks(fighterWithStyle, { ...data, fightingStyle: 'Defense' })).toEqual([])
			expect(overwrittenHeldPicks(fighterWithStyle, { ...data, fightingStyle: null })).toEqual(['fighting style Archery'])

			const paladin: Character = { ...single('Paladin', 'Oath of Devotion', 4), fightingStyles: [{ className: 'Paladin', classSource: 'XPHB', name: 'Archery' }] }
			const paladinData = { ...wizardDataFromCharacter(paladin, { subclasses: [], spellLevels: [] }), classChoice: { className: 'Paladin', classSource: 'XPHB', level: 5 } }
			expect(overwrittenHeldPicks(paladin, { ...paladinData, fightingStyle: 'Defense' })).toEqual(['fighting style Archery'])

			// F-22 item 6: an untagged pre-58 style is not the Fighter's own, so it stays locked.
			const untagged: Character = { ...single('Fighter', 'Champion', 4), fightingStyles: [{ name: 'Archery' }] }
			const untaggedData = { ...wizardDataFromCharacter(untagged, { subclasses: [], spellLevels: [] }), classChoice: { className: 'Fighter', classSource: 'XPHB', level: 5 } }
			expect(heldPicksFrom(untagged, null).swappableFightingStyle).toBeNull()
			expect(heldPicksFrom(fighterWithStyle, null).swappableFightingStyle).toBe('Archery')
			expect(overwrittenHeldPicks(untagged, { ...untaggedData, fightingStyle: 'Defense' })).toEqual(['fighting style Archery'])
		})

		it('a feat/ASI pick or a class optional-feature pick', () => {
			const character: Character = {
				...single('Warlock', null, 4),
				optionalFeatureChoices: [{ featureType: 'EI', choices: [{ name: 'Agonizing Blast' }, { name: 'Armor of Shadows' }] }],
				featAsiChoices: [{ level: 4, kind: 'asi', increases: { charisma: 2 } }],
			}
			const seed = wizardDataFromCharacter(character, { subclasses: [], spellLevels: [] })
			const data = { ...seed, classChoice: { className: 'Warlock', classSource: 'XPHB', level: 5 } }

			expect(overwrittenHeldPicks(character, data)).toEqual([])
			// D345: one invocation may be replaced per level up, not two.
			expect(
				overwrittenHeldPicks(character, {
					...data,
					classOptionalFeatureChoices: [{ featureType: 'EI', choices: [{ name: 'Repelling Blast' }, { name: 'Armor of Shadows' }] }],
				}),
			).toEqual([])
			expect(
				overwrittenHeldPicks(character, {
					...data,
					classOptionalFeatureChoices: [{ featureType: 'EI', choices: [{ name: 'Repelling Blast' }] }],
				}),
			).toEqual(['class option Agonizing Blast', 'class option Armor of Shadows'])
			expect(
				overwrittenHeldPicks(character, {
					...data,
					featAsiChoices: [{ level: 4, kind: 'feat', name: 'Alert', source: 'XPHB' }],
				}),
			).toEqual(['feat/ASI level 4 ASI'])
		})

		it('still saves a walk that only adds to what the character had', () => {
			const characterStore = store()
			const character = heldFighter()
			const data = levelledData(character)

			saveCharacter(characterStore, { ...data, expertiseSkills: ['athletics', 'perception'] }, undefined, conditions(character), undefined, character, 4)
			expect(characterStore.update).toHaveBeenCalledTimes(1)
		})
	})
})
