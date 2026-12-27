import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
	dedupeAlwaysPreparedSpells,
	extractClassAlwaysPreparedSpells,
	extractSubclassAlwaysPreparedSpells,
	levelForPactSlotRank,
	parseDailySubkey,
	parseSpellRef,
	type AlwaysPreparedSpell,
} from './subclassPreparedSpells'

/** Real Warlock Pact Magic slotLevel-by-character-level progression (spellSlots.ts's PactSlots.slotLevel), levels 1-9: rank rises at 1st/3rd/5th/7th/9th. */
const warlockPactSlotsByLevel = [
	{ count: 1, slotLevel: 1 },
	{ count: 2, slotLevel: 1 },
	{ count: 2, slotLevel: 2 },
	{ count: 2, slotLevel: 2 },
	{ count: 2, slotLevel: 3 },
	{ count: 2, slotLevel: 3 },
	{ count: 2, slotLevel: 4 },
	{ count: 2, slotLevel: 4 },
	{ count: 2, slotLevel: 5 },
]

const forgeDomain = {
	entryType: 'subclass',
	name: 'Forge Domain',
	source: 'XPHB',
	className: 'Cleric',
	classSource: 'XPHB',
	additionalSpells: [
		{
			prepared: {
				'3': ['identify', 'searing smite|xphb'],
				'5': ['heat metal', 'magic weapon'],
			},
		},
	],
}

const knownOnlySubclass = {
	entryType: 'subclass',
	name: 'Fiend',
	source: 'XPHB',
	className: 'Warlock',
	classSource: 'XPHB',
	additionalSpells: [
		{
			known: {
				'1': ['burning hands'],
			},
		},
	],
}

const innateOnlySubclass = {
	entryType: 'subclass',
	name: 'Path of the Ancestral Guardian',
	source: 'XPHB',
	className: 'Barbarian',
	classSource: 'XPHB',
	additionalSpells: [
		{
			innate: {
				'10': ['augury', 'clairvoyance'],
			},
		},
	],
}

const mixedPreparedKnownSubclass = {
	entryType: 'subclass',
	name: 'Grave Domain',
	source: 'XPHB',
	className: 'Cleric',
	classSource: 'XPHB',
	additionalSpells: [
		{
			prepared: {
				'1': ['identify'],
			},
			known: {
				'1': ['burning hands'],
			},
		},
	],
}

const wrappedInnateSubclass = {
	entryType: 'subclass',
	name: 'Psi Warrior',
	source: 'XPHB',
	className: 'Fighter',
	classSource: 'XPHB',
	additionalSpells: [
		{
			innate: {
				'18': { daily: { '1': ['heat metal'] } },
			},
		},
	],
}

const nonNumericLevelKeySubclass = {
	entryType: 'subclass',
	name: 'Archfey Patron',
	source: 'XPHB',
	className: 'Warlock',
	classSource: 'XPHB',
	additionalSpells: [
		{
			innate: {
				_: { daily: { cha: ['identify'] } },
			},
		},
	],
}

/** Real Path of the Wild Heart shape (this task): a `ritual`-wrapped innate grant — cast as a ritual instead of a slot. */
const ritualWrappedSubclass = {
	entryType: 'subclass',
	name: 'Path of the Wild Heart',
	source: 'XPHB',
	className: 'Barbarian',
	classSource: 'XPHB',
	additionalSpells: [
		{
			innate: {
				'3': { ritual: ['identify'] },
			},
		},
	],
}

/** Real Way of the Sun Soul shape (this task): a `resource`-wrapped innate grant costing the entry's own named resource. */
const resourceWrappedSubclass = {
	entryType: 'subclass',
	name: 'Way of the Sun Soul',
	source: 'XGE',
	className: 'Monk',
	classSource: 'XPHB',
	additionalSpells: [
		{
			ability: 'wis',
			resourceName: 'Ki',
			innate: {
				'6': { resource: { '2': ['identify'] } },
			},
		},
	],
}

const expandedPoolOnlySubclass = {
	entryType: 'subclass',
	name: 'Eldritch Knight',
	source: 'XPHB',
	className: 'Fighter',
	classSource: 'XPHB',
	additionalSpells: [
		{
			expanded: {
				'3': [{ all: 'level=0|class=Wizard' }, { all: 'level=1|class=Wizard' }],
			},
		},
	],
}

const expandedPlusKnownSubclass = {
	entryType: 'subclass',
	name: 'Arcane Trickster',
	source: 'XPHB',
	className: 'Rogue',
	classSource: 'XPHB',
	additionalSpells: [
		{
			known: {
				'3': ['burning hands'],
			},
			expanded: {
				'3': [{ all: 'level=0|class=Wizard' }, { all: 'level=1|class=Wizard' }],
			},
		},
	],
}

const hexblade = {
	entryType: 'subclass',
	name: 'The Hexblade',
	source: 'XGE',
	className: 'Warlock',
	classSource: 'XPHB',
	additionalSpells: [
		{
			expanded: {
				s1: ['shield', 'wrathful smite'],
				s2: ['blur', 'branding smite'],
				s3: ['blink', 'elemental weapon'],
			},
		},
	],
}

const fathomless = {
	entryType: 'subclass',
	name: 'The Fathomless',
	source: 'TCE',
	className: 'Warlock',
	classSource: 'XPHB',
	additionalSpells: [
		{
			expanded: {
				s1: ['create or destroy water', 'thunderwave'],
				s2: ['gust of wind', 'silence'],
				s3: ['lightning bolt', 'sleet storm'],
				s4: ['summon elemental|tce', 'no such spell'],
			},
		},
	],
}

/** The real, in-use Celestial subclass entry (XPHB "Celestial Patron") — `known`/`prepared` only, no `expanded` at all (D6a's already-handled shape). */
const celestialPatron = {
	entryType: 'subclass',
	name: 'Celestial Patron',
	source: 'XPHB',
	className: 'Warlock',
	classSource: 'XPHB',
	additionalSpells: [
		{
			known: {
				'1': ['sacred flame|xphb#c'],
			},
			prepared: {
				'3': ['cure wounds|xphb'],
			},
		},
	],
}

/** Warlock The Genie (real shape, DATA.md): 4 additionalSpells entries named by genie kind, each rank-keyed s1..s5 plus "9": ["wish"]; only Character.genieKind's entry is granted (D407). */
const genieKindEntry = (name: string, own: [string, string, string, string, string]) => ({
	name,
	expanded: {
		s1: ['detect evil and good', own[0]],
		s2: ['phantasmal force', own[1]],
		s3: ['create food and water', own[2]],
		s4: ['phantasmal killer', own[3]],
		s5: ['creation', own[4]],
		'9': ['wish'],
	},
})
const genie = {
	entryType: 'subclass',
	name: 'The Genie',
	source: 'TCE',
	className: 'Warlock',
	classSource: 'XPHB',
	additionalSpells: [
		genieKindEntry('Dao', ['sanctuary', 'spike growth', 'meld into stone', 'stone shape', 'wall of stone']),
		genieKindEntry('Djinni', ['thunderwave', 'gust of wind', 'wind wall', 'greater invisibility', 'seeming']),
		genieKindEntry('Efreeti', ['burning hands', 'scorching ray', 'fireball', 'fire shield', 'flame strike']),
		genieKindEntry('Marid', ['fog cloud', 'blur', 'sleet storm', 'control water', 'cone of cold']),
	],
}

const noAdditionalSpells = {
	entryType: 'subclass',
	name: 'Champion',
	source: 'XPHB',
	className: 'Fighter',
	classSource: 'XPHB',
	additionalSpells: undefined,
}

/** Real duplicate-emission case (this task, D46 via scripts/investigate-glamour-duplicate-2.js): the SAME level-6 spell sits under both `prepared` and `innate` in the SAME additionalSpells entry. */
const collegeOfGlamour = {
	entryType: 'subclass',
	name: 'College of Glamour',
	source: 'XPHB',
	className: 'Bard',
	classSource: 'XPHB',
	additionalSpells: [
		{
			prepared: {
				'3': ['charm person', 'mirror image'],
				'6': ['command'],
			},
			innate: {
				'6': ['command'],
			},
		},
	],
}

/** Real Divine Soul (Sorcerer, XGE/XPHB) shape — 5 separate additionalSpells entries (one per alignment), each with its own single-spell `known` grant and its own class-level-keyed pool-widening `expanded` (not rank-keyed, so never read by the rank-grant branch). The reported "Bless shows twice" bug did not reproduce against this shape (see docs/REPORT.md) — kept here as a non-overlap regression fixture. */
const divineSoul = {
	entryType: 'subclass',
	name: 'Divine Soul',
	source: 'XGE',
	className: 'Sorcerer',
	classSource: 'XPHB',
	additionalSpells: [
		{ name: 'Good', known: { '1': ['cure wounds'] }, expanded: { '1': [{ all: 'level=0|class=Cleric' }] } },
		{ name: 'Evil', known: { '1': ['inflict wounds'] }, expanded: { '1': [{ all: 'level=0|class=Cleric' }] } },
		{ name: 'Law', known: { '1': ['bless'] }, expanded: { '1': [{ all: 'level=0|class=Cleric' }] } },
		{ name: 'Chaos', known: { '1': ['bane'] }, expanded: { '1': [{ all: 'level=0|class=Cleric' }] } },
		{ name: 'Neutrality', known: { '1': ['protection from evil and good'] }, expanded: { '1': [{ all: 'level=0|class=Cleric' }] } },
	],
}

const collegeOfLore = {
	entryType: 'subclass',
	name: 'College of Lore',
	source: 'XPHB',
	className: 'Bard',
	classSource: 'XPHB',
	additionalSpells: [
		{
			prepared: {
				'6': [{ choose: 'level=0;1;2;3|class=Cleric;Druid;Wizard' }],
			},
		},
	],
}

const classes = [
	forgeDomain,
	knownOnlySubclass,
	innateOnlySubclass,
	mixedPreparedKnownSubclass,
	wrappedInnateSubclass,
	nonNumericLevelKeySubclass,
	ritualWrappedSubclass,
	resourceWrappedSubclass,
	expandedPoolOnlySubclass,
	expandedPlusKnownSubclass,
	hexblade,
	fathomless,
	celestialPatron,
	genie,
	noAdditionalSpells,
	collegeOfLore,
	collegeOfGlamour,
	divineSoul,
]

const identify = { name: 'Identify', source: 'XPHB', level: 1, duration: [{ type: 'instant' }], meta: {} }
const searingSmite = { name: 'Searing Smite', source: 'XPHB', level: 1, duration: [{ type: 'instant' }], meta: {} }
const heatMetal = {
	name: 'Heat Metal',
	source: 'XPHB',
	level: 2,
	duration: [{ type: 'timed', duration: { type: 'minute', amount: 1 }, concentration: true }],
	meta: {},
}
const magicWeapon = { name: 'Magic Weapon', source: 'XPHB', level: 2, duration: [{ type: 'instant' }], meta: {} }
const burningHands = { name: 'Burning Hands', source: 'XPHB', level: 1, duration: [{ type: 'instant' }], meta: {} }
const augury = { name: 'Augury', source: 'XPHB', level: 2, duration: [{ type: 'instant' }], meta: {} }
const clairvoyance = { name: 'Clairvoyance', source: 'XPHB', level: 3, duration: [{ type: 'timed', duration: { type: 'minute', amount: 10 } }], meta: {} }

const shield = { name: 'Shield', source: 'XPHB', level: 1, duration: [{ type: 'instant' }], meta: {} }
const wrathfulSmite = { name: 'Wrathful Smite', source: 'XPHB', level: 1, duration: [{ type: 'instant' }], meta: {} }
const blur = { name: 'Blur', source: 'XPHB', level: 2, duration: [{ type: 'timed', duration: { type: 'minute', amount: 1 }, concentration: true }], meta: {} }
const shiningSmite = { name: 'Shining Smite', source: 'XPHB', level: 2, duration: [{ type: 'instant' }], meta: {} }
const summonElemental = { name: 'Summon Elemental', source: 'XPHB', level: 4, duration: [{ type: 'instant' }], meta: {} }
const blink = { name: 'Blink', source: 'XPHB', level: 3, duration: [{ type: 'instant' }], meta: {} }
const elementalWeapon = { name: 'Elemental Weapon', source: 'XPHB', level: 3, duration: [{ type: 'instant' }], meta: {} }
const createOrDestroyWater = { name: 'Create or Destroy Water', source: 'XPHB', level: 1, duration: [{ type: 'instant' }], meta: {} }
const thunderwave = { name: 'Thunderwave', source: 'XPHB', level: 1, duration: [{ type: 'instant' }], meta: {} }
const gustOfWind = { name: 'Gust of Wind', source: 'XPHB', level: 2, duration: [{ type: 'timed', duration: { type: 'minute', amount: 1 }, concentration: true }], meta: {} }
const silence = { name: 'Silence', source: 'XPHB', level: 2, duration: [{ type: 'timed', duration: { type: 'minute', amount: 10 } }, { type: 'instant' }], meta: {} }
const sacredFlame = { name: 'Sacred Flame', source: 'XPHB', level: 0, duration: [{ type: 'instant' }], meta: {} }
const cureWounds = { name: 'Cure Wounds', source: 'XPHB', level: 1, duration: [{ type: 'instant' }], meta: {} }
const charmPerson = { name: 'Charm Person', source: 'XPHB', level: 1, duration: [{ type: 'timed', duration: { type: 'hour', amount: 1 } }], meta: {} }
const mirrorImage = { name: 'Mirror Image', source: 'XPHB', level: 2, duration: [{ type: 'timed', duration: { type: 'minute', amount: 1 } }], meta: {} }
const command = { name: 'Command', source: 'XPHB', level: 1, duration: [{ type: 'instant' }], meta: {} }
const inflictWounds = { name: 'Inflict Wounds', source: 'XPHB', level: 1, duration: [{ type: 'instant' }], meta: {} }
const bless = { name: 'Bless', source: 'XPHB', level: 1, duration: [{ type: 'timed', duration: { type: 'minute', amount: 1 }, concentration: true }], meta: {} }
const bane = { name: 'Bane', source: 'XPHB', level: 1, duration: [{ type: 'timed', duration: { type: 'minute', amount: 1 }, concentration: true }], meta: {} }
const protectionFromEvilAndGood = {
	name: 'Protection from Evil and Good',
	source: 'XPHB',
	level: 1,
	duration: [{ type: 'timed', duration: { type: 'minute', amount: 10 }, concentration: true }],
	meta: {},
}

const spells = [
	identify,
	searingSmite,
	heatMetal,
	magicWeapon,
	burningHands,
	augury,
	clairvoyance,
	shield,
	wrathfulSmite,
	blur,
	shiningSmite,
	summonElemental,
	blink,
	elementalWeapon,
	createOrDestroyWater,
	thunderwave,
	gustOfWind,
	silence,
	sacredFlame,
	cureWounds,
	charmPerson,
	mirrorImage,
	command,
	inflictWounds,
	bless,
	bane,
	protectionFromEvilAndGood,
	...['Detect Evil and Good', 'Sanctuary', 'Fog Cloud'].map((name) => ({ name, source: 'XPHB', level: 1, duration: [{ type: 'instant' }], meta: {} })),
	...['Phantasmal Force', 'Scorching Ray', 'Spike Growth'].map((name) => ({ name, source: 'XPHB', level: 2, duration: [{ type: 'instant' }], meta: {} })),
	...['Create Food and Water', 'Fireball', 'Wind Wall'].map((name) => ({ name, source: 'XPHB', level: 3, duration: [{ type: 'instant' }], meta: {} })),
	{ name: 'Wish', source: 'XPHB', level: 9, duration: [{ type: 'instant' }], meta: {} },
]

describe('extractSubclassAlwaysPreparedSpells', () => {
	it('returns the always-prepared spells granted at or below the given level, marked as subclass-sourced', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Forge Domain', 'XPHB', 'Cleric', 'XPHB', 3)
		expect(result.map((s) => s.name).sort()).toEqual(['Identify', 'Searing Smite'])
		expect(result.every((s) => s.origin === 'subclass')).toBe(true)
	})

	it('level gating: a spell granted at a higher subclass level is not returned below that level', () => {
		const belowGrant = extractSubclassAlwaysPreparedSpells(classes, spells, 'Forge Domain', 'XPHB', 'Cleric', 'XPHB', 4)
		expect(belowGrant.map((s) => s.name)).not.toContain('Heat Metal')

		const atGrant = extractSubclassAlwaysPreparedSpells(classes, spells, 'Forge Domain', 'XPHB', 'Cleric', 'XPHB', 5)
		expect(atGrant.map((s) => s.name).sort()).toEqual(['Heat Metal', 'Identify', 'Magic Weapon', 'Searing Smite'])
	})

	it('carries the granting class level and resolves a "name|source" reference', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Forge Domain', 'XPHB', 'Cleric', 'XPHB', 3)
		const searing = result.find((s) => s.name === 'Searing Smite')
		expect(searing?.grantedAtLevel).toBe(3)
		expect(searing?.source).toBe('XPHB')
	})

	it('carries concentration and ritual flags through', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Forge Domain', 'XPHB', 'Cleric', 'XPHB', 5)
		expect(result.find((s) => s.name === 'Heat Metal')?.concentration).toBe(true)
		expect(result.find((s) => s.name === 'Identify')?.concentration).toBe(false)
	})

	it('a subclass granting fixed spells under `known` (not `prepared`) is returned, marked subclass-sourced, level-gated (d6a)', () => {
		const belowGrant = extractSubclassAlwaysPreparedSpells(classes, spells, 'Fiend', 'XPHB', 'Warlock', 'XPHB', 0)
		expect(belowGrant).toEqual([])

		const atGrant = extractSubclassAlwaysPreparedSpells(classes, spells, 'Fiend', 'XPHB', 'Warlock', 'XPHB', 5)
		expect(atGrant.map((s) => s.name)).toEqual(['Burning Hands'])
		expect(atGrant[0].origin).toBe('subclass')
		expect(atGrant[0].grantedAtLevel).toBe(1)
	})

	it('a subclass granting fixed spells under `innate` is returned the same way, level-gated (d6a)', () => {
		const belowGrant = extractSubclassAlwaysPreparedSpells(classes, spells, 'Path of the Ancestral Guardian', 'XPHB', 'Barbarian', 'XPHB', 9)
		expect(belowGrant).toEqual([])

		const atGrant = extractSubclassAlwaysPreparedSpells(classes, spells, 'Path of the Ancestral Guardian', 'XPHB', 'Barbarian', 'XPHB', 10)
		expect(atGrant.map((s) => s.name).sort()).toEqual(['Augury', 'Clairvoyance'])
	})

	it('a subclass mixing `prepared` with another fixed key returns all its fixed spells once, none dropped, none doubled (d6a)', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Grave Domain', 'XPHB', 'Cleric', 'XPHB', 1)
		expect(result.map((s) => s.name).sort()).toEqual(['Burning Hands', 'Identify'])
	})

	it('unwraps a `resource`/`daily`/`ritual`-nested grant one level deep and returns it as a plain grant (d6a), carrying the `daily` wrapper’s usage', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Psi Warrior', 'XPHB', 'Fighter', 'XPHB', 18)
		expect(result.map((s) => s.name)).toEqual(['Heat Metal'])
		expect(result[0].usage).toEqual({ kind: 'onceFreePerLongRest' })
	})

	it('a "_"-keyed grant (Warlock Archfey Patron) is skipped cleanly when no subclassGrantLevel is supplied, not granted at every level (this task)', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Archfey Patron', 'XPHB', 'Warlock', 'XPHB', 20)
		expect(result).toEqual([])
	})

	it('a "_"-keyed grant (Archfey Patron) resolves at the subclass\'s own grant level once subclassGrantLevel is supplied, and unwraps the daily/cha resource wrapper via the same extractRefs path (this task)', () => {
		const belowGrant = extractSubclassAlwaysPreparedSpells(classes, spells, 'Archfey Patron', 'XPHB', 'Warlock', 'XPHB', 2, undefined, 3)
		expect(belowGrant).toEqual([])

		const atGrant = extractSubclassAlwaysPreparedSpells(classes, spells, 'Archfey Patron', 'XPHB', 'Warlock', 'XPHB', 3, undefined, 3)
		expect(atGrant.map((s) => s.name)).toEqual(['Identify'])
		expect(atGrant[0].grantedAtLevel).toBe(3)
		// the daily sub-key here is an ABILITY code ("cha"), not a count — X free casts per Long Rest, X being the Charisma modifier.
		expect(atGrant[0].usage).toEqual({ kind: 'freePerLongRestByAbility', ability: 'cha' })

		const aboveGrant = extractSubclassAlwaysPreparedSpells(classes, spells, 'Archfey Patron', 'XPHB', 'Warlock', 'XPHB', 20, undefined, 3)
		expect(aboveGrant.map((s) => s.name)).toEqual(['Identify'])
	})

	it('a `ritual`-wrapped grant (Path of the Wild Heart) carries a `ritual` usage (this task)', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Path of the Wild Heart', 'XPHB', 'Barbarian', 'XPHB', 3)
		expect(result.map((s) => s.name)).toEqual(['Identify'])
		expect(result[0].usage).toEqual({ kind: 'ritual' })
	})

	it('a `resource`-wrapped grant (Way of the Sun Soul) carries a `resource` usage naming the entry\'s own resourceName (this task)', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Way of the Sun Soul', 'XGE', 'Monk', 'XPHB', 6)
		expect(result.map((s) => s.name)).toEqual(['Identify'])
		expect(result[0].usage).toEqual({ kind: 'resource', cost: 2, resourceName: 'Ki' })
	})

	it('an ordinary bare grant (Forge Domain) carries no usage at all — silence is correct for the normal case (this task)', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Forge Domain', 'XPHB', 'Cleric', 'XPHB', 3)
		expect(result.every((s) => !s.usage)).toBe(true)
	})

	it('a key that is neither numeric nor "_" is skipped cleanly even when subclassGrantLevel is supplied (D43 — not "unparseable means always")', () => {
		const weird = {
			entryType: 'subclass',
			name: 'Weird Key Subclass',
			source: 'XPHB',
			className: 'Warlock',
			classSource: 'XPHB',
			additionalSpells: [{ innate: { weirdKey: ['identify'] } }],
		}
		const result = extractSubclassAlwaysPreparedSpells([...classes, weird], spells, 'Weird Key Subclass', 'XPHB', 'Warlock', 'XPHB', 20, undefined, 3)
		expect(result).toEqual([])
	})

	it('an `expanded`-only subclass (pool-widening, e.g. Eldritch Knight) returns nothing — deferred, not invented (d6a)', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Eldritch Knight', 'XPHB', 'Fighter', 'XPHB', 20)
		expect(result).toEqual([])
	})

	it('a subclass mixing `expanded` (pool-widening) with a genuine fixed `known` grant returns only the fixed part (d6a)', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Arcane Trickster', 'XPHB', 'Rogue', 'XPHB', 20)
		expect(result.map((s) => s.name)).toEqual(['Burning Hands'])
	})

	it('a subclass with no additionalSpells at all returns nothing, cleanly', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Champion', 'XPHB', 'Fighter', 'XPHB', 5)
		expect(result).toEqual([])
	})

	it('a nested choice inside `prepared` (Bard College of Lore) is skipped cleanly, not invented', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'College of Lore', 'XPHB', 'Bard', 'XPHB', 10)
		expect(result).toEqual([])
	})

	it('an unresolvable subclass identity returns nothing, cleanly', () => {
		const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Nonexistent', 'XPHB', 'Cleric', 'XPHB', 5)
		expect(result).toEqual([])
	})

	describe('pact-slot-rank-keyed `expanded` grant (Hexblade/Fathomless follow-up)', () => {
		it('Hexblade at pact slot rank 2 (character level 3): rank-1 and rank-2 spells present, rank-3 not yet', () => {
			const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'The Hexblade', 'XGE', 'Warlock', 'XPHB', 3, warlockPactSlotsByLevel)
			expect(result.map((s) => s.name).sort()).toEqual(['Blur', 'Shield', 'Shining Smite', 'Wrathful Smite'])
			expect(result.every((s) => s.origin === 'subclass')).toBe(true)
		})

		it('D406: "branding smite" (no such spell in any allowed source) resolves to Shining Smite|XPHB', () => {
			const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'The Hexblade', 'XGE', 'Warlock', 'XPHB', 3, warlockPactSlotsByLevel)
			expect(result.find((s) => s.name === 'Shining Smite')?.source).toBe('XPHB')
		})

		it('D406: "summon elemental|tce" resolves to Summon Elemental|XPHB; an unknown ref is still skipped', () => {
			const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'The Fathomless', 'TCE', 'Warlock', 'XPHB', 9, warlockPactSlotsByLevel)
			expect(result.find((s) => s.name === 'Summon Elemental')?.source).toBe('XPHB')
			expect(result.map((s) => s.name).sort()).toEqual(['Create or Destroy Water', 'Gust of Wind', 'Silence', 'Summon Elemental', 'Thunderwave'])
		})

		it('Fathomless at pact slot rank 2 (character level 3): its own rank-1 and rank-2 spells present, rank-3 not yet', () => {
			const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'The Fathomless', 'TCE', 'Warlock', 'XPHB', 3, warlockPactSlotsByLevel)
			expect(result.map((s) => s.name).sort()).toEqual(['Create or Destroy Water', 'Gust of Wind', 'Silence', 'Thunderwave'])
		})

		it('level gating: a rank-3 spell is absent below character level 5 (where pact slot level first reaches 3) and present at/above it', () => {
			const belowRank3 = extractSubclassAlwaysPreparedSpells(classes, spells, 'The Hexblade', 'XGE', 'Warlock', 'XPHB', 4, warlockPactSlotsByLevel)
			expect(belowRank3.map((s) => s.name)).not.toContain('Blink')
			expect(belowRank3.map((s) => s.name)).not.toContain('Elemental Weapon')

			const atRank3 = extractSubclassAlwaysPreparedSpells(classes, spells, 'The Hexblade', 'XGE', 'Warlock', 'XPHB', 5, warlockPactSlotsByLevel)
			expect(atRank3.map((s) => s.name)).toEqual(expect.arrayContaining(['Blink', 'Elemental Weapon']))
			const blinkEntry = atRank3.find((s) => s.name === 'Blink')
			expect(blinkEntry?.grantedAtLevel).toBe(5)
		})

		it('without a pactSlotsByLevel table, a rank-keyed grant is skipped cleanly rather than guessed', () => {
			const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'The Hexblade', 'XGE', 'Warlock', 'XPHB', 9)
			expect(result).toEqual([])
		})

		it("Celestial's own `known`/`prepared` grant still resolves unchanged (no regression) — it carries no `expanded` at all", () => {
			const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Celestial Patron', 'XPHB', 'Warlock', 'XPHB', 3, warlockPactSlotsByLevel)
			expect(result.map((s) => s.name).sort()).toEqual(['Cure Wounds', 'Sacred Flame'])
		})

		it('The Genie without a chosen kind grants none of its 4 per-kind `expanded` entries (D407)', () => {
			const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'The Genie', 'TCE', 'Warlock', 'XPHB', 20, warlockPactSlotsByLevel)
			expect(result).toEqual([])
		})

		it('The Genie with Efreeti at Warlock 5: Efreeti and shared ranks 1-3 only, nothing from Dao/Djinni/Marid (D407)', () => {
			const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'The Genie', 'TCE', 'Warlock', 'XPHB', 5, warlockPactSlotsByLevel, 3, 'Efreeti')
			expect(result.map((s) => s.name).sort()).toEqual(['Burning Hands', 'Create Food and Water', 'Detect Evil and Good', 'Fireball', 'Phantasmal Force', 'Scorching Ray'])
			const djinni = extractSubclassAlwaysPreparedSpells(classes, spells, 'The Genie', 'TCE', 'Warlock', 'XPHB', 5, warlockPactSlotsByLevel, 3, 'Djinni').map((s) => s.name)
			expect(djinni).toEqual(expect.arrayContaining(['Thunderwave', 'Gust of Wind', 'Wind Wall']))
			for (const other of ['Sanctuary', 'Spike Growth', 'Thunderwave', 'Gust of Wind', 'Wind Wall', 'Fog Cloud', 'Blur']) expect(result.map((s) => s.name)).not.toContain(other)
		})

		it('The Genie never grants Wish (its "9" key), at any level (D407)', () => {
			for (const kind of ['Dao', 'Djinni', 'Efreeti', 'Marid']) {
				for (let level = 1; level <= 20; level++) {
					const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'The Genie', 'TCE', 'Warlock', 'XPHB', level, warlockPactSlotsByLevel, 3, kind)
					expect(result.map((s) => s.name)).not.toContain('Wish')
				}
			}
		})

		it('a non-patron subclass (Forge Domain) is unaffected by the pactSlotsByLevel parameter being supplied', () => {
			const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'Forge Domain', 'XPHB', 'Cleric', 'XPHB', 5, warlockPactSlotsByLevel)
			expect(result.map((s) => s.name).sort()).toEqual(['Heat Metal', 'Identify', 'Magic Weapon', 'Searing Smite'])
		})
	})

	describe('de-duplication of a spell reachable via two grant paths (this task)', () => {
		it('College of Glamour: Command (listed under BOTH `prepared` and `innate` at level 6) is returned exactly once', () => {
			const result = extractSubclassAlwaysPreparedSpells(classes, spells, 'College of Glamour', 'XPHB', 'Bard', 'XPHB', 20)
			const commandEntries = result.filter((s) => s.name === 'Command')
			expect(commandEntries).toHaveLength(1)
			expect(commandEntries[0].grantedAtLevel).toBe(6)
			// no spell lost to over-eager de-dup — the two non-overlapping spells from `prepared` are still present.
			expect(result.map((s) => s.name).sort()).toEqual(['Charm Person', 'Command', 'Mirror Image'])
		})

		it('Divine Soul: only the chosen affinity grants its spell, none with no affinity (D460)', () => {
			const names = (affinity: string | null) => extractSubclassAlwaysPreparedSpells(classes, spells, 'Divine Soul', 'XGE', 'Sorcerer', 'XPHB', 20, undefined, 3, affinity).map((s) => s.name)
			expect(names('Law')).toEqual(['Bless'])
			expect(names(null)).toEqual([])
		})
	})
})

describe('levelForPactSlotRank', () => {
	it('finds the character level where the pact slot level first reaches each rank (1st/3rd/5th/7th/9th for a single-class Warlock)', () => {
		expect(levelForPactSlotRank(1, warlockPactSlotsByLevel)).toBe(1)
		expect(levelForPactSlotRank(2, warlockPactSlotsByLevel)).toBe(3)
		expect(levelForPactSlotRank(3, warlockPactSlotsByLevel)).toBe(5)
		expect(levelForPactSlotRank(4, warlockPactSlotsByLevel)).toBe(7)
		expect(levelForPactSlotRank(5, warlockPactSlotsByLevel)).toBe(9)
	})

	it('returns null when the table never reaches the requested rank', () => {
		expect(levelForPactSlotRank(5, warlockPactSlotsByLevel.slice(0, 5))).toBeNull()
	})
})

describe('dedupeAlwaysPreparedSpells (this task)', () => {
	function entry(overrides: Partial<AlwaysPreparedSpell> & { name: string; grantedAtLevel: number }): AlwaysPreparedSpell {
		return { source: 'XPHB', level: 1, ritual: false, concentration: false, origin: 'subclass', ...overrides }
	}

	it('collapses two entries with the same name+source into one, keeping the LOWER grantedAtLevel', () => {
		const result = dedupeAlwaysPreparedSpells([entry({ name: 'Command', grantedAtLevel: 6 }), entry({ name: 'Command', grantedAtLevel: 3 })])
		expect(result).toHaveLength(1)
		expect(result[0].grantedAtLevel).toBe(3)
	})

	it('source comparison is case-insensitive, matching findSpell\'s own uppercase convention', () => {
		const result = dedupeAlwaysPreparedSpells([entry({ name: 'Bless', source: 'xphb', grantedAtLevel: 1 }), entry({ name: 'Bless', source: 'XPHB', grantedAtLevel: 1 })])
		expect(result).toHaveLength(1)
	})

	it('leaves non-overlapping spells untouched, none lost', () => {
		const result = dedupeAlwaysPreparedSpells([entry({ name: 'Cure Wounds', grantedAtLevel: 1 }), entry({ name: 'Bless', grantedAtLevel: 1 }), entry({ name: 'Bane', grantedAtLevel: 1 })])
		expect(result.map((s) => s.name).sort()).toEqual(['Bane', 'Bless', 'Cure Wounds'])
	})

	it('D190: keeps a slot grant and a free-use grant of the same spell (Archfey Misty Step: prepared["3"] and innate["_"] CHA/LR)', () => {
		const result = dedupeAlwaysPreparedSpells([
			entry({ name: 'Misty Step', level: 2, grantedAtLevel: 3, usage: null }),
			entry({ name: 'Misty Step', level: 2, grantedAtLevel: 3, usage: { kind: 'freePerLongRestByAbility', ability: 'cha' } }),
			entry({ name: 'Misty Step', level: 2, grantedAtLevel: 5 }),
		])
		expect(result.map((s) => s.usage ?? null)).toEqual([null, { kind: 'freePerLongRestByAbility', ability: 'cha' }])
	})
})

/*
 * Regression guard for the race slice's parseSpellRef fix. The first three
 * cases are the shapes that already worked across 70 subclass/feat/invocation
 * refs and must keep working; the last two are the source-less `#c` shape that
 * did not (11 species refs).
 */
describe('parseSpellRef', () => {
	it('parses a bare name, a name|source, and a #-tagged source', () => {
		expect(parseSpellRef('healing word')).toEqual({ name: 'healing word', source: null })
		expect(parseSpellRef('healing word|XPHB')).toEqual({ name: 'healing word', source: 'XPHB' })
		expect(parseSpellRef('mind sliver|xphb#c')).toEqual({ name: 'mind sliver', source: 'XPHB' })
	})

	it('strips a trailing #-tag from a SOURCE-LESS ref too, so the name still matches', () => {
		expect(parseSpellRef('light#c')).toEqual({ name: 'light', source: null })
		expect(parseSpellRef('mage hand#c')).toEqual({ name: 'mage hand', source: null })
	})
})

describe('parseDailySubkey', () => {
	it('keeps the shapes the subclass/feat data already used', () => {
		expect(parseDailySubkey('1')).toEqual({ kind: 'onceFreePerLongRest' })
		expect(parseDailySubkey('1e')).toEqual({ kind: 'onceFreePerLongRest' })
		expect(parseDailySubkey('cha')).toEqual({ kind: 'freePerLongRestByAbility', ability: 'cha' })
		expect(parseDailySubkey('7')).toBeNull()
	})

	it('reads "pb" as proficiency-bonus-many casts, and carries no count when no bonus was supplied', () => {
		expect(parseDailySubkey('pb', 3)).toEqual({ kind: 'freePerLongRestByProficiencyBonus', casts: 3 })
		expect(parseDailySubkey('pb')).toBeNull()
	})
})

describe('extractClassAlwaysPreparedSpells (D192)', () => {
	const paladin = {
		entryType: 'class',
		name: 'Paladin',
		source: 'XPHB',
		additionalSpells: [{ prepared: { '2': ['divine smite|xphb'], '5': ['find steed|xphb'] }, expanded: { '10': ['bless|xphb'] } }],
	}
	const spells = [
		{ name: 'Divine Smite', source: 'XPHB', level: 1 },
		{ name: 'Find Steed', source: 'XPHB', level: 2 },
		{ name: 'Bless', source: 'XPHB', level: 1 },
	]
	const names = (level: number) => extractClassAlwaysPreparedSpells([paladin], spells, 'Paladin', 'XPHB', level).map((s) => s.name)

	it('reads prepared grants tagged origin class, gated by the level in that class', () => {
		expect(names(1)).toEqual([])
		expect(names(2)).toEqual(['Divine Smite'])
		expect(names(5)).toEqual(['Divine Smite', 'Find Steed'])
		expect(extractClassAlwaysPreparedSpells([paladin], spells, 'Paladin', 'XPHB', 2)[0]).toMatchObject({ origin: 'class', usage: { kind: 'onceFreePerLongRest' }, grantedAtLevel: 2 })
	})

	it('never reads expanded, and returns nothing for a class with no additionalSpells', () => {
		expect(names(20)).not.toContain('Bless')
		expect(extractClassAlwaysPreparedSpells([{ entryType: 'class', name: 'Fighter', source: 'XPHB' }], spells, 'Fighter', 'XPHB', 20)).toEqual([])
	})

	it('multiclass: Fighter 5 / Paladin 1 has no Divine Smite, Fighter 1 / Paladin 2 has it (caller passes the Paladin level)', () => {
		expect(names(1)).toEqual([])
		expect(names(2)).toEqual(['Divine Smite'])
	})
})

describe('D499 free casts back on a Short Rest — against the generated data', () => {
	const realClasses = JSON.parse(readFileSync('data/classes.json', 'utf8'))
	const realSpells = JSON.parse(readFileSync('data/spells.json', 'utf8'))

	it.each([
		['Phantom', 'RHW', 'Rogue', 9, ['Speak with Dead']],
		['Path of the Ancestral Guardian', 'XGE', 'Barbarian', 10, ['Augury', 'Clairvoyance']],
	])('%s', (subclass, source, className, level, names) => {
		const granted = extractSubclassAlwaysPreparedSpells(realClasses, realSpells, subclass, source, className, 'XPHB', level)
		expect(granted.map((spell) => spell.name).sort()).toEqual(names)
		for (const spell of granted) expect(spell.usage).toEqual({ kind: 'onceFreePerShortOrLongRest' })
	})
})
