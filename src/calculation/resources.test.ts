import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeCharacterResources, PROFICIENCY_BONUS_USES, resolveResourceName, resourceUsesWithinMaxima, shortRestLowersExhaustion, shortRestRecovery, speciesTraitUses, subLimitKeys, UNTAGGED_USES, type AbilityScores, type CharacterResource, type ResourceFeature } from './resources'
import { ABILITIES } from '../abilities/abilityScores'
import { known } from './types'
import type { Character } from '../storage/character'
import { canSpendResource, freeCastCounter } from './freeCastResources'
import { afterShortRest } from '../rest/rest'

/** classes.json is only read for its table groups, so the fixtures carry nothing else. */
const CLASSES = [
	{
		entryType: 'class',
		name: 'Barbarian',
		source: 'XPHB',
		classTableGroups: [{ colLabels: ['Rages', 'Rage Damage'], rows: [[2, { type: 'bonus', value: 2 }], [2, { type: 'bonus', value: 2 }], [3, { type: 'bonus', value: 2 }], [3, { type: 'bonus', value: 2 }], [4, { type: 'bonus', value: 2 }]] }],
	},
	{
		entryType: 'class',
		name: 'Monk',
		source: 'XPHB',
		classTableGroups: [{ colLabels: ['Focus Points'], rows: [['—'], [2], [3], [4], [5]] }],
	},
	{
		entryType: 'class',
		name: 'Fighter',
		source: 'XPHB',
		classTableGroups: [{ colLabels: ['Second Wind'], rows: [[2], [2], [2], [3], [3]] }],
	},
	{
		entryType: 'class',
		name: 'Sorcerer',
		source: 'XPHB',
		classTableGroups: [{ colLabels: ['Sorcery Points'], rows: [['—'], [2], [3], [4], [5], [6]] }],
	},
	{
		entryType: 'subclass',
		name: 'Psi Warrior',
		shortName: 'Psi Warrior',
		className: 'Fighter',
		classSource: 'XPHB',
		subclassTableGroups: [
			{
				colLabels: ['{@tip Die Size|Psionic Energy Die Size}', '{@tip Number|Psionic Energy Die Number}'],
				rows: [[6, 4], [6, 4], [6, 4], [6, 4], [8, 6]],
			},
		],
	},
	{
		entryType: 'subclass',
		name: 'Soulknife',
		shortName: 'Soulknife',
		className: 'Rogue',
		classSource: 'XPHB',
		subclassTableGroups: [
			{
				colLabels: ['{@tip Die Size|Soulknife Energy Die Size}', '{@tip Number|Soulknife Energy Die Number}'],
				rows: [[6, 4], [6, 4], [6, 4], [6, 4], [8, 6]],
			},
		],
	},
]

function character(className: string, level: number, subclass: string | null = null): Character {
	return { id: 'c1', name: 'Test', classes: [{ className, classSource: 'XPHB', subclass, level }] }
}

const RAGE: ResourceFeature = {
	name: 'Rage',
	entries: ['You can enter it as a Bonus Action. You regain one expended use when you finish a {@variantrule Short Rest|XPHB}.'],
}
const WEAPON_MASTERY: ResourceFeature = {
	name: 'Weapon Mastery',
	entries: ['You can change your choices whenever you finish a {@variantrule Long Rest|XPHB}.'],
}
const ACTION_SURGE: ResourceFeature = {
	name: 'Action Surge',
	entries: ["Once you use this feature, you can't do so again until you finish a {@variantrule Short Rest|XPHB}."],
}
const STUNNING_STRIKE: ResourceFeature = { name: 'Stunning Strike', consumes: { name: 'Focus Point', amount: 1 }, entries: [] }
const VISAGE: ResourceFeature = { name: 'Visage of the Astral Self', consumes: { name: 'Ki' }, entries: [] }
const AMBUSH: ResourceFeature = { name: 'Ambush', consumes: { name: 'Superiority Die' }, entries: [] }
const GUARDED_MIND: ResourceFeature = { name: 'Guarded Mind', consumes: { name: 'Psionic Energy Die' }, entries: [] }

describe('identifying a limited-use resource (slice 9b1)', () => {
	it('takes a pool something consumes, under the pool name rather than the spender name', () => {
		const resources = computeCharacterResources(character('Monk', 5), CLASSES, [STUNNING_STRIKE])
		expect(resources.map((resource) => resource.name)).toEqual(['Focus Point'])
	})

	it('takes a feature whose own text says its uses are expended and regained on a rest', () => {
		const resources = computeCharacterResources(character('Barbarian', 5), CLASSES, [RAGE])
		expect(resources.map((resource) => resource.name)).toEqual(['Rage'])
	})

	it('takes the once-per-rest phrasing that names no count', () => {
		const resources = computeCharacterResources(character('Fighter', 5), CLASSES, [ACTION_SURGE])
		expect(resources.map((resource) => resource.name)).toEqual(['Action Surge'])
	})

	it('leaves out a rest-tagged feature that spends nothing — the gap isActionTableFeature would not close', () => {
		expect(computeCharacterResources(character('Fighter', 5), CLASSES, [WEAPON_MASTERY])).toEqual([])
	})

	it('merges the data’s two names for the Monk pool into one resource', () => {
		const resources = computeCharacterResources(character('Monk', 5), CLASSES, [STUNNING_STRIKE, VISAGE])
		expect(resources).toHaveLength(1)
		expect(resources[0].name).toBe('Focus Point')
		expect(resources[0].dataNames).toEqual(['Focus Point', 'Ki'])
	})

	it('resolves Ki to Focus Point and leaves every other name alone', () => {
		expect(resolveResourceName('Ki')).toBe('Focus Point')
		expect(resolveResourceName('Sorcery Point')).toBe('Sorcery Point')
	})
})

describe('the maximum, from the per-level tables (slice 9b1)', () => {
	it('reads the class table column at the character’s level, and says which column it came from', () => {
		const [rage] = computeCharacterResources(character('Barbarian', 5), CLASSES, [RAGE])
		expect(rage.max).toEqual({ status: 'known', value: 4, breakdown: [{ source: 'Barbarian level 5: Rages', amount: 4 }] })
	})

	it('matches the singular pool name against the plural column label', () => {
		const [focus] = computeCharacterResources(character('Monk', 4), CLASSES, [STUNNING_STRIKE])
		expect(focus.max).toEqual({ status: 'known', value: 4, breakdown: [{ source: 'Monk level 4: Focus Points', amount: 4 }] })
	})

	it('reads a subclass table, keyed by the {@tip} tag’s second segment and the " Number" suffix', () => {
		const [psi] = computeCharacterResources(character('Fighter', 5, 'Psi Warrior'), CLASSES, [GUARDED_MIND])
		expect(psi.max).toEqual({ status: 'known', value: 6, breakdown: [{ source: 'Psi Warrior level 5: Psionic Energy Die Number', amount: 6 }] })
	})

	it('D398: reads Soulknife’s "Soulknife Energy Die Number" column as the Psionic Energy Die pool, never its Size column', () => {
		const [psi] = computeCharacterResources(character('Rogue', 5, 'Soulknife'), CLASSES, [GUARDED_MIND])
		expect(psi.max).toEqual({ status: 'known', value: 6, breakdown: [{ source: 'Soulknife level 5: Soulknife Energy Die Number', amount: 6 }] })
		expect(computeCharacterResources(character('Rogue', 3, 'Soulknife'), CLASSES, [])[0].max).toMatchObject({ status: 'known', value: 4 })
	})

	it('reports a pool with no column as not in the data rather than guessing (D43)', () => {
		const [superiority] = computeCharacterResources(character('Fighter', 5), CLASSES, [AMBUSH])
		expect(superiority.max.status).toBe('unknown')
		expect(superiority.max.status === 'unknown' && superiority.max.reason).toContain('not in the data')
	})

	it('reports an em-dash cell as no number at that level, naming the column', () => {
		const [focus] = computeCharacterResources(character('Monk', 1), CLASSES, [STUNNING_STRIKE])
		expect(focus.max.status).toBe('unknown')
		expect(focus.max.status === 'unknown' && focus.max.reason).toContain('Focus Points')
	})

	it('D196: finds a pool the class table counts even when nothing held consumes it', () => {
		const resources = computeCharacterResources(character('Sorcerer', 6, 'Shadow Sorcery'), CLASSES, [])
		expect(resources).toEqual([
			{ name: 'Sorcery Point', dataNames: ['Sorcery Point'], max: { status: 'known', value: 6, breakdown: [{ source: 'Sorcerer level 6: Sorcery Points', amount: 6 }] }, shortRest: null },
		])
	})

	it('D196: registers no table pool at a level whose cell is an em dash, and no second copy beside a consumer', () => {
		expect(computeCharacterResources(character('Sorcerer', 1), CLASSES, [])).toEqual([])
		expect(computeCharacterResources(character('Sorcerer', 6), CLASSES, [METAMAGIC])).toHaveLength(1)
	})

	it('D196: Beasts of Ill Omen’s Summon Beast USE costs 3 of that pool and stops at 0', () => {
		const [sorcery] = computeCharacterResources(character('Sorcerer', 6, 'Shadow Sorcery'), CLASSES, [])
		const max = sorcery.max.status === 'known' ? sorcery.max.value : undefined
		const counter = freeCastCounter({ name: 'Summon Beast', source: 'XPHB' }, { origin: 'subclass', originName: 'Shadow Sorcery', usage: { kind: 'resource', cost: 3, resourceName: 'Sorcery Point' } })
		expect(counter).toEqual({ key: sorcery.name, cost: 3 })
		expect(canSpendResource(max, 0, 3)).toBe(true)
		expect(canSpendResource(max, 3, 3)).toBe(true)
		expect(canSpendResource(max, 6, 3)).toBe(false)
		expect(canSpendResource(max, 4, 3)).toBe(false)
	})

	it('refuses a classes.json that is not an array', () => {
		expect(() => computeCharacterResources(character('Monk', 5), {}, [STUNNING_STRIKE])).toThrow(/expected a top-level array/)
	})
})

/* The data's own XPHB sentences, markup and all (scripts, implicit-single-use investigation). */
const UNCANNY_METABOLISM: ResourceFeature = {
	name: 'Uncanny Metabolism',
	entries: ["Once you use this feature, you can't use it again until you finish a {@variantrule Long Rest|XPHB}."],
}
const DIVINE_INTERVENTION: ResourceFeature = {
	name: 'Divine Intervention',
	entries: ["You can't use this feature again until you finish a {@variantrule Long Rest|XPHB}."],
}
const INTIMIDATING_PRESENCE: ResourceFeature = {
	name: 'Intimidating Presence',
	entries: [
		'When you do so, each creature of your choice in a 30-foot {@variantrule Emanation [Area of Effect]|XPHB|Emanation} originating from you must make a Wisdom saving throw ({@dc 8} plus your Strength modifier and {@variantrule Proficiency|XPHB|Proficiency Bonus}).',
		"Once you use this feature, you can't use it again until you finish a {@variantrule Long Rest|XPHB} unless you expend a use of your Rage (no action required) to restore your use of it.",
	],
}
const ACTION_SURGE_XPHB: ResourceFeature = {
	name: 'Action Surge',
	entries: [
		"Once you use this feature, you can't do so again until you finish a {@variantrule Short Rest|XPHB|Short} or {@variantrule Long Rest|XPHB}. Starting at level 17, you can use it twice before a rest but only once on a turn.",
	],
}
const EXTRA_ATTACK: ResourceFeature = {
	name: 'Extra Attack',
	entries: ['You can attack twice instead of once whenever you take the {@action Attack|XPHB} action on your turn.'],
}
const PROFICIENCY_ONLY: ResourceFeature = {
	name: 'Proficiency Only',
	entries: ["You add your {@variantrule Proficiency|XPHB|Proficiency Bonus}. You can't use it again until you finish a {@variantrule Long Rest|XPHB}."],
}
const SPELL_THIEF: ResourceFeature = {
	name: 'Spell Thief',
	entries: [
		"The target makes a saving throw using your spellcasting ability modifier and {@variantrule Proficiency|XPHB|Proficiency Bonus}. Once you use this feature, you can't use it again until you finish a {@variantrule Long Rest|XPHB}.",
	],
}
// Both carry two recharge sentences, one per limit; a max-1 tracker would fold them together (D119).
const ABERRANT_DRAGONMARK: ResourceFeature = {
	name: 'Aberrant Dragonmark',
	entries: [
		"Once you use this feature, you can't do so again until you finish a {@variantrule Long Rest|XPHB}.",
		"You can also cast the spell once without a spell slot, and you can't do so again until you finish a {@variantrule Short Rest|XPHB} or {@variantrule Long Rest|XPHB}.",
	],
}
const NATURAL_RECOVERY: ResourceFeature = {
	name: 'Natural Recovery',
	entries: [
		"You can cast one of your Circle spells without a spell slot, and you can't do so again until you finish a {@variantrule Long Rest|XPHB}.",
		"When you finish a {@variantrule Short Rest|XPHB}, you can choose expended spell slots to recover. Once you do so, you can't do so again until you finish a {@variantrule Long Rest|XPHB}.",
	],
}
const MAGE_SLAYER: ResourceFeature = {
	name: 'Mage Slayer',
	entries: [
		"Once you use this feature, you can't use it again until you finish a {@variantrule Short Rest|XPHB} or {@variantrule Long Rest|XPHB}. The target makes a Strength saving throw.",
	],
}

const STATED_COUNT: ResourceFeature = {
	name: 'Stated Count',
	entries: ["You can use this feature twice. Once you do so, you can't use it again until you finish a {@variantrule Long Rest|XPHB}."],
}
/* Built around the data's own count-shaped phrases (scripts, STATES_A_COUNT investigation); none of them counts the feature's own uses. */
const SUPERIOR_ATLAS: ResourceFeature = {
	name: 'Superior Atlas',
	entries: ["The creature's Hit Points instead change to a number equal to twice your Artificer level. Once you use this feature, you can't do so again until you finish a {@variantrule Long Rest|XPHB}."],
}
const UNDYING_SENTINEL: ResourceFeature = {
	name: 'Undying Sentinel',
	entries: ["You regain a number of Hit Points equal to three times your Paladin level. Once you use this feature, you can't do so again until you finish a {@variantrule Long Rest|XPHB}."],
}
const PSI_POWERED_LEAP: ResourceFeature = {
	name: 'Psi-Powered Leap',
	entries: [
		"As a Bonus Action, you gain a Fly Speed equal to twice your Speed until the end of the current turn. Once you take this Bonus Action, you can't do so again until you finish a {@variantrule Short Rest|XPHB} or {@variantrule Long Rest|XPHB} unless you expend a Psionic Energy Die (no action required) to restore your use of it.",
	],
}
const PERSISTENT_RAGE: ResourceFeature = {
	name: 'Persistent Rage',
	entries: ["When you roll Initiative, you can regain all expended uses of Rage. After you regain uses of Rage in this way, you can't do so again until you finish a {@variantrule Long Rest|XPHB}."],
}
const WILD_RESURGENCE: ResourceFeature = {
	name: 'Wild Resurgence',
	entries: [
		'Once on each of your turns, if you have no uses of Wild Shape left, you can give yourself one use by expending a spell slot.',
		"You can also expend one use of Wild Shape to give yourself a level 1 spell slot, but you can't do so again until you finish a {@variantrule Long Rest|XPHB}.",
	],
}
const ARCHDRUID: ResourceFeature = {
	name: 'Archdruid',
	entries: [
		"Whenever you roll Initiative and have no uses of Wild Shape left, you regain one expended use of it. You can convert uses of Wild Shape into a spell slot. If you convert two uses of Wild Shape, you produce a level 2 spell slot. Once you do so, you can't do so again until you finish a {@variantrule Long Rest|XPHB}.",
	],
}
const MAGIC_ITEM_TINKER: ResourceFeature = {
	name: 'Magic Item Tinker',
	entries: [
		'Charge Magic Item. Touch a magic item that you created with Replicate Magic Item and that uses charges.',
		"Drain Magic Item. Once you do so, you can't do so again until you finish a {@variantrule Long Rest|XPHB}.",
		"Transmute Magic Item. Once you do so, you can't do so again until you finish a {@variantrule Long Rest|XPHB}.",
	],
}
const INDOMITABLE: ResourceFeature = {
	name: 'Indomitable',
	entries: [
		"Once you use this feature, you can't do so again until you finish a {@variantrule Long Rest|XPHB}. You can use this feature twice before a Long Rest starting at level 13 and three times before a Long Rest starting at level 17.",
	],
}

describe('one use where the text states only a recharge', () => {
	it('gives 1 to a feature that says only it can’t be used again until a rest', () => {
		for (const feature of [UNCANNY_METABOLISM, DIVINE_INTERVENTION]) {
			const resource = computeCharacterResources(character('Monk', 5), CLASSES, [feature]).find((r) => r.name === feature.name)
			expect(resource?.max.status === 'known' && resource.max.value).toBe(1)
		}
	})

	it('gives 1 where the text names a stat only as a save DC (D119)', () => {
		const [presence] = computeCharacterResources(character('Barbarian', 5), CLASSES, [INTIMIDATING_PRESENCE])
		expect(presence.max.status === 'known' && presence.max.value).toBe(1)
		expect(presence.shortRest).toBeNull()
	})

	it('gives 1 where the text names a Proficiency Bonus or a modifier as an attack or damage formula (D119)', () => {
		for (const feature of [PROFICIENCY_ONLY, SPELL_THIEF]) {
			const [resource] = computeCharacterResources(character('Fighter', 5), CLASSES, [feature])
			expect(resource.max.status === 'known' && resource.max.value).toBe(1)
		}
	})

	it('gives Aberrant Dragonmark and Natural Recovery one row per limit, each with its own rest (D405)', () => {
		const rows = (feature: ResourceFeature) =>
			computeCharacterResources(character('Druid', 6), CLASSES, [feature]).map((r) => [r.name, r.max.status === 'known' && r.max.value, r.shortRest])
		expect(rows(ABERRANT_DRAGONMARK)).toEqual([
			['Aberrant Dragonmark (benefit)', 1, null],
			['Aberrant Dragonmark (spell)', 1, 'all'],
		])
		expect(rows(NATURAL_RECOVERY)).toEqual([
			['Natural Recovery (free spell)', 1, null],
			['Natural Recovery (slot recovery)', 1, null],
		])
	})

	it('a Short Rest returns Aberrant Dragonmark (spell) and leaves (benefit) spent (D405)', () => {
		const resources = computeCharacterResources(character('Druid', 6), CLASSES, [ABERRANT_DRAGONMARK])
		const play = { resourceUses: { 'Aberrant Dragonmark (spell)': 1, 'Aberrant Dragonmark (benefit)': 1 } }
		expect(afterShortRest(10, play, resources, null).resourceUses).toEqual({ 'Aberrant Dragonmark (benefit)': 1 })
	})

	it('names the sub-limit keys only for the three two-limit features', () => {
		expect(subLimitKeys('Natural Recovery')).toEqual([
			{ label: 'free spell', key: 'Natural Recovery (free spell)' },
			{ label: 'slot recovery', key: 'Natural Recovery (slot recovery)' },
		])
		expect(subLimitKeys('Rage')).toBeNull()
	})

	it('stays unknown where the text states a count', () => {
		const [counted] = computeCharacterResources(character('Fighter', 5), CLASSES, [STATED_COUNT])
		expect(counted.max.status).toBe('unknown')
	})

	it.each([SUPERIOR_ATLAS, UNDYING_SENTINEL, PSI_POWERED_LEAP, PERSISTENT_RAGE, WILD_RESURGENCE, ARCHDRUID])(
		'gives 1 where "twice"/"N times"/"uses" is a multiplier or another pool, not a count (D120): $name',
		(feature) => {
			const [resource] = computeCharacterResources(character('Druid', 20), CLASSES, [feature])
			expect(resource.max.status === 'known' && resource.max.value).toBe(1)
		},
	)

	it('splits Magic Item Tinker into Drain and Transmute, once per Long Rest each (D405)', () => {
		const tinker = computeCharacterResources(character('Artificer', 20), CLASSES, [MAGIC_ITEM_TINKER])
		expect(tinker.map((r) => [r.name, r.max.status === 'known' && r.max.value, r.shortRest])).toEqual([
			['Magic Item Tinker (Drain)', 1, null],
			['Magic Item Tinker (Transmute)', 1, null],
		])
	})

	it('gives 1 to a "can’t use this benefit again" recharge nested in a named sub-entry, under the record’s name (D197)', () => {
		const powerOfShadow: ResourceFeature = {
			name: 'Power of Shadow',
			entries: [
				'You gain the following benefits.',
				{ type: 'entries', name: 'Eyes of the Dark', entries: ['You have {@sense Blindsight|XPHB} with a range of 10 feet.'] },
				{
					type: 'entries',
					name: 'Strength of the Grave',
					entries: [
						"If you would drop to 0 {@variantrule Hit Points|XPHB} and not die outright, you can make a Charisma saving throw (DC 5 plus the damage taken). After you succeed on this save, you can't use this benefit again until you finish a {@variantrule Long Rest|XPHB}.",
					],
				},
			],
		}
		const resource = computeCharacterResources(character('Sorcerer', 3, 'Shadow Sorcery'), CLASSES, [powerOfShadow]).find((r) => r.name === 'Power of Shadow')
		expect(resource?.max.status === 'known' && resource.max.value).toBe(1)
		expect(resource?.shortRest).toBeNull()
	})

	it('makes no resource of a feature with no rest tag', () => {
		expect(computeCharacterResources(character('Fighter', 5), CLASSES, [EXTRA_ATTACK])).toEqual([])
	})

	it('leaves a table maximum alone', () => {
		const rage: ResourceFeature = { name: 'Rage', entries: ["You can't use it again until you finish a {@variantrule Long Rest|XPHB}."] }
		const [resource] = computeCharacterResources(character('Barbarian', 5), CLASSES, [rage])
		expect(resource.max.status === 'known' && resource.max.value).toBe(4)
	})

	it('does not give a pool something else spends a single use from one feature’s wording', () => {
		const spender: ResourceFeature = { name: 'Trick', consumes: { name: 'Uncanny Metabolism' }, entries: [] }
		const [resource] = computeCharacterResources(character('Fighter', 5), CLASSES, [UNCANNY_METABOLISM, spender])
		expect(resource.max.status).toBe('unknown')
	})
})

/* Slice 9b5: the sentences are the data's own, markup and all — the amount is only in the prose, so a paraphrase would test nothing. */
const RAGE_BOTH_RESTS: ResourceFeature = {
	name: 'Rage',
	entries: [
		'You regain one expended use when you finish a {@variantrule Short Rest|XPHB}, and you regain all expended uses when you finish a {@variantrule Long Rest|XPHB}.',
	],
}
const MONKS_FOCUS: ResourceFeature = {
	name: "Monk's Focus",
	entries: [
		'When you expend a Focus Point, it is unavailable until you finish a {@variantrule Short Rest|XPHB} or {@variantrule Long Rest|XPHB}, at the end of which you regain all your expended points.',
	],
}
const PSIONIC_POWER: ResourceFeature = {
	name: 'Psionic Power',
	entries: [
		'You regain one of your expended Psionic Energy Dice when you finish a {@variantrule Short Rest|XPHB}, and you regain all of them when you finish a {@variantrule Long Rest|XPHB}.',
	],
}
const FAVORED_ENEMY: ResourceFeature = {
	name: 'Favored Enemy',
	entries: ['You regain all expended uses of this ability when you finish a {@variantrule Long Rest|XPHB}.'],
}
const FONT_OF_MAGIC: ResourceFeature = {
	name: 'Font of Magic',
	entries: ['You regain all expended Sorcery Points when you finish a {@variantrule Long Rest|XPHB}.'],
}
const METAMAGIC: ResourceFeature = { name: 'Quickened Spell', consumes: { name: 'Sorcery Point' }, entries: [] }
const PACT_MAGIC: ResourceFeature = {
	name: 'Pact Magic',
	entries: ['You regain all expended Pact Magic spell slots when you finish a {@variantrule Short Rest|XPHB} or {@variantrule Long Rest|XPHB}.'],
}

describe('what a Short Rest gives back (slice 9b5)', () => {
	it('reads one use back from the feature’s own sentence, which never repeats the resource name', () => {
		const [rage] = computeCharacterResources(character('Barbarian', 5), CLASSES, [RAGE_BOTH_RESTS])
		expect(rage.shortRest).toBe('one')
	})

	it('does not read the Long Rest half of that same sentence as a full short-rest restore', () => {
		expect(shortRestRecovery(['Rage'], [RAGE_BOTH_RESTS])).not.toBe('all')
	})

	it('reads the whole pool back from a feature not named after it, in the reversed "at the end of which" phrasing', () => {
		const [focus] = computeCharacterResources(character('Monk', 5), CLASSES, [STUNNING_STRIKE, MONKS_FOCUS])
		expect(focus.shortRest).toBe('all')
	})

	it('matches the data’s plural Dice against the singular Die the pool is consumed as', () => {
		const [psi] = computeCharacterResources(character('Fighter', 5, 'Psi Warrior'), CLASSES, [GUARDED_MIND, PSIONIC_POWER])
		expect(psi.shortRest).toBe('one')
	})

	it('gives back nothing where the text names only a Long Rest', () => {
		const [favored] = computeCharacterResources(character('Fighter', 5), CLASSES, [FAVORED_ENEMY])
		expect(favored.shortRest).toBeNull()
		const [sorcery] = computeCharacterResources(character('Fighter', 5), CLASSES, [METAMAGIC, FONT_OF_MAGIC])
		expect(sorcery.shortRest).toBeNull()
	})

	it('answers the same question for Pact Magic, which is not a resource (D11)', () => {
		expect(shortRestRecovery(['Pact Magic'], [PACT_MAGIC])).toBe('all')
		expect(shortRestRecovery(['Pact Magic'], [RAGE_BOTH_RESTS])).toBeNull()
	})
})

const STROKE_OF_LUCK: ResourceFeature = {
	name: 'Stroke of Luck',
	entries: ["Once you use this feature, you can't use it again until you finish a {@variantrule Short Rest|XPHB} or {@variantrule Long Rest|XPHB}."],
}
const TELEKINETIC_MOVEMENT: ResourceFeature = {
	name: 'Telekinetic Movement',
	entries: [
		"Once you take this action, you can't do so again until you finish a {@variantrule Short Rest|XPHB} or {@variantrule Long Rest|XPHB} unless you expend a Psionic Energy Die (no action required) to restore your use of it.",
	],
}
const ARCANE_RECOVERY: ResourceFeature = {
	name: 'Arcane Recovery',
	entries: [
		'When you finish a {@variantrule Short Rest|XPHB}, you can choose expended spell slots to recover.',
		"Once you use this feature, you can't do so again until you finish a {@variantrule Long Rest|XPHB}.",
	],
}

describe('a single use that recharges on a Short Rest too', () => {
	it('gives back the one use of a feature whose recharge sentence names a Short Rest', () => {
		for (const feature of [STROKE_OF_LUCK, TELEKINETIC_MOVEMENT]) {
			const [resource] = computeCharacterResources(character('Rogue', 20), CLASSES, [feature])
			expect(resource.max.status === 'known' && resource.max.value).toBe(1)
			expect(resource.shortRest).toBe('all')
		}
	})

	it('gives back the one use of a feature that also names a stat, when its recharge sentence names a Short Rest (D119)', () => {
		const [mageSlayer] = computeCharacterResources(character('Fighter', 5), CLASSES, [MAGE_SLAYER])
		expect(mageSlayer.max.status === 'known' && mageSlayer.max.value).toBe(1)
		expect(mageSlayer.shortRest).toBe('all')
	})

	it('leaves a Long-Rest-only single use unchanged', () => {
		for (const feature of [UNCANNY_METABOLISM, DIVINE_INTERVENTION, INTIMIDATING_PRESENCE]) {
			const [resource] = computeCharacterResources(character('Monk', 5), CLASSES, [feature])
			expect(resource.shortRest).toBeNull()
		}
	})

	it('does not read a Short Rest mentioned outside the recharge sentence as a recharge', () => {
		const [resource] = computeCharacterResources(character('Wizard', 5), CLASSES, [ARCANE_RECOVERY])
		expect(resource.max.status === 'known' && resource.max.value).toBe(1)
		expect(resource.shortRest).toBeNull()
	})

	it('leaves a resource with a stated count unchanged', () => {
		const [counted] = computeCharacterResources(character('Fighter', 5), CLASSES, [STATED_COUNT])
		expect(counted.shortRest).toBeNull()
	})

	it('gives back Psi-Powered Leap’s one use, whose recharge sentence names a Short Rest', () => {
		const [leap] = computeCharacterResources(character('Fighter', 20), CLASSES, [PSI_POWERED_LEAP])
		expect(leap.shortRest).toBe('all')
	})
})

describe('Action Surge and Indomitable — a hand-written level table (D120)', () => {
	function maxAt(feature: ResourceFeature, className: string, level: number) {
		const [resource] = computeCharacterResources(character(className, level), CLASSES, [feature])
		return resource.max.status === 'known' ? resource.max.value : resource.max.status
	}

	it.each([[2, 1], [16, 1], [17, 2], [20, 2]])('Action Surge at Fighter level %i: %i', (level, uses) => {
		expect(maxAt(ACTION_SURGE_XPHB, 'Fighter', level)).toBe(uses)
	})

	it.each([[9, 1], [12, 1], [13, 2], [16, 2], [17, 3], [20, 3]])('Indomitable at Fighter level %i: %i', (level, uses) => {
		expect(maxAt(INDOMITABLE, 'Fighter', level)).toBe(uses)
	})

	it('names the class level in the breakdown', () => {
		const [surge] = computeCharacterResources(character('Fighter', 17), CLASSES, [ACTION_SURGE_XPHB])
		expect(surge.max).toEqual({ status: 'known', value: 2, breakdown: [{ source: 'Fighter level 17: Action Surge', amount: 2 }] })
	})

	it('reads the Fighter level, not another class', () => {
		expect(maxAt(ACTION_SURGE_XPHB, 'Rogue', 17)).toBe('unknown')
	})

	it('gives back every Action Surge use on a Short Rest, and no Indomitable use', () => {
		for (const level of [5, 17]) {
			const [surge] = computeCharacterResources(character('Fighter', level), CLASSES, [ACTION_SURGE_XPHB])
			expect(surge.shortRest).toBe('all')
		}
		const [indomitable] = computeCharacterResources(character('Fighter', 17), CLASSES, [INDOMITABLE])
		expect(indomitable.shortRest).toBeNull()
	})
})

describe('Innate Sorcery — two uses per Long Rest (D374)', () => {
	const INNATE_SORCERY: ResourceFeature = {
		name: 'Innate Sorcery',
		className: 'Sorcerer',
		entries: ['You can use this feature twice, and you regain all expended uses of it when you finish a {@variantrule Long Rest|XPHB}.'],
	}

	it.each([1, 3, 20])('Sorcerer %i: 2 uses, none back on a Short Rest', (level) => {
		const [innate] = computeCharacterResources(character('Sorcerer', level), CLASSES, [INNATE_SORCERY])
		expect(innate.max).toEqual({ status: 'known', value: 2, breakdown: [{ source: `Sorcerer level ${level}: Innate Sorcery`, amount: 2 }] })
		expect(innate.shortRest).toBeNull()
	})

	it('reads the Sorcerer level on a Warlock 6 / Sorcerer 3', () => {
		const multiclass: Character = { id: 'c1', name: 'Test', classes: [{ className: 'Warlock', classSource: 'XPHB', subclass: null, level: 6 }, { className: 'Sorcerer', classSource: 'XPHB', subclass: null, level: 3 }] }
		const innate = computeCharacterResources(multiclass, CLASSES, [INNATE_SORCERY]).find((r) => r.name === 'Innate Sorcery')
		expect(innate?.max.status === 'known' && innate.max.value).toBe(2)
		expect(innate?.shortRest).toBeNull()
	})
})

/*
 * D119 was verified against the real data before it was written; this guard keeps
 * that verification running. No class table is passed, so every known maximum here
 * is an implicit single use.
 */
describe('the implicit single-use set — against the generated data (D119)', () => {
	function read(name: string): ResourceFeature[] {
		const parsed = JSON.parse(readFileSync(`data/${name}`, 'utf8'))
		if (!Array.isArray(parsed)) throw new Error(`data/${name}: expected a top-level array.`)
		return parsed as ResourceFeature[]
	}
	const features = ['class-features.json', 'subclass-features.json', 'optional-features.json', 'feats.json'].flatMap(read)
	const resources = computeCharacterResources(character('Fighter', 20), [], features)
	const byName = new Map(resources.map((resource) => [resource.name, resource]))
	const singleUse = resources.filter((resource) => resource.max.status === 'known')

	const FORMERLY_EXCLUDED_BY_A_STAT = [
		'Avenging Angel', 'Beguiling Defenses', 'Beguiling Magic', 'Bulwark of Force', 'Clairvoyant Combatant', 'Greater Mark of Hospitality',
		'Hand of Ultimate Mercy', 'Holy Nimbus', 'Hurl Through Hell', 'Intimidating Presence', 'Living Legend', 'Mage Slayer', 'Rend Mind',
		'Searing Vengeance', 'Spell Thief', 'Unbreakable Majesty', 'Warping Implosion',
	]

	it.each(FORMERLY_EXCLUDED_BY_A_STAT)('%s: one use', (name) => {
		const max = byName.get(name)?.max
		expect(max?.status === 'known' && max.value).toBe(1)
	})

	const FORMERLY_EXCLUDED_BY_A_COUNT = ['Archdruid', 'Persistent Rage', 'Psi-Powered Leap', 'Superior Atlas', 'Undying Sentinel', 'Wild Resurgence']

	it.each(FORMERLY_EXCLUDED_BY_A_COUNT)('%s: one use (D120)', (name) => {
		const max = byName.get(name)?.max
		expect(max?.status === 'known' && max.value).toBe(1)
	})

	it.each(['Aberrant Dragonmark', 'Natural Recovery', 'Magic Item Tinker'])('%s: two one-use sub-limits, no bare-name tracker (D405)', (name) => {
		expect(byName.has(name)).toBe(false)
		for (const { key } of subLimitKeys(name) ?? []) {
			const max = byName.get(key)?.max
			expect(max?.status === 'known' && max.value).toBe(1)
		}
		expect(subLimitKeys(name)).toHaveLength(2)
	})

	it('reads Action Surge and Indomitable at Fighter 20 from the level table (D120)', () => {
		const surge = byName.get('Action Surge')?.max
		const indomitable = byName.get('Indomitable')?.max
		expect(surge?.status === 'known' && surge.value).toBe(2)
		expect(indomitable?.status === 'known' && indomitable.value).toBe(3)
	})

	it.each(['Power of Shadow', 'Ritual Caster'])('%s: one use, from "can’t use this benefit again" (D197)', (name) => {
		const resource = byName.get(name)
		expect(resource?.max.status === 'known' && resource.max.value).toBe(1)
		expect(resource?.shortRest).toBeNull()
	})

	// D194: +9 RHW (Refined Reanimation, Reanimated Companion, Empowered Channeling, Divine Reaper, Ancient Might, Ghost Walk,
	// Umbral Form, Necrotic Husk, Survivor), -2 with their superseded subclasses (Telekinetic Master|TCE, Strength of the Grave|XGE).
	// D201: +12 FRHoF (subclass features, Epic Boons, Genie Magic), 3 of them Short Rest (Boon of Terror, Boon of the Soul Drinker, Group Recovery).
	// D367: +5 TGS2 (Improved Launch, Bloodbound, Hurricane on a Short Rest; Sight Beyond Sight, Arcane Conduit on a Long Rest).
	// D420: +1 Hexblade's Curse (untagged XGE recharge, Short Rest).
	// D458: +35 single uses (29 untagged XGE/TCE/RHW features, feats and invocations, 6 runes), Arcane Shot and Fighting Spirit.
	// D499: +3 single uses (Consult the Spirits, Walker in Dreams, Boon of Fate).
	// D503: +7 single uses (Tides of Chaos, Arcane Ward and five TCE features a spell slot can buy again).
	// D507: +1 Reanimated Companion, +2 Manifest Mind (one of them the Proficiency Bonus).
	it("holds 161 known maxima: 127 single uses, the 2 level-table ones, the 28 of D414, Arcane Shot, Fighting Spirit and Metamagic Adept", () => {
		expect(singleUse).toHaveLength(161)
		expect(singleUse.filter((resource) => resource.max.status === 'known' && resource.max.value === 1)).toHaveLength(127)
	})

	it('D458: every untagged row matches the real text and is known', () => {
		expect(Object.keys(UNTAGGED_USES).filter((name) => byName.get(name)?.max.status !== 'known')).toEqual([])
		expect(byName.get('Arcane Shot')?.max).toMatchObject({ value: 2 })
		expect(byName.get('Fighting Spirit')).toMatchObject({ max: { value: 3 }, shortRest: null })
		expect(byName.get('Metamagic Adept')).toMatchObject({ max: { value: 2 }, shortRest: null })
	})

	it.each([[3, 1], [14, 1], [15, 2], [20, 2]])('D458: a rune at Rune Knight %i has %i use(s), back on a Short Rest', (level, uses) => {
		const fighter = character('Fighter', level)
		const held = { ...fighter, classes: [{ ...fighter.classes[0], subclass: 'Rune Knight' }] }
		const [rune] = computeCharacterResources(held, [], features.filter((feature) => feature.name === 'Fire Rune'))
		expect(rune).toMatchObject({ name: 'Fire Rune', max: { status: 'known', value: uses }, shortRest: 'all' })
	})

	it('counts every D414 row at the Fighter 20 Proficiency Bonus, Long Rest only', () => {
		const rows = [...PROFICIENCY_BONUS_USES].map((name) => byName.get(name))
		expect(rows.map((resource) => resource?.max.status === 'known' && resource.max.value)).toEqual(Array(28).fill(6))
		expect(rows.filter((resource) => resource?.shortRest !== null)).toEqual([])
	})

	it('returns the whole pool on a Short Rest for exactly the ones whose recharge sentence names one', () => {
		const onShortRest = singleUse.filter((resource) => resource.shortRest === 'all').map((resource) => resource.name).sort()
		expect(onShortRest).toEqual(
			[
				'Aberrant Dragonmark (benefit)', 'Boon of Fate', 'Consult the Spirits', // D499
				'Action Surge', 'Clairvoyant Combatant', 'Illusory Self', 'Mage Slayer', 'Psi-Powered Leap', 'Stroke of Luck', 'Telekinetic Movement', 'The Third Eye',
				'Unbreakable Majesty', 'Divine Reaper', 'Empowered Channeling', 'Necrotic Husk',
				'Boon of Terror', 'Boon of the Soul Drinker', 'Group Recovery',
				'Improved Launch', 'Bloodbound', 'Hurricane',
				'Aberrant Dragonmark (spell)',
				"Hexblade's Curse",
				'Arcane Shot', 'Cloud Rune', 'Fire Rune', 'Frost Rune', 'Hill Rune', 'Stone Rune', 'Storm Rune', 'Cloak of Flies', 'Detect Portal', 'Ethereal Step',
				'Fade Away', 'Fathomless Plunge', 'Favored by the Gods', 'Ghostly Gaze', "Magic-User's Nemesis", 'Mantle of Whispers', 'Master Duelist',
				'Orcish Fury', 'Potent Dragonmark', 'Second Chance', 'Spirit Totem', 'Tomb of Levistus', 'Wind Soul', 'Words of Terror',
			].sort(),
		)
	})
})

describe('species trait uses (D186)', () => {
	const BREATH: ResourceFeature = {
		name: 'Breath Weapon',
		entries: ['You can use this Breath Weapon a number of times equal to your {@variantrule Proficiency|XPHB|Proficiency Bonus}, and you regain all expended uses when you finish a {@variantrule Long Rest|XPHB}.'],
	}
	const HEALING_HANDS: ResourceFeature = { name: 'Healing Hands', entries: ["Once you use this trait, you can't use it again until you finish a {@variantrule Long Rest|XPHB}."] }
	const ADRENALINE: ResourceFeature = {
		name: 'Adrenaline Rush',
		entries: ['You can use this trait a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a {@variantrule Short Rest|XPHB|Short} or {@variantrule Long Rest|XPHB}.'],
	}

	it.each([
		['PB per Long Rest', BREATH, { max: 'proficiencyBonus', shortRest: false }],
		['once per Long Rest', HEALING_HANDS, { max: 'one', shortRest: false }],
		['PB per Short or Long Rest', ADRENALINE, { max: 'proficiencyBonus', shortRest: true }],
		['PB, regaining, lower case', { name: 'Shifting', entries: ['You can shift a number of times equal to your proficiency bonus, regaining all expended uses when you finish a long rest.'] }, { max: 'proficiencyBonus', shortRest: false }],
		['PB, regain in the next sentence', { name: 'Fey Gift', entries: ['You can do so a number of times equal to your proficiency bonus. You regain all expended uses when you finish a long rest.'] }, { max: 'proficiencyBonus', shortRest: false }],
	])('%s', (_label, trait, uses) => {
		expect(speciesTraitUses(trait)).toEqual(uses)
	})

	it('Merge with Stone counts its Blade Ward casts; its Pass without Trace has its own counter (D500)', () => {
		const entries = ["You can cast it a number of times equal to your proficiency bonus, regaining all expended uses when you finish a long rest. Once you cast that spell, you can't do so again until you finish a long rest."]
		expect(speciesTraitUses({ name: 'Merge with Stone', entries })).toEqual({ max: 'proficiencyBonus', shortRest: false })
	})

	it.each([
		['a bare rest mention', { name: 'Trance', entries: ['You finish a {@variantrule Long Rest|XPHB} in 4 hours.'] }],
		['a spell regained in another way', { name: 'Fiendish Legacy', entries: ['You can cast it once without a spell slot, and you regain the ability to cast it that way when you finish a Long Rest.'] }],
		[
			'both limits in one trait',
			{
				name: 'Two Limits',
				entries: ["You can cast it a number of times equal to your proficiency bonus, regaining all expended uses when you finish a long rest. Once you cast it, you can't do so again until you finish a long rest."],
			},
		],
	])('no count for %s', (_label, trait) => {
		expect(speciesTraitUses(trait)).toBeNull()
	})

	it('files each trait under its own name with PB or one use, and what a Short Rest returns', () => {
		const resources = computeCharacterResources(character('Fighter', 5), CLASSES, [], [BREATH, HEALING_HANDS, ADRENALINE, { name: 'Trance', entries: [] }])
		expect(resources.map((r) => [r.name, r.max.status === 'known' && r.max.value, r.shortRest])).toEqual([
			['Adrenaline Rush', 3, 'all'],
			['Breath Weapon', 3, null],
			['Healing Hands', 1, null],
		])
	})

	it('a class resource of the same name wins', () => {
		const [rage] = computeCharacterResources(character('Barbarian', 5), CLASSES, [RAGE], [{ ...HEALING_HANDS, name: 'Rage' }])
		expect(rage.max.status === 'known' && rage.max.value).toBe(4)
	})
})

describe('clamping spent counts to the current maximum (slice 9b1)', () => {
	const resources: CharacterResource[] = [
		{ name: 'Rage', dataNames: ['Rage'], max: { status: 'known', value: 3, breakdown: [] }, shortRest: 'one' },
		{ name: 'Superiority Die', dataNames: ['Superiority Die'], max: { status: 'unknown', reason: 'not in the data' }, shortRest: null },
	]

	it('brings a count above the maximum down to it', () => {
		expect(resourceUsesWithinMaxima({ Rage: 4 }, resources)).toEqual({ Rage: 3 })
	})

	it('leaves a count at or below the maximum alone', () => {
		expect(resourceUsesWithinMaxima({ Rage: 2 }, resources)).toEqual({ Rage: 2 })
	})

	it('never clamps a resource whose maximum is not in the data', () => {
		expect(resourceUsesWithinMaxima({ 'Superiority Die': 9 }, resources)).toEqual({ 'Superiority Die': 9 })
	})

	it('leaves a key no resource in the list claims alone', () => {
		expect(resourceUsesWithinMaxima({ 'Sorcery Point': 5 }, resources)).toEqual({ 'Sorcery Point': 5 })
	})

	it('writes a zeroed count, and an emptied record, as absence', () => {
		expect(resourceUsesWithinMaxima({ Rage: 0 }, resources)).toBeUndefined()
		expect(resourceUsesWithinMaxima({}, resources)).toBeUndefined()
		expect(resourceUsesWithinMaxima(undefined, resources)).toBeUndefined()
	})
})

describe('D410 Battle Master Superiority Die', () => {
	const dice = (level: number, subclass: string | null) => {
		const pool = computeCharacterResources(character('Fighter', level, subclass), CLASSES, []).find((resource) => resource.name === 'Superiority Die')
		return pool?.max.status === 'known' ? pool.max.value : null
	}

	it('counts 4 from level 3, 5 from level 7 and 6 from level 15, with no maneuver picked', () => {
		expect([dice(3, 'Battle Master'), dice(7, 'Battle Master'), dice(15, 'Battle Master')]).toEqual([4, 5, 6])
	})

	it('gives no pool to a Champion, a subclass-less Fighter or a Battle Master below level 3', () => {
		expect([dice(3, 'Champion'), dice(5, null), dice(2, 'Battle Master')]).toEqual([null, null, null])
	})

	describe('D416 Superior Technique', () => {
		const pool = (extra: Partial<Character>, subclass: string | null) =>
			computeCharacterResources({ ...character('Fighter', 3, subclass), ...extra }, CLASSES, []).find((resource) => resource.name === 'Superiority Die')
		const style = { fightingStyles: [{ className: 'Fighter', classSource: 'XPHB', name: 'Superior Technique', source: 'TCE' }] }

		it('adds one die with its own breakdown line', () => {
			expect(pool(style, 'Battle Master')?.max).toMatchObject({
				status: 'known',
				value: 5,
				breakdown: [{ source: 'Fighter level 3: Superiority Die', amount: 4 }, { source: 'Superior Technique', amount: 1 }],
			})
		})

		it('also counts a pick stored as an optional feature', () => {
			const picked = { optionalFeatureChoices: [{ featureType: 'FS:F', choices: [{ name: 'Superior Technique', source: 'TCE' }] }] }
			expect(pool(picked, 'Battle Master')?.max).toMatchObject({ value: 5 })
		})

		it('gives a Fighter without Battle Master no new pool', () => {
			expect(pool(style, 'Champion')).toBeUndefined()
		})
	})
})

describe('D412 uses counted by an ability modifier', () => {
	const BARDIC: ResourceFeature = {
		name: 'Bardic Inspiration',
		entries: [
			'You can confer a Bardic Inspiration die a number of times equal to your Charisma modifier (minimum of once), and you regain all expended uses when you finish a {@variantrule Long Rest|XPHB}.',
		],
	}
	const FONT: ResourceFeature = { name: 'Font of Inspiration', entries: ['You now regain all your expended uses of Bardic Inspiration when you finish a {@variantrule Short Rest|XPHB} or Long Rest.'] }
	const scores = (modifier: number): AbilityScores =>
		Object.fromEntries(ABILITIES.map((ability) => [ability, known({ score: 10 + 2 * modifier, modifier }, [])])) as AbilityScores

	it('takes the final modifier, with a breakdown line', () => {
		const [bardic] = computeCharacterResources(character('Bard', 1), CLASSES, [BARDIC], [], scores(3))
		expect(bardic.max).toMatchObject({ status: 'known', value: 3, breakdown: [{ source: 'Charisma modifier +3', amount: 3 }] })
		expect(bardic.shortRest).toBeNull()
	})

	it('never goes below one use', () => {
		const [bardic] = computeCharacterResources(character('Bard', 1), CLASSES, [BARDIC], [], scores(-1))
		expect(bardic.max).toMatchObject({ status: 'known', value: 1 })
	})

	it('comes back on a Short Rest once Font of Inspiration is held', () => {
		const bardic = computeCharacterResources(character('Bard', 5), CLASSES, [BARDIC, FONT], [], scores(3)).find((r) => r.name === 'Bardic Inspiration')
		expect(bardic?.shortRest).toBe('all')
	})

	it('stays not in the data without ability scores, or when the text counts some other way', () => {
		expect(computeCharacterResources(character('Bard', 1), CLASSES, [BARDIC])[0].max.status).toBe('unknown')
		const older = { ...BARDIC, entries: ['You can use this feature a number of times equal to your Proficiency Bonus. You regain all expended uses when you finish a {@variantrule Long Rest|XPHB}.'] }
		expect(computeCharacterResources(character('Bard', 1), CLASSES, [older], [], scores(3))[0].max.status).toBe('unknown')
	})

	it('D415: an untagged XGE row is a resource too', () => {
		const mark: ResourceFeature = {
			name: 'Unwavering Mark',
			entries: ['You can make this special attack a number of times equal to your Strength modifier (minimum of once), and you regain all expended uses of it when you finish a long rest.'],
		}
		const [resource] = computeCharacterResources(character('Fighter', 10), CLASSES, [mark], [], scores(2))
		expect(resource).toMatchObject({ name: 'Unwavering Mark', max: { status: 'known', value: 2 }, shortRest: null })
	})
})

describe('D414 uses counted by the Proficiency Bonus', () => {
	// TCE: untagged rests, lowercase "proficiency bonus".
	const GIANTS_MIGHT: ResourceFeature = {
		name: "Giant's Might",
		entries: ['You can use this feature a number of times equal to your proficiency bonus, and you regain all expended uses of it when you finish a long rest.'],
	}
	// XPHB-era feat: the stripped Proficiency Bonus tag reads "Proficiency".
	const FAIRY_TRICKSTER: ResourceFeature = {
		name: 'Fairy Trickster',
		entries: ['You can use this benefit a number of times equal to your {@variantrule Proficiency|XPHB|Proficiency Bonus}, and you regain all expended uses when you finish a {@variantrule Long Rest|XPHB}.'],
	}
	const max = (resource: CharacterResource | undefined) => (resource?.max.status === 'known' ? resource.max.value : null)

	it('counts the Proficiency Bonus with a breakdown line, Long Rest only, though TCE carries no rest tag', () => {
		const [might] = computeCharacterResources(character('Fighter', 5, 'Rune Knight'), CLASSES, [GIANTS_MIGHT])
		expect(might.max).toMatchObject({ status: 'known', value: 3, breakdown: [{ source: 'Proficiency Bonus +3', amount: 3 }] })
		expect(might.shortRest).toBeNull()
		expect(max(computeCharacterResources(character('Fighter', 9, 'Rune Knight'), CLASSES, [GIANTS_MIGHT])[0])).toBe(4)
	})

	it('reads the bonus from total character level across classes', () => {
		const multiclass: Character = {
			id: 'c1',
			name: 'Test',
			classes: [
				{ className: 'Fighter', classSource: 'XPHB', subclass: 'Rune Knight', level: 3 },
				{ className: 'Wizard', classSource: 'XPHB', subclass: null, level: 2 },
			],
		}
		expect(max(computeCharacterResources(multiclass, CLASSES, [GIANTS_MIGHT]).find((r) => r.name === "Giant's Might"))).toBe(3)
	})

	it('reads the tagged feat phrasing', () => {
		expect(max(computeCharacterResources(character('Fighter', 4), CLASSES, [FAIRY_TRICKSTER])[0])).toBe(2)
	})

	it('ignores a feature outside the table, and a table name whose text counts some other way', () => {
		const other = { ...GIANTS_MIGHT, name: 'Some Other Might' }
		expect(computeCharacterResources(character('Fighter', 5), CLASSES, [other])).toEqual([])
		const reworded = { ...GIANTS_MIGHT, entries: ['You can use this feature twice, and you regain all expended uses when you finish a {@variantrule Long Rest|XPHB}.'] }
		expect(computeCharacterResources(character('Fighter', 5), CLASSES, [reworded])[0].max.status).toBe('unknown')
	})
})

describe('D418 Lay on Hands, a multiple of the Paladin level', () => {
	const LAY_ON_HANDS: ResourceFeature = {
		name: 'Lay on Hands',
		className: 'Paladin',
		entries: [
			'You have a pool of healing power that replenishes when you finish a {@variantrule Long Rest|XPHB}. With that pool, you can restore a total number of Hit Points equal to five times your Paladin level.',
		],
	}
	const hexadin: Character = {
		id: 'c1',
		name: 'Test',
		classes: [
			{ className: 'Paladin', classSource: 'XPHB', subclass: null, level: 7 },
			{ className: 'Warlock', classSource: 'XPHB', subclass: null, level: 5 },
		],
	}

	it('is 5 x Paladin level with a breakdown line, and Long Rest only', () => {
		const [pool] = computeCharacterResources(character('Paladin', 1), CLASSES, [LAY_ON_HANDS])
		expect(pool).toMatchObject({ name: 'Lay on Hands', max: { status: 'known', value: 5, breakdown: [{ source: 'Paladin level 1 x 5: Lay on Hands', amount: 5 }] }, shortRest: null })
	})

	it('counts the Paladin levels only in a multiclass', () => {
		const [pool] = computeCharacterResources(hexadin, CLASSES, [LAY_ON_HANDS])
		expect(pool.max).toMatchObject({ status: 'known', value: 35 })
	})

	it('needs the sentence in the held text, and a Paladin level', () => {
		const reworded = { ...LAY_ON_HANDS, entries: ['You have a pool of healing power that replenishes when you finish a long rest.'] }
		expect(computeCharacterResources(character('Paladin', 5), CLASSES, [reworded])).toEqual([])
		expect(computeCharacterResources(character('Fighter', 5), CLASSES, [LAY_ON_HANDS])[0].max.status).toBe('unknown')
	})
})

describe("D420 Hexblade's Curse, one use back on a short or long rest (untagged XGE text)", () => {
	const HEXBLADES_CURSE: ResourceFeature = {
		name: "Hexblade's Curse",
		className: 'Warlock',
		entries: [
			'Starting at 1st level, you gain the ability to place a baleful curse on someone. As a bonus action, choose one creature you can see within 30 feet of you.',
			{ type: 'list', items: ['You gain a bonus to damage rolls against the cursed target.'] },
			"You can't use this feature again until you finish a short or long rest.",
		],
	}

	it('has one use, and a Short Rest returns it', () => {
		const [curse] = computeCharacterResources(character('Warlock', 3), CLASSES, [HEXBLADES_CURSE])
		expect(curse).toMatchObject({ name: "Hexblade's Curse", max: { status: 'known', value: 1 }, shortRest: 'all' })
	})

	it('needs the recharge sentence in the held text', () => {
		const reworded = { ...HEXBLADES_CURSE, entries: ['As a bonus action, choose one creature you can see within 30 feet of you.'] }
		expect(computeCharacterResources(character('Warlock', 3), CLASSES, [reworded])).toEqual([])
	})
})

describe('D490 uses of an armor model — against the generated data', () => {
	const features = (JSON.parse(readFileSync('data/subclass-features.json', 'utf8')) as (ResourceFeature & { subclassShortName: string })[]).filter((feature) => feature.subclassShortName === 'Armorer')
	const scores = Object.fromEntries(ABILITIES.map((ability) => [ability, known({ score: 18, modifier: ability === 'intelligence' ? 4 : 0 }, [])])) as AbilityScores
	const uses = (armorModel?: 'Dreadnaught' | 'Guardian' | 'Infiltrator') =>
		computeCharacterResources({ ...character('Artificer', 15, 'Armorer'), ...(armorModel ? { play: { armorModel } } : {}) }, CLASSES, features, [], scores).map((r) => [r.name, r.max.status === 'known' && r.max.value, r.shortRest])

	it('only the chosen model has a counter', () => {
		expect(uses()).toEqual([])
		expect(uses('Dreadnaught')).toEqual([['Dreadnaught', 4, null]])
		expect(uses('Guardian')).toEqual([['Perfected Armor (Guardian)', 4, null]])
		expect(uses('Infiltrator')).toEqual([['Perfected Armor (Infiltrator)', 4, null]])
	})
})

describe('D499 a rest rule in another feature — against the generated data', () => {
	const read = (name: string) => JSON.parse(readFileSync(`data/${name}`, 'utf8')) as (ResourceFeature & { level: number })[]
	const scores = Object.fromEntries(ABILITIES.map((ability) => [ability, known({ score: 18, modifier: 4 }, [])])) as AbilityScores
	const artificer = read('class-features.json').filter((feature) => feature.className === 'Artificer')
	const feats = read('feats.json')
	const flash = (level: number, attuned: boolean) => {
		const inventory = [{ name: 'Cloak of Protection', source: 'XDMG', quantity: 1, ...(attuned ? { attuned: true as const } : {}) }]
		const held = { ...character('Artificer', level), inventory } as unknown as Parameters<typeof computeCharacterResources>[0]
		return computeCharacterResources(held, CLASSES, artificer.filter((feature) => feature.level <= level), [], scores).find((resource) => resource.name === 'Flash of Genius')?.shortRest
	}

	it('Flash of Genius: nothing before 14, one use from 14, all at 20 with an attuned item', () => {
		expect(flash(13, true)).toBeNull()
		expect(flash(14, true)).toBe('one')
		expect(flash(20, false)).toBe('one')
		expect(flash(20, true)).toBe('all')
	})

	it('Aberrant Fortitude is back on a Short Rest only with Greater Aberrant Mark', () => {
		const benefit = (...names: string[]) =>
			computeCharacterResources(character('Fighter', 8), [], feats.filter((feat) => names.includes(feat.name))).find((resource) => resource.name === 'Aberrant Dragonmark (benefit)')?.shortRest
		expect(benefit('Aberrant Dragonmark')).toBeNull()
		expect(benefit('Aberrant Dragonmark', 'Greater Aberrant Mark')).toBe('all')
	})

	it('only Tireless lowers Exhaustion on a Short Rest', () => {
		const everything = [...read('class-features.json'), ...read('subclass-features.json'), ...feats, ...read('optional-features.json')]
		expect(shortRestLowersExhaustion(everything.filter((feature) => feature.name === 'Tireless'))).toBe(true)
		expect(shortRestLowersExhaustion(everything.filter((feature) => feature.name !== 'Tireless'))).toBe(false)
	})

	it('no other feature says "finish a Short Rest" next to Exhaustion', () => {
		const everything = [...read('class-features.json'), ...read('subclass-features.json'), ...feats, ...read('optional-features.json')]
		const text = (feature: ResourceFeature) => JSON.stringify(feature.entries).replace(/\{@\w+ ([^|}]*)[^}]*\}/g, '$1')
		expect(everything.filter((feature) => /short rest[^.]*exhaustion/i.test(text(feature))).map((feature) => feature.name)).toEqual(['Tireless'])
	})
})
