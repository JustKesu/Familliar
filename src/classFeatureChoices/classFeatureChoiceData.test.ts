import { describe, expect, it } from 'vitest'
import { chosenClassFeatureChoicesFrom, classFeatureChoicesFrom, unchosenClassFeatureChoicesFrom } from './classFeatureChoiceData'
import type { ResolverData } from '../featureResolver'

/** Mirrors the real shape: a counted `options` node of refClassFeature pointers, with the targets as their own class-features.json records (D33 ids). */
const classFeatures = [
	{
		name: 'Divine Order',
		className: 'Cleric',
		classSource: 'XPHB',
		level: 1,
		source: 'XPHB',
		id: 'cf|divine order|cleric|xphb|1|xphb',
		entries: [
			'You have dedicated yourself to one of the following sacred roles of your choice.',
			{
				type: 'options',
				count: 1,
				entries: [
					{ type: 'refClassFeature', classFeature: 'Protector|Cleric|XPHB|1|XPHB' },
					{ type: 'refClassFeature', classFeature: 'Thaumaturge|Cleric|XPHB|1|XPHB' },
				],
			},
		],
	},
	{ name: 'Protector', className: 'Cleric', classSource: 'XPHB', level: 1, source: 'XPHB', id: 'cf|protector|cleric|xphb|1|xphb', entries: ['Protector text.'] },
	{
		name: 'Thaumaturge',
		className: 'Cleric',
		classSource: 'XPHB',
		level: 1,
		source: 'XPHB',
		id: 'cf|thaumaturge|cleric|xphb|1|xphb',
		entries: ['Thaumaturge text.'],
	},
	// The short-form uid Druid actually uses: no trailing |source, since it repeats classSource.
	{
		name: 'Elemental Fury',
		className: 'Druid',
		classSource: 'XPHB',
		level: 7,
		source: 'XPHB',
		id: 'cf|elemental fury|druid|xphb|7|xphb',
		entries: [{ type: 'options', count: 1, entries: [{ type: 'refClassFeature', classFeature: 'Primal Strike|Druid|XPHB|7' }] }],
	},
	{
		name: 'Primal Strike',
		className: 'Druid',
		classSource: 'XPHB',
		level: 7,
		source: 'XPHB',
		id: 'cf|primal strike|druid|xphb|7|xphb',
		entries: ['Primal Strike text.'],
	},
	// A counted options node of refOptionalfeature pointers — the ClassOptionalFeaturePicker's job, never this one's.
	{
		name: 'Metamagic Options',
		className: 'Sorcerer',
		classSource: 'XPHB',
		level: 2,
		source: 'XPHB',
		id: 'cf|metamagic options|sorcerer|xphb|2|xphb',
		entries: [{ type: 'options', count: 2, entries: [{ type: 'refOptionalfeature', optionalfeature: 'Careful Spell|XPHB' }] }],
	},
	// No count: a plain container for parts the character receives all of, not a choice.
	{
		name: 'Uncounted Feature',
		className: 'Cleric',
		classSource: 'XPHB',
		level: 2,
		source: 'XPHB',
		id: 'cf|uncounted feature|cleric|xphb|2|xphb',
		entries: [{ type: 'options', entries: [{ type: 'refClassFeature', classFeature: 'Protector|Cleric|XPHB|1|XPHB' }] }],
	},
]

const data: ResolverData = { classFeatures, subclassFeatures: [], optionalFeatures: [], feats: [] }

describe('classFeatureChoicesFrom', () => {
	it('offers a counted refClassFeature options node with each option resolved to its own text', () => {
		const choices = classFeatureChoicesFrom(classFeatures, data, 'Cleric', 'XPHB', 1)
		expect(choices).toHaveLength(1)
		expect(choices[0]).toMatchObject({ featureName: 'Divine Order', grantedAtLevel: 1, count: 1 })
		expect(choices[0].options.map((option) => option.name)).toEqual(['Protector', 'Thaumaturge'])
		expect(choices[0].options[1]).toMatchObject({ entries: ['Thaumaturge text.'], found: true })
	})

	it('resolves an option whose uid omits the source segment (Druid short form)', () => {
		const choices = classFeatureChoicesFrom(classFeatures, data, 'Druid', 'XPHB', 7)
		expect(choices[0].options[0]).toMatchObject({ name: 'Primal Strike', entries: ['Primal Strike text.'], found: true })
	})

	it('ignores an options node of refOptionalfeature pointers — ClassOptionalFeaturePicker owns those', () => {
		expect(classFeatureChoicesFrom(classFeatures, data, 'Sorcerer', 'XPHB', 20)).toEqual([])
	})

	it('ignores an options node with no count — the character receives every listed part', () => {
		const choices = classFeatureChoicesFrom(classFeatures, data, 'Cleric', 'XPHB', 20)
		expect(choices.map((choice) => choice.featureName)).toEqual(['Divine Order'])
	})

	it('does not offer a feature the character has not reached the level for', () => {
		expect(classFeatureChoicesFrom(classFeatures, data, 'Druid', 'XPHB', 6)).toEqual([])
	})

	it('keeps an unresolvable option visible rather than dropping it (D43)', () => {
		const orphan = [
			{
				name: 'Broken Order',
				className: 'Bard',
				classSource: 'XPHB',
				level: 1,
				source: 'XPHB',
				id: 'cf|broken order|bard|xphb|1|xphb',
				entries: [{ type: 'options', count: 1, entries: [{ type: 'refClassFeature', classFeature: 'Nowhere|Bard|XPHB|1|XPHB' }] }],
			},
		]
		const choices = classFeatureChoicesFrom(orphan, { ...data, classFeatures: orphan }, 'Bard', 'XPHB', 1)
		expect(choices[0].options[0]).toMatchObject({ name: 'Nowhere', found: false })
	})
})

describe('chosenClassFeatureChoicesFrom', () => {
	const character = {
		classes: [{ className: 'Cleric', classSource: 'XPHB', level: 1 }],
		classFeatureChoices: [
			{ className: 'Cleric', classSource: 'XPHB', featureName: 'Divine Order', grantedAtLevel: 1, optionName: 'Thaumaturge' },
		],
	}

	it('joins a stored pick to the text of the option it names', () => {
		expect(chosenClassFeatureChoicesFrom(character, data)).toEqual([
			{
				featureName: 'Divine Order',
				className: 'Cleric',
				grantedAtLevel: 1,
				optionName: 'Thaumaturge',
				entries: ['Thaumaturge text.'],
				found: true,
				// R6 (D184): the parent's own text, for its Features & Traits row.
				featureEntries: classFeatures[0].entries,
			},
		])
	})

	it('returns nothing for a character that made no choice', () => {
		expect(chosenClassFeatureChoicesFrom({ classes: character.classes }, data)).toEqual([])
	})

	it('keeps a pick whose option is no longer offered, marked not-found (D43)', () => {
		const stale = {
			classes: [{ className: 'Cleric', classSource: 'XPHB', level: 1 }],
			classFeatureChoices: [
				{ className: 'Cleric', classSource: 'XPHB', featureName: 'Divine Order', grantedAtLevel: 1, optionName: 'Gone' },
			],
		}
		expect(chosenClassFeatureChoicesFrom(stale, data)).toEqual([
			{ featureName: 'Divine Order', className: 'Cleric', grantedAtLevel: 1, optionName: 'Gone', entries: [], found: false, featureEntries: classFeatures[0].entries },
		])
	})
})

describe('D463: choices the options test misses', () => {
	const record = (name: string, className: string, level: number, entries: unknown[]) => ({
		name,
		className,
		classSource: 'XPHB',
		level,
		source: 'XPHB',
		id: `cf|${name.toLowerCase()}|${className.toLowerCase()}|xphb|${level}|xphb`,
		entries,
	})
	const features = [
		record('Blessed Strikes', 'Cleric', 7, [
			'You gain one of the following options of your choice.',
			{ type: 'entries', entries: ['Divine Strike', 'Potent Spellcasting'].map((name) => ({ type: 'refClassFeature', classFeature: `${name}|Cleric|XPHB|7` })) },
		]),
		record('Divine Strike', 'Cleric', 7, ['Strike text.']),
		record('Potent Spellcasting', 'Cleric', 7, ['Potent text.']),
		...[11, 13, 15, 17].map((level) => record('Mystic Arcanum', 'Warlock', level, ['Arcanum text.'])),
	]
	const resolver: ResolverData = { ...data, classFeatures: features }
	const spell = (name: string, level: number, className = 'Warlock') => ({ name, source: 'XPHB', level, entries: [`${name} text.`], availableTo: { classes: [{ name: className, classSource: 'XPHB' }] } })
	const spells = [spell('True Seeing', 6), spell('Eyebite', 6), spell('Heal', 6, 'Cleric'), spell('Plane Shift', 7)]

	it('offers one of the two Blessed Strikes options at Cleric 7', () => {
		expect(classFeatureChoicesFrom(features, resolver, 'Cleric', 'XPHB', 6)).toEqual([])
		const [choice] = classFeatureChoicesFrom(features, resolver, 'Cleric', 'XPHB', 7)
		expect(choice).toMatchObject({ featureName: 'Blessed Strikes', count: 1, grantedAtLevel: 7 })
		expect(choice.options.map((option) => option.name)).toEqual(['Divine Strike', 'Potent Spellcasting'])
	})

	it('gives one arcanum each at Warlock 11, 13, 15 and 17, of Warlock spells of that level only', () => {
		expect(classFeatureChoicesFrom(features, resolver, 'Warlock', 'XPHB', 10, spells)).toEqual([])
		const choices = classFeatureChoicesFrom(features, resolver, 'Warlock', 'XPHB', 17, spells)
		expect(choices.map((choice) => [choice.grantedAtLevel, choice.spellLevel])).toEqual([[11, 6], [13, 7], [15, 8], [17, 9]])
		expect(choices[0].options.map((option) => option.name)).toEqual(['Eyebite', 'True Seeing'])
	})

	it('names every choice the character still owes, for the sheet to say so', () => {
		const warlock = {
			classes: [{ className: 'Warlock', classSource: 'XPHB', level: 13 }],
			classFeatureChoices: [{ className: 'Warlock', classSource: 'XPHB', featureName: 'Mystic Arcanum (level 6 spell)', grantedAtLevel: 11, optionName: 'Eyebite', optionSource: 'XPHB' }],
		}
		expect(chosenClassFeatureChoicesFrom(warlock, resolver, spells)[0]).toMatchObject({ found: true, entries: ['Eyebite text.'] })
		expect(unchosenClassFeatureChoicesFrom(warlock, resolver).map((choice) => choice.featureName)).toEqual(['Mystic Arcanum (level 7 spell)'])
	})
})
