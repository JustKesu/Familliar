import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
	classPrereqInfoFor,
	evaluateFeatPrerequisites,
	exceedsAbilityScoreCap,
	extractSelectableFeats,
	featAbilityChoiceOptions,
	featAsiGrantsFor,
	featCampaignNote,
	featsRequiringAbilityChoice,
	featSpellcastingAbilityOptions,
	isMagicInitiateFeat,
	isValidAbilityIncrease,
	speciesPrereqInfoFor,
	type FeatEntry,
	type PrerequisiteContext,
} from './featAsiData'

/*
 * Pure-logic tests for the feat/ASI slice (D46: a script investigated the
 * data shape before this was written — scripts/investigate-feat-asi-
 * eligibility.js and scripts/investigate-feat-structured-fields.js).
 */

describe('classPrereqInfoFor — D413 subclass Spellcasting', () => {
	const classes = [
		{ entryType: 'class', name: 'Fighter', source: 'XPHB', classFeatures: [] },
		{ entryType: 'class', name: 'Barbarian', source: 'XPHB', classFeatures: [] },
		{ entryType: 'class', name: 'Wizard', source: 'XPHB', classFeatures: [], spellcastingAbility: 'int' },
		{ entryType: 'subclass', name: 'Eldritch Knight', source: 'XPHB', className: 'Fighter', classSource: 'XPHB', spellcastingAbility: 'int', casterProgression: '1/3' },
		{ entryType: 'subclass', name: 'Champion', source: 'XPHB', className: 'Fighter', classSource: 'XPHB' },
		{ entryType: 'subclass', name: 'Path of the Ancestral Guardian', source: 'XGE', className: 'Barbarian', classSource: 'XPHB', spellcastingAbility: 'wis' },
	]
	const has = (className: string, subclass: string | null) => classPrereqInfoFor(classes, className, 'XPHB', subclass)?.hasSpellcasting
	it('a caster subclass counts', () => expect(has('Fighter', 'Eldritch Knight')).toBe(true))
	it('no subclass or a non-caster subclass does not', () => {
		expect(has('Fighter', null)).toBe(false)
		expect(has('Fighter', 'Champion')).toBe(false)
	})
	it('a subclass with spellcastingAbility but no casterProgression does not (D46)', () => expect(has('Barbarian', 'Path of the Ancestral Guardian')).toBe(false))
	it('a casting base class still counts without a subclass', () => expect(has('Wizard', null)).toBe(true))
})

const classFeatures = [
	{ name: 'Ability Score Improvement', className: 'Fighter', classSource: 'XPHB', level: 4 },
	{ name: 'Ability Score Improvement', className: 'Fighter', classSource: 'XPHB', level: 6 },
	{ name: 'Ability Score Improvement', className: 'Fighter', classSource: 'XPHB', level: 8 },
	{ name: 'Epic Boon', className: 'Fighter', classSource: 'XPHB', level: 19 },
	{ name: 'Ability Score Improvement', className: 'Wizard', classSource: 'XPHB', level: 4 },
]

describe('featAsiGrantsFor', () => {
	it('finds every grant at or below the given level, sorted ascending', () => {
		expect(featAsiGrantsFor(classFeatures, 'Fighter', 'XPHB', 8)).toEqual([
			{ level: 4, kind: 'asi' },
			{ level: 6, kind: 'asi' },
			{ level: 8, kind: 'asi' },
		])
	})

	it('includes Epic Boon once the character reaches that level', () => {
		expect(featAsiGrantsFor(classFeatures, 'Fighter', 'XPHB', 19)).toEqual([
			{ level: 4, kind: 'asi' },
			{ level: 6, kind: 'asi' },
			{ level: 8, kind: 'asi' },
			{ level: 19, kind: 'epicBoon' },
		])
	})

	it('returns nothing below the class\'s first grant level', () => {
		expect(featAsiGrantsFor(classFeatures, 'Fighter', 'XPHB', 3)).toEqual([])
	})

	it('does not mix up two different classes', () => {
		expect(featAsiGrantsFor(classFeatures, 'Wizard', 'XPHB', 8)).toEqual([{ level: 4, kind: 'asi' }])
	})
})

describe('isValidAbilityIncrease', () => {
	it('accepts +2 to one ability', () => {
		expect(isValidAbilityIncrease({ strength: 2 })).toBe(true)
	})

	it('accepts +1 to two different abilities', () => {
		expect(isValidAbilityIncrease({ strength: 1, dexterity: 1 })).toBe(true)
	})

	it('rejects +1 to a single ability', () => {
		expect(isValidAbilityIncrease({ strength: 1 })).toBe(false)
	})

	it('rejects +2 to two abilities', () => {
		expect(isValidAbilityIncrease({ strength: 2, dexterity: 2 })).toBe(false)
	})

	it('rejects an empty map', () => {
		expect(isValidAbilityIncrease({})).toBe(false)
	})
})

describe('exceedsAbilityScoreCap', () => {
	it('is false when the result stays at or under 20', () => {
		expect(exceedsAbilityScoreCap({ strength: 18 }, { strength: 2 })).toBe(false)
	})

	it('is true when the result would go over 20', () => {
		expect(exceedsAbilityScoreCap({ strength: 19 }, { strength: 2 })).toBe(true)
	})

	it('checks every ability in the increase map independently', () => {
		expect(exceedsAbilityScoreCap({ strength: 20, dexterity: 10 }, { strength: 1, dexterity: 1 })).toBe(true)
	})
})

describe('featAbilityChoiceOptions', () => {
	it('returns the named abilities for a choice-shaped feat (half-feat)', () => {
		const feat: FeatEntry = { name: 'Athlete', source: 'XPHB', category: 'G', ability: [{ choose: { from: ['str', 'dex'] } }] }
		expect(featAbilityChoiceOptions(feat)).toEqual(['strength', 'dexterity'])
	})

	it('returns null for a fixed-bonus feat', () => {
		const feat: FeatEntry = { name: 'Actor', source: 'XPHB', category: 'G', ability: [{ cha: 1 } as never] }
		expect(featAbilityChoiceOptions(feat)).toBeNull()
	})

	it('returns null for a feat with no ability field at all', () => {
		const feat: FeatEntry = { name: 'Tough', source: 'XPHB', category: 'G' }
		expect(featAbilityChoiceOptions(feat)).toBeNull()
	})
})

describe('featsRequiringAbilityChoice', () => {
	it('keys only the feats whose ability bonus is a choice, by name|source', () => {
		const feats: FeatEntry[] = [
			{ name: 'Athlete', source: 'XPHB', category: 'G', ability: [{ choose: { from: ['str', 'dex'] } }] },
			{ name: 'Actor', source: 'XPHB', category: 'G' },
			{ name: 'Tough', source: 'XPHB', category: 'G' },
		]
		expect(featsRequiringAbilityChoice(feats)).toEqual(new Set(['Athlete|XPHB']))
	})
})

describe('featSpellcastingAbilityOptions — against the generated data (D204)', () => {
	const selectable = extractSelectableFeats(JSON.parse(readFileSync('data/feats.json', 'utf8')))
	const asking = selectable.filter((feat) => featSpellcastingAbilityOptions(feat) !== null)

	it('is exactly the 5 Dark Gifts, the 12 marks and Eldritch Adept (D502)', () => {
		const marks = ['Detection', 'Finding', 'Handling', 'Healing', 'Hospitality', 'Making', 'Passage', 'Scribing', 'Sentinel', 'Shadow', 'Storm', 'Warding'].map((mark) => `Mark of ${mark}|EFA`)
		const darkGifts = ['Gathered Whispers', 'Living Shadow', 'Second Skin', 'Touch of Death', 'Watchers'].map((name) => `${name}|RHW`)
		expect(asking.map((feat) => `${feat.name}|${feat.source}`).sort()).toEqual([...darkGifts, ...marks, 'Eldritch Adept|TCE'].sort())
	})

	it('offers Intelligence/Wisdom/Charisma, and every one but Eldritch Adept is in featsRequiringAbilityChoice', () => {
		expect(asking.every((feat) => JSON.stringify(featSpellcastingAbilityOptions(feat)) === JSON.stringify(['intelligence', 'wisdom', 'charisma']))).toBe(true)
		const requiring = featsRequiringAbilityChoice(selectable)
		// D502: that choice may wait, like the invocation it belongs to.
		expect(asking.filter((feat) => !requiring.has(`${feat.name}|${feat.source}`)).map((feat) => feat.name)).toEqual(['Eldritch Adept'])
	})
})

describe('extractSelectableFeats', () => {
	const raw = [
		{ name: 'Ability Score Improvement', source: 'XPHB', category: 'G' },
		{ name: 'Magic Initiate', source: 'XPHB', category: 'G' },
		{ name: 'Magic Initiate; Cleric', source: 'XPHB', category: 'G' },
		{ name: 'Magic Initiate; Druid', source: 'XPHB', category: 'G' },
		{ name: 'Magic Initiate; Wizard', source: 'XPHB', category: 'G' },
		{ name: 'Boon of Siberys', source: 'EFA', category: 'EB' },
		{ name: 'Tough', source: 'XPHB', category: 'G' },
	]

	it('offers one base Magic Initiate and hides its three preset variants plus Boon of Siberys', () => {
		const names = extractSelectableFeats(raw).map((f) => f.name)
		expect(names).toEqual(['Magic Initiate', 'Tough'])
	})

	it('offers Strixhaven Initiate but still hides Strixhaven Mascot (D199, D200)', () => {
		const names = extractSelectableFeats([
			{ name: 'Strixhaven Initiate', source: 'SCC', category: 'G' },
			{ name: 'Strixhaven Mascot', source: 'SCC', category: 'G' },
			{ name: 'Tough', source: 'XPHB', category: 'G' },
		]).map((f) => f.name)
		expect(names).toEqual(['Strixhaven Initiate', 'Tough'])
	})
})

describe('isMagicInitiateFeat', () => {
	it('matches base Magic Initiate only', () => {
		expect(isMagicInitiateFeat({ name: 'Magic Initiate', source: 'XPHB' })).toBe(true)
	})

	it('does not match a differently-named or -sourced feat', () => {
		expect(isMagicInitiateFeat({ name: 'Magic Initiate; Cleric', source: 'XPHB' })).toBe(false)
		expect(isMagicInitiateFeat({ name: 'Magic Initiate', source: 'PHB' })).toBe(false)
	})
})

describe('speciesPrereqInfoFor', () => {
	const species = [
		{ name: 'Elf', source: 'XPHB', size: ['M'] },
		{ name: 'Halfling', source: 'XPHB', size: ['S'] },
		{ name: 'Deep Gnome', source: 'MPMM', size: ['S'], creatureTypeTags: ['gnome'] },
		{ name: 'Sea Elf', source: 'MPMM', size: ['M'], creatureTypeTags: ['elf'] },
		{ name: 'Human', source: 'XPHB', size: ['S', 'M'] },
	]

	it('links a renamed variant back to its family via creatureTypeTags', () => {
		expect(speciesPrereqInfoFor(species, 'Deep Gnome', 'MPMM')).toEqual({ size: 'S', raceTags: ['gnome'] })
	})

	it('reports size as null when the species offers an unresolved size choice', () => {
		expect(speciesPrereqInfoFor(species, 'Human', 'XPHB')).toEqual({ size: null, raceTags: [] })
	})

	it('returns null for a species not in the data', () => {
		expect(speciesPrereqInfoFor(species, 'Nonexistent', 'XPHB')).toBeNull()
	})
})

function baseContext(overrides: Partial<PrerequisiteContext> = {}): PrerequisiteContext {
	return {
		characterLevel: 4,
		abilityScores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 },
		hasFightingStyleFeature: false,
		hasSpellcasting: false,
		armorProficiencies: [],
		weaponProficiencies: [],
		speciesName: null,
		speciesRaceTags: [],
		speciesSize: null,
		chosenFeats: [],
		...overrides,
	}
}

describe('evaluateFeatPrerequisites', () => {
	it('is eligible with no prerequisite field at all', () => {
		const feat: FeatEntry = { name: 'Tough', source: 'XPHB', category: 'G' }
		expect(evaluateFeatPrerequisites(feat, baseContext())).toEqual({ eligible: true, reasons: [] })
	})

	it('fails an unmet ability + level requirement with a readable reason', () => {
		const feat: FeatEntry = { name: 'Actor', source: 'XPHB', category: 'G', prerequisite: [{ level: 4, ability: [{ cha: 13 }] }] }
		const result = evaluateFeatPrerequisites(feat, baseContext())
		expect(result.eligible).toBe(false)
		expect(result.reasons).toEqual(['Requires Charisma 13+.'])
	})

	it('passes once the ability score is high enough', () => {
		const feat: FeatEntry = { name: 'Actor', source: 'XPHB', category: 'G', prerequisite: [{ level: 4, ability: [{ cha: 13 }] }] }
		const result = evaluateFeatPrerequisites(feat, baseContext({ abilityScores: { charisma: 13 } }))
		expect(result).toEqual({ eligible: true, reasons: [] })
	})

	it('treats top-level prerequisite entries as alternatives (OR) — Athlete passes on either Strength or Dexterity', () => {
		const feat: FeatEntry = {
			name: 'Athlete',
			source: 'XPHB',
			category: 'G',
			prerequisite: [
				{ level: 4, ability: [{ str: 13 }] },
				{ level: 4, ability: [{ dex: 13 }] },
			],
		}
		expect(evaluateFeatPrerequisites(feat, baseContext({ abilityScores: { dexterity: 13 } })).eligible).toBe(true)
	})

	it('the Fighting Style prerequisite checks hasFightingStyleFeature', () => {
		const feat: FeatEntry = { name: 'Archery', source: 'XPHB', category: 'FS', prerequisite: [{ feature: ['Fighting Style'] }] }
		expect(evaluateFeatPrerequisites(feat, baseContext()).eligible).toBe(false)
		expect(evaluateFeatPrerequisites(feat, baseContext({ hasFightingStyleFeature: true })).eligible).toBe(true)
	})

	it('matches a race prerequisite through the base species name', () => {
		const feat: FeatEntry = { name: 'Dragon Fear', source: 'XPHB', category: 'G', prerequisite: [{ race: [{ name: 'dragonborn' }] }] }
		expect(evaluateFeatPrerequisites(feat, baseContext({ speciesName: 'Dragonborn (Red)' })).eligible).toBe(true)
		expect(evaluateFeatPrerequisites(feat, baseContext({ speciesName: 'Elf' })).eligible).toBe(false)
	})

	it('matches a race prerequisite through creatureTypeTags for a renamed variant', () => {
		const feat: FeatEntry = { name: 'Fade Away', source: 'XPHB', category: 'G', prerequisite: [{ race: [{ name: 'gnome' }] }] }
		expect(evaluateFeatPrerequisites(feat, baseContext({ speciesName: 'Deep Gnome', speciesRaceTags: ['gnome'] })).eligible).toBe(true)
	})

	it('matches a race + subrace prerequisite via the "; " naming convention', () => {
		const feat: FeatEntry = { name: 'Drow High Magic', source: 'XPHB', category: 'G', prerequisite: [{ race: [{ name: 'elf', subrace: 'drow' }] }] }
		expect(evaluateFeatPrerequisites(feat, baseContext({ speciesName: 'Elf; Drow Lineage' })).eligible).toBe(true)
		expect(evaluateFeatPrerequisites(feat, baseContext({ speciesName: 'Elf; Wood Elf Lineage' })).eligible).toBe(false)
	})

	it('the "small race" race alternative checks speciesSize', () => {
		const feat: FeatEntry = {
			name: 'Squat Nimbleness',
			source: 'XPHB',
			category: 'G',
			prerequisite: [{ race: [{ name: 'dwarf' }, { name: 'small race', displayEntry: 'a Small race' }] }],
		}
		expect(evaluateFeatPrerequisites(feat, baseContext({ speciesName: 'Halfling', speciesSize: 'S' })).eligible).toBe(true)
		expect(evaluateFeatPrerequisites(feat, baseContext({ speciesName: 'Elf', speciesSize: 'M' })).eligible).toBe(false)
	})

	it('a race prerequisite for a species this app never offers (half-elf/half-orc) is always unmet, with a reason', () => {
		const feat: FeatEntry = { name: 'Orcish Fury', source: 'XPHB', category: 'G', prerequisite: [{ race: [{ name: 'half-orc' }] }] }
		const result = evaluateFeatPrerequisites(feat, baseContext({ speciesName: 'Orc' }))
		expect(result.eligible).toBe(false)
		expect(result.reasons).toEqual(['Requires species: half-orc.'])
	})

	it('spellcasting2020 checks hasSpellcasting', () => {
		const feat: FeatEntry = { name: 'War Caster', source: 'XPHB', category: 'G', prerequisite: [{ level: 4, spellcasting2020: true }] }
		expect(evaluateFeatPrerequisites(feat, baseContext()).eligible).toBe(false)
		expect(evaluateFeatPrerequisites(feat, baseContext({ hasSpellcasting: true })).eligible).toBe(true)
	})

	it('proficiency checks the class-derived armor/weapon lists', () => {
		const feat: FeatEntry = { name: 'Heavily Armored', source: 'XPHB', category: 'G', prerequisite: [{ level: 4, proficiency: [{ armor: 'medium' }] }] }
		expect(evaluateFeatPrerequisites(feat, baseContext()).eligible).toBe(false)
		expect(evaluateFeatPrerequisites(feat, baseContext({ armorProficiencies: ['light', 'medium'] })).eligible).toBe(true)
	})

	it('a feat prerequisite checks feats already chosen at earlier levels', () => {
		const feat: FeatEntry = {
			name: 'Greater Aberrant Mark',
			source: 'EFA',
			category: 'D',
			prerequisite: [{ level: 4, feat: ['aberrant dragonmark|efa'] }],
		}
		expect(evaluateFeatPrerequisites(feat, baseContext()).eligible).toBe(false)
		expect(
			evaluateFeatPrerequisites(
				feat,
				baseContext({ chosenFeats: [{ name: 'Aberrant Dragonmark', source: 'EFA', category: 'D' }] }),
			).eligible,
		).toBe(true)
	})

	it('a featCategory prerequisite checks the category of feats already chosen', () => {
		const feat: FeatEntry = { name: 'Potent Dragonmark', source: 'EFA', category: 'D', prerequisite: [{ level: 4, featCategory: ['D'] }] }
		expect(evaluateFeatPrerequisites(feat, baseContext()).eligible).toBe(false)
		expect(
			evaluateFeatPrerequisites(feat, baseContext({ chosenFeats: [{ name: 'Aberrant Dragonmark', source: 'EFA', category: 'D' }] }))
				.eligible,
		).toBe(true)
	})

	it('a campaign prerequisite is always met and shown as a note (D194)', () => {
		const feat: FeatEntry = { name: 'Echoing Soul', source: 'RHW', category: 'DG', prerequisite: [{ campaign: ['Ravenloft'] }] }
		expect(evaluateFeatPrerequisites(feat, baseContext()).eligible).toBe(true)
		expect(featCampaignNote(feat)).toBe('Ravenloft campaign')
		expect(featCampaignNote({ name: 'Alert', source: 'XPHB', category: 'O' })).toBeNull()
	})

	it('an exclusiveFeatCategory prerequisite fails once a feat of that category is chosen', () => {
		const feat: FeatEntry = { name: 'Mark of Healing', source: 'EFA', category: 'D', prerequisite: [{ campaign: ['Eberron'], exclusiveFeatCategory: ['D'] }] }
		expect(evaluateFeatPrerequisites(feat, baseContext()).eligible).toBe(true)
		expect(evaluateFeatPrerequisites(feat, baseContext({ chosenFeats: [{ name: 'Aberrant Dragonmark', source: 'EFA', category: 'D' }] })).eligible).toBe(false)
	})

	it('an otherSummary prerequisite shows its own prose verbatim, not a "Requires ..." reason', () => {
		const feat: FeatEntry = {
			name: 'Blessed Warrior',
			source: 'XPHB',
			category: 'FS:P',
			prerequisite: [{ otherSummary: { entry: 'When Gaining the Level 2 Paladin "Fighting Style" Feature' } }],
		}
		const result = evaluateFeatPrerequisites(feat, baseContext())
		expect(result.eligible).toBe(false)
		expect(result.reasons).toEqual(['When Gaining the Level 2 Paladin "Fighting Style" Feature'])
	})
})
