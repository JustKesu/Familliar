import { describe, expect, it } from 'vitest'
import { buildFeatConditionGrants, buildFeatGrants, buildFeatureConditionGrants, buildFeatureGrants, buildItemGrants, buildSpeciesGrants } from './damageResponseData'
import { conditionsGranted } from './itemProficiencyData'
import { featureNamesFor } from './weaponAttackData'
import type { ItemRef } from '../inventory/inventoryData'
import { CUSTOM_ITEM_SOURCE, type Character, type CharacterInventoryItem } from '../storage/character'

function character(overrides: Partial<Character> = {}): Character {
	return { id: 'c1', name: 'Test', classes: [{ className: 'Barbarian', classSource: 'XPHB', subclass: null, level: 1 }], ...overrides }
}

const ring: ItemRef = { name: 'Ring of Fire Resistance', source: 'XDMG', requiresAttunement: true, resist: ['fire'] }
const tattoo: ItemRef = { name: 'Acid Absorbing Tattoo', source: 'XDMG', resist: ['acid'] }
const potion: ItemRef = { name: 'Potion of Fire Resistance', source: 'XPHB', typeCode: 'P', resist: ['fire'] }
const periapt: ItemRef = { name: 'Periapt of Proof against Poison', source: 'XDMG', requiresAttunement: true, immune: ['poison'] }
const longsword: ItemRef = { name: 'Longsword', source: 'XPHB', weapon: true, typeCode: 'M' }

function row(name: string, source: string, extra: Partial<CharacterInventoryItem> = {}): CharacterInventoryItem {
	return { name, source, quantity: 1, ...extra }
}

describe('buildItemGrants', () => {
	it('withholds a resistance from an item that requires attunement and is not attuned', () => {
		const grants = buildItemGrants([row('Ring of Fire Resistance', 'XDMG')], [ring])

		expect(grants).toHaveLength(1)
		expect(grants[0].damageTypes).toEqual([])
		expect(grants[0].withheldReason).toBe('requires attunement and you are not attuned to it')
	})

	it('grants it once the item is attuned', () => {
		const grants = buildItemGrants([row('Ring of Fire Resistance', 'XDMG', { attuned: true })], [ring])

		expect(grants).toEqual([{ kind: 'resistance', sourceName: 'Ring of Fire Resistance', damageTypes: ['fire'] }])
	})

	it('grants an item that needs no attunement while it is merely carried', () => {
		const grants = buildItemGrants([row('Acid Absorbing Tattoo', 'XDMG')], [tattoo])

		expect(grants).toEqual([{ kind: 'resistance', sourceName: 'Acid Absorbing Tattoo', damageTypes: ['acid'] }])
	})

	it('withholds a carried consumable’s resistance, with a reason pointing at step 9 (slice f-fix)', () => {
		const grants = buildItemGrants([row('Potion of Fire Resistance', 'XPHB')], [potion])

		expect(grants).toHaveLength(1)
		expect(grants[0].damageTypes).toEqual([])
		expect(grants[0].withheldReason).toBe('applies only while the item is used, and using items arrives in step 9')
	})

	// A consumable that requires attunement would prove the two gates are
	// independent, but scripts/investigate-consumable-resist.js found none in the
	// data (0 of 81 P/SC/FD items carry reqAttune), so there is no fixture for it.

	it('gates a consumable out even where its type code is the only signal, never the name (D21)', () => {
		const oddlyNamed: ItemRef = { name: 'Draught of the Salamander', source: 'HB', typeCode: 'P', resist: ['fire'] }
		const grants = buildItemGrants([row('Draught of the Salamander', 'HB')], [oddlyNamed])

		expect(grants[0].withheldReason).toContain('using items arrives in step 9')
	})

	it('reads the immune field as an immunity', () => {
		const grants = buildItemGrants([row('Periapt of Proof against Poison', 'XDMG', { attuned: true })], [periapt])

		expect(grants).toEqual([{ kind: 'immunity', sourceName: 'Periapt of Proof against Poison', damageTypes: ['poison'] }])
	})

	it('ignores an item that grants nothing', () => {
		expect(buildItemGrants([row('Longsword', 'XPHB')], [longsword])).toEqual([])
	})

	/* Slice e2b: a custom item declares resist/immune in the same shape, so the attunement gate applies to it unchanged. */
	describe('a custom item', () => {
		const bandOfAsh: CharacterInventoryItem = {
			name: 'Band of Ash',
			source: CUSTOM_ITEM_SOURCE,
			quantity: 1,
			custom: { name: 'Band of Ash', kind: 'worn', requiresAttunement: true, resist: ['fire'], immune: ['poison'] },
		}

		it('withholds its resistance while it is not attuned', () => {
			const grants = buildItemGrants([bandOfAsh], [])
			expect(grants).toHaveLength(1)
			expect(grants[0].damageTypes).toEqual([])
			expect(grants[0].withheldReason).toBe('requires attunement and you are not attuned to it')
		})

		it('grants it once attuned, resistance and immunity alike', () => {
			expect(buildItemGrants([{ ...bandOfAsh, attuned: true }], [])).toEqual([
				{ kind: 'resistance', sourceName: 'Band of Ash', damageTypes: ['fire'] },
				{ kind: 'immunity', sourceName: 'Band of Ash', damageTypes: ['poison'] },
			])
		})

		it('grants it while merely carried when it requires no attunement', () => {
			const ungated: CharacterInventoryItem = { ...bandOfAsh, custom: { name: 'Band of Ash', kind: 'worn', resist: ['fire'] } }
			expect(buildItemGrants([ungated], [])).toEqual([{ kind: 'resistance', sourceName: 'Band of Ash', damageTypes: ['fire'] }])
		})
	})

	it('names an unresolvable row with the problem stated (D43)', () => {
		const grants = buildItemGrants([row('Homebrew Cloak', 'HB')], [ring])

		expect(grants).toHaveLength(1)
		expect(grants[0].sourceName).toBe('Homebrew Cloak')
		expect(grants[0].unresolvedReason).toContain('not found in the item data')
	})

	it('shows a player-set magic bonus in the source name, so one item is not called two things (slice e)', () => {
		const grants = buildItemGrants([row('Acid Absorbing Tattoo', 'XDMG', { magicBonus: 1 })], [tattoo])

		expect(grants[0].sourceName).toBe('Acid Absorbing Tattoo +1')
	})
})

describe('buildSpeciesGrants', () => {
	const species = [
		{ name: 'Dwarf', source: 'XPHB', resist: ['poison'] },
		{ name: 'Dragonborn', source: 'XPHB', resist: [{ choose: { from: ['acid', 'fire'] } }] },
		{ name: 'Dragonborn (Red)', source: 'XPHB', resist: ['fire'] },
		{ name: 'Human', source: 'XPHB' },
	]

	it('reads a plain species resistance', () => {
		const grants = buildSpeciesGrants(character({ species: { name: 'Dwarf', source: 'XPHB' } }), species)

		expect(grants).toEqual([{ kind: 'resistance', sourceName: 'Dwarf', damageTypes: ['poison'] }])
	})

	it('turns the bare Dragonborn entry into an unmade choice rather than granting all of it', () => {
		const grants = buildSpeciesGrants(character({ species: { name: 'Dragonborn', source: 'XPHB' } }), species)

		expect(grants).toHaveLength(1)
		expect(grants[0].damageTypes).toEqual([])
		expect(grants[0].choiceFrom).toEqual(['acid', 'fire'])
	})

	it('resolves a concrete ancestry to its own damage type', () => {
		const grants = buildSpeciesGrants(character({ species: { name: 'Dragonborn (Red)', source: 'XPHB' } }), species)

		expect(grants).toEqual([{ kind: 'resistance', sourceName: 'Dragonborn (Red)', damageTypes: ['fire'] }])
	})

	it('grants nothing for a species that carries no field, and nothing at all without a species', () => {
		expect(buildSpeciesGrants(character({ species: { name: 'Human', source: 'XPHB' } }), species)).toEqual([])
		expect(buildSpeciesGrants(character(), species)).toEqual([])
	})

	it('names a species missing from the data (D43)', () => {
		const grants = buildSpeciesGrants(character({ species: { name: 'Gnome', source: 'XPHB' } }), species)

		expect(grants[0].unresolvedReason).toContain('no species data')
	})
})

describe('buildFeatGrants', () => {
	const feats = [{ name: 'Boon of Energy Resistance', source: 'XPHB', resist: [{ choose: { from: ['acid', 'cold'] } }] }]

	it('reads a chosen feat as an unmade choice when the data offers one', () => {
		const chooser = character({ featAsiChoices: [{ level: 19, kind: 'feat', name: 'Boon of Energy Resistance', source: 'XPHB' }] })
		expect(buildFeatGrants(chooser, feats, null)).toMatchObject([{ damageTypes: [], withheldReason: expect.stringContaining('two damage types') }])
		expect(buildFeatGrants({ ...chooser, play: { energyResistances: ['cold'] } }, feats, null)).toMatchObject([{ damageTypes: ['cold'] }, { withheldReason: expect.stringContaining('two damage types') }])
		expect(buildFeatGrants({ ...chooser, play: { energyResistances: ['cold', 'acid'] } }, feats, null)).toEqual([{ kind: 'resistance', sourceName: 'Boon of Energy Resistance', damageTypes: ['cold', 'acid'] }])
	})

	it('D198: Boon of the Night Spirit is a conditional all-except-Psychic/Radiant resistance from the hand table', () => {
		const boon = character({ featAsiChoices: [{ level: 19, kind: 'feat', name: 'Boon of the Night Spirit', source: 'XPHB' }] })
		const grants = buildFeatGrants(boon, [{ name: 'Boon of the Night Spirit', source: 'XPHB' }], null)

		expect(grants).toHaveLength(1)
		expect(grants[0]).toMatchObject({ kind: 'resistance', sourceName: 'Boon of the Night Spirit', condition: 'while within Dim Light or Darkness' })
		expect(grants[0].damageTypes).toHaveLength(11)
		expect(grants[0].damageTypes).not.toContain('psychic')
		expect(grants[0].damageTypes).not.toContain('radiant')
		expect(buildFeatGrants(character(), [], null)).toEqual([])
	})

	it('D198: a feat that has both the structured field and a hand entry is not counted twice', () => {
		const both = character({ featAsiChoices: [{ level: 19, kind: 'feat', name: 'Boon of the Night Spirit', source: 'XPHB' }] })
		expect(buildFeatGrants(both, [{ name: 'Boon of the Night Spirit', source: 'XPHB', resist: ['fire'] }], null)).toEqual([
			{ kind: 'resistance', sourceName: 'Boon of the Night Spirit', damageTypes: ['fire'] },
		])
	})

	it('ignores an ASI pick and a character with no feats', () => {
		expect(buildFeatGrants(character({ featAsiChoices: [{ level: 4, kind: 'asi', increases: { strength: 2 } }] }), feats, null)).toEqual([])
		expect(buildFeatGrants(character(), feats, null)).toEqual([])
	})
})

describe('buildFeatureGrants', () => {
	it('turns Rage into a conditional grant naming its condition', () => {
		const grants = buildFeatureGrants(['Rage'])

		expect(grants).toHaveLength(1)
		expect(grants[0]).toMatchObject({ kind: 'resistance', damageTypes: ['bludgeoning', 'piercing', 'slashing'], condition: 'while your Rage is active' })
		expect(grants[0].sourceName).toBe('Rage (Barbarian)')
	})

	it('turns an unconditional feature into a grant with no condition', () => {
		const grants = buildFeatureGrants(['Oceanic Soul'])

		expect(grants[0].damageTypes).toEqual(['cold'])
		expect(grants[0].condition).toBeUndefined()
	})

	it.each([
		['Superior Defense', 'Monk', 12, 'while Superior Defense is active'],
		['Umbral Form', 'Sorcerer (Shadow Sorcery)', 11, 'while Umbral Form is active'],
		['Full of Stars', 'Druid (Circle of the Stars)', 3, 'while in your Starry Form'],
		['Aura of Warding', 'Paladin (Oath of the Ancients)', 3, 'while in your Aura of Protection'],
		['Rage of the Gods', 'Barbarian (Path of the Zealot)', 3, 'while in Rage of the Gods form'],
	])('D198: %s is a conditional resistance, and absent without the feature', (feature, origin, typeCount, condition) => {
		const [grant] = buildFeatureGrants([feature])
		expect(grant.sourceName).toBe(`${feature} (${origin})`)
		expect(grant.damageTypes).toHaveLength(typeCount)
		expect(grant.condition).toContain(condition)
		expect(buildFeatureGrants(['Second Wind'])).toEqual([])
	})

	it('D198: Umbral Form leaves out Force and Radiant, Superior Defense only Force', () => {
		expect(buildFeatureGrants(['Umbral Form'])[0].damageTypes).not.toContain('force')
		expect(buildFeatureGrants(['Umbral Form'])[0].damageTypes).not.toContain('radiant')
		expect(buildFeatureGrants(['Superior Defense'])[0].damageTypes).toContain('radiant')
	})

	it('D198: leaves Rage of the Wilds out (its Bear/Eagle/Wolf pick is not stored)', () => {
		expect(buildFeatureGrants(['Rage of the Wilds'])).toEqual([])
	})

	it('grants nothing for a feature the table does not record', () => {
		expect(buildFeatureGrants(['Second Wind'])).toEqual([])
		expect(buildFeatureConditionGrants(['Second Wind'])).toEqual([])
	})

	it.each([
		['Beguiling Defenses', ['Charmed']],
		['Chemical Mastery', ['Poisoned']],
		['Inspiring Commander', ['Charmed', 'Frightened']],
		['Ancient Might', ['Exhaustion']],
	])('%s always grants immunity to %j', (feature, conditions) => {
		expect(conditionsGranted(buildFeatureConditionGrants([feature]), 'immune').map((entry) => entry.condition)).toEqual(conditions)
	})

	it.each([
		['Aura of Courage', ['Frightened'], 'Aura of Protection'],
		['Aura of Devotion', ['Charmed'], 'Aura of Protection'],
		['Mindless Rage', ['Charmed', 'Frightened'], 'Rage is active'],
		['Form of Dread', ['Frightened'], 'Form of Dread'],
		["Djinni's Escape", ['Grappled', 'Prone', 'Restrained'], "Djinni's Escape"],
		['Frozen Haunt', ['Grappled', 'Prone', 'Restrained'], 'Frozen Haunt form'],
	])('%s names %j with its condition and never counts them', (feature, conditions, onlyWhile) => {
		const grants = buildFeatureConditionGrants([feature])
		expect(grants.map((grant) => grant.condition)).toEqual(conditions)
		for (const grant of grants) expect(grant.onlyWhile).toContain(onlyWhile)
		expect(conditionsGranted(grants, 'immune')).toEqual([])
	})

	it.each([
		['Invincible Conqueror', 13, '1 minute'],
		['Emissary of Redemption', 13, 'other creatures'],
		['Spell Resistance', 13, 'spells'],
		['Arcane Conduit', 13, 'spells'],
		['Superior Dread', 3, 'Form of Dread'],
		["Djinni's Escape", 3, "Djinni's Escape"],
	])('%s is a conditional resistance to %i types', (feature, count, condition) => {
		const [grant] = buildFeatureGrants([feature])
		expect(grant.damageTypes).toHaveLength(count)
		expect(grant.condition).toContain(condition)
	})

	it('Frigid Explorer always resists cold; Necrotic Husk always resists necrotic and is immune only in Form of Dread', () => {
		expect(buildFeatureGrants(['Frigid Explorer'])).toEqual([{ kind: 'resistance', sourceName: 'Frigid Explorer (Ranger (Winter Walker))', damageTypes: ['cold'] }])
		const [resistance, immunity] = buildFeatureGrants(['Necrotic Husk'])
		expect(resistance).toMatchObject({ kind: 'resistance', damageTypes: ['necrotic'] })
		expect(resistance.condition).toBeUndefined()
		expect(immunity).toMatchObject({ kind: 'immunity', damageTypes: ['necrotic'], condition: 'while using your Form of Dread' })
	})

	it('Frozen Haunt is a cold immunity only while in its form', () => {
		expect(buildFeatureGrants(['Frozen Haunt'])[0]).toMatchObject({ kind: 'immunity', damageTypes: ['cold'], condition: expect.stringContaining('Frozen Haunt form') })
	})

	it("a feat's conditionImmune field is read by name and source", () => {
		const feats = [{ name: 'Boon of Terror', source: 'FRHoF', conditionImmune: ['frightened'] }]
		expect(buildFeatConditionGrants([{ name: 'Boon of Terror', source: 'FRHoF' }], feats)).toEqual([{ sourceName: 'Boon of Terror', kind: 'immune', condition: 'Frightened' }])
		expect(buildFeatConditionGrants([{ name: 'Boon of Terror', source: 'XPHB' }], feats)).toEqual([])
	})

	it.each([
		['Arid Land', 'fire'],
		['Polar Land', 'cold'],
		['Temperate Land', 'lightning'],
		['Tropical Land', 'poison'],
	] as const)("Nature's Ward in the %s resists %s only", (land, type) => {
		expect(buildFeatureGrants(["Nature's Ward"], land)).toEqual([{ kind: 'resistance', sourceName: "Nature's Ward (Druid (Circle of the Land))", damageTypes: [type] }])
	})

	it("Nature's Ward with no land withholds the resistance and says why; Poisoned immunity needs no land", () => {
		const [grant] = buildFeatureGrants(["Nature's Ward"])
		expect(grant.damageTypes).toEqual([])
		expect(grant.withheldReason).toContain('choose your land')
		expect(buildFeatureConditionGrants(["Nature's Ward"])).toEqual([{ sourceName: "Nature's Ward (Druid (Circle of the Land))", kind: 'immune', condition: 'Poisoned' }])
	})

	it('a feature with a picked type resists that type only, with its condition (D473)', () => {
		const choices = { 'Elemental Affinity': 'Fire', 'Dread Allegiance': 'Bane', 'Aura of Elemental Shielding': 'Thunder' }
		expect(buildFeatureGrants(['Elemental Affinity', 'Dread Allegiance'], undefined, choices).map((grant) => grant.damageTypes)).toEqual([['fire'], ['psychic']])
		expect(buildFeatureGrants(['Aura of Elemental Shielding'], undefined, choices)).toMatchObject([{ damageTypes: ['thunder'], condition: 'while in your Aura of Protection' }])
	})

	it('without a picked type it withholds the resistance and says why', () => {
		expect(buildFeatureGrants(['Fiendish Resilience'])).toMatchObject([{ damageTypes: [], withheldReason: expect.stringContaining('choose its damage type') }])
	})

	/* D369: two TGS2 subclass features, reached through the same level/subclass join the sheet uses. */
	describe('TGS2 unconditional resistances (D369)', () => {
		const classes: unknown[] = [
			{ entryType: 'subclass', name: 'Path of the Infernal', shortName: 'Infernal', source: 'GriffonsSaddlebag2', className: 'Barbarian', classSource: 'XPHB' },
			{ entryType: 'subclass', name: 'Rocborne', shortName: 'Rocborne', source: 'GriffonsSaddlebag2', className: 'Ranger', classSource: 'XPHB' },
		]
		const classFeatures: unknown[] = []
		const subclassFeatures: unknown[] = [
			{ name: 'Infernal Warrior', className: 'Barbarian', classSource: 'XPHB', subclassShortName: 'Infernal', subclassSource: 'GriffonsSaddlebag2', level: 6 },
			{ name: 'Windswept', className: 'Ranger', classSource: 'XPHB', subclassShortName: 'Rocborne', subclassSource: 'GriffonsSaddlebag2', level: 7 },
		]
		const grantsAt = (className: string, subclass: string, level: number) =>
			buildFeatureGrants(featureNamesFor(character({ classes: [{ className, classSource: 'XPHB', subclass, level }] }), classFeatures, subclassFeatures, classes))

		it('Path of the Infernal 6 has fire resistance from Infernal Warrior, level 5 has none', () => {
			expect(grantsAt('Barbarian', 'Path of the Infernal', 6)).toEqual([
				{ kind: 'resistance', sourceName: 'Infernal Warrior (Barbarian (Path of the Infernal))', damageTypes: ['fire'] },
			])
			expect(grantsAt('Barbarian', 'Path of the Infernal', 5)).toEqual([])
		})

		it('Rocborne 7 has cold resistance from Windswept, level 6 has none', () => {
			expect(grantsAt('Ranger', 'Rocborne', 7)).toEqual([{ kind: 'resistance', sourceName: 'Windswept (Ranger (Rocborne))', damageTypes: ['cold'] }])
			expect(grantsAt('Ranger', 'Rocborne', 6)).toEqual([])
		})
	})
})
