import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { computeArmourClass, type EquippedArmour, type EquippedGear } from '../calculation/armourClass'
import type { FeatEffectEntry } from '../calculation/featEffects'
import { featureSpeedModes } from '../calculation/featureSpeed'
import { computeInitiative } from '../calculation/initiative'
import { computeSavingThrow } from '../calculation/savingThrows'
import { computeSkill } from '../calculation/skills'
import { computeSpeed, type SpeciesTraitsData } from '../calculation/speciesTraits'
import { computeWeaponAttacks, unarmedStrikeOptions } from '../calculation/weaponAttacks'
import { loadFeatGrantedSpells } from '../spells/featSpells'
import type { Character } from '../storage/character'
import { loadAcFormulaKeys } from './armourClassData'
import { loadCombinedSpells } from './combinedSpells'
import { loadFeatEffectEntries } from './sheetData'
import { loadWeaponAttackData } from './weaponAttackData'

// D477: always-on effects written only in rules text, checked against the real data files.
let feats: FeatEffectEntry[] = []
beforeAll(async () => {
	vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(join(process.cwd(), url.replace(/^\//, '')), 'utf8')))
	feats = await loadFeatEffectEntries()
})

const SCORES = { strength: 10, dexterity: 16, constitution: 10, intelligence: 10, wisdom: 14, charisma: 16 }

function build(className: string, level: number, subclass: string | null = null, over: Record<string, unknown> = {}): Character {
	return {
		id: 'x',
		name: 'X',
		classes: [{ className, classSource: 'XPHB', level, subclass }],
		abilityScores: { method: 'manual', scores: SCORES },
		featAsiChoices: [],
		inventory: [],
		...over,
	} as unknown as Character
}

const withFeats = (...names: [string, string][]) => ({
	featAsiChoices: names.map(([name, source], index) => ({ kind: 'feat', level: 4 + index * 4, className: 'Fighter', classSource: 'XPHB', name, source })),
})

const NO_GEAR: EquippedGear = { armour: null, shield: null, unresolved: [], carriedArmourNotWorn: [], incompleteArmour: [] }
const HALF_PLATE: EquippedArmour = {
	name: 'Half Plate Armor',
	category: 'medium',
	ac: 15,
	strengthRequirement: null,
	stealthDisadvantage: true,
	magicBonus: { applied: 0, contributions: [] } as unknown as EquippedArmour['magicBonus'],
}

const acOf = async (character: Character, gear = NO_GEAR) => {
	const result = computeArmourClass(character, gear, await loadAcFormulaKeys(character, false), feats)
	return result.status === 'known' ? result.value.value : result.reason
}
const totalOf = (result: ReturnType<typeof computeInitiative>) => (result.status === 'known' ? result.value : result.reason)
const notesOf = (result: { status: string; breakdown?: { source: string; note?: string }[] }) => (result.breakdown ?? []).filter((row) => row.note).map((row) => `${row.source}: ${row.note}`)

describe('Armour Class', () => {
	it("Genie's Splendor adds Charisma without armour", async () => {
		expect(await acOf(build('Paladin', 3, 'Oath of the Noble Genies'))).toBe(16)
		expect(await acOf(build('Paladin', 3, 'Oath of Devotion'))).toBe(13)
	})
	it('Warforged add 1 in armour and out of it', async () => {
		const warforged = build('Fighter', 1, null, { species: { name: 'Warforged', source: 'EFA' } })
		expect(await acOf(warforged)).toBe(14)
		expect(await acOf(warforged, { ...NO_GEAR, armour: HALF_PLATE })).toBe(18)
	})
	it('Dragon Hide gives 13 + Dexterity, Medium Armor Master raises the cap to 3', async () => {
		expect(await acOf(build('Fighter', 4, null, withFeats(['Dragon Hide', 'XGE'])))).toBe(16)
		const fighter = build('Fighter', 4, null, withFeats(['Medium Armor Master', 'XPHB']))
		expect(await acOf(fighter, { ...NO_GEAR, armour: HALF_PLATE })).toBe(18)
	})
})

describe('Initiative', () => {
	it('Harengon and Alert add the Proficiency Bonus once, Aura of the Sentinel on top', () => {
		const harengon = { species: { name: 'Harengon', source: 'MPMM' } }
		expect(totalOf(computeInitiative(build('Fighter', 1, null, harengon), feats))).toBe(5)
		expect(totalOf(computeInitiative(build('Fighter', 4, null, { ...harengon, ...withFeats(['Alert', 'XPHB']) }), feats))).toBe(5)
		expect(totalOf(computeInitiative(build('Paladin', 7, 'Oath of the Watchers', harengon), feats))).toBe(9)
	})
	it('names Advantage without changing the number', () => {
		const result = computeInitiative(build('Barbarian', 7), feats)
		expect(totalOf(result)).toBe(3)
		expect(notesOf(result)).toEqual(['Feral Instinct: Advantage on Initiative rolls'])
	})
})

describe('Skills, saves and tools', () => {
	it('TGS2 subclasses give their skills', () => {
		expect(computeSkill('medicine', build('Rogue', 3, 'Grim Surgeon'), feats)).toMatchObject({ value: { status: 'expertise', modifier: 6 } })
		expect(computeSkill('arcana', build('Paladin', 3, 'Oath of the Spelldrinker'), feats)).toMatchObject({ value: { status: 'proficient' } })
		expect(computeSkill('perception', build('Fighter', 9, 'Steel Hawk'), feats)).toMatchObject({ value: { status: 'none' } })
		const hawk = computeSkill('perception', build('Fighter', 10, 'Steel Hawk'), feats)
		expect(hawk).toMatchObject({ value: { status: 'proficient', modifier: 6 } })
		expect(notesOf(hawk)[0]).toContain('relies on sight')
	})
	it('Iron Mind gives Wisdom saves at Ranger 7', () => {
		const classData = [{ className: 'Ranger', classSource: 'XPHB', abilities: ['str' as const, 'dex' as const] }]
		expect(computeSavingThrow('wisdom', build('Ranger', 7, 'Gloom Stalker'), classData, feats)).toMatchObject({ value: { status: 'proficient', modifier: 5 } })
		expect(computeSavingThrow('wisdom', build('Ranger', 6, 'Gloom Stalker'), classData, feats)).toMatchObject({ value: { status: 'none' } })
	})
	it("Assassin's Tools and Primal Lore reach the Proficiencies card", async () => {
		const assassin = await loadWeaponAttackData(build('Rogue', 3, 'Assassin'))
		expect(assassin.proficiencies.tools.map((item) => item.label)).toEqual(expect.arrayContaining(['Disguise Kit', "Poisoner's Kit"]))
		const moon = await loadWeaponAttackData(build('Bard', 3, 'College of the Moon'))
		expect(moon.proficiencies.languages.map((item) => item.label)).toContain('Druidic')
	})
})

describe('Movement', () => {
	const human = [{ name: 'Human', source: 'XPHB', speed: 30 }] as unknown as SpeciesTraitsData[]
	it('a mode equal to your Speed follows the raised walking speed, a fixed one does not', () => {
		const character = build('Rogue', 3, 'Thief', { species: { name: 'Human', source: 'XPHB' } })
		const modes = featureSpeedModes(['Second-Story Work', 'Wind Soul', 'Sneak Attack'])
		expect(computeSpeed(character, human, [{ source: 'Speedy', amount: 10 }], modes)).toMatchObject({ value: { walk: 40, climb: 40, fly: 60 } })
	})
	it('every feature named in the table exists in the data', () => {
		const names = ['class-features', 'subclass-features', 'feats', 'optional-features'].flatMap((file) => (Object.values(JSON.parse(readFileSync(`data/${file}.json`, 'utf8'))).flat() as { name: string }[]).map((entry) => entry.name))
		expect(featureSpeedModes(names)).toHaveLength(7)
	})
})

describe('Unarmed Strike and attack notes', () => {
	const strike = async (character: Character, gear = NO_GEAR) => {
		const data = await loadWeaponAttackData(character)
		const [attack] = computeWeaponAttacks(character, [], data.grants, feats, data.martialArtsDie, undefined, [], undefined, [], unarmedStrikeOptions(character, feats, data.bardicDie, gear))
		return { damage: attack.damage.status === 'known' ? attack.damage.value.text : '', toHit: attack.toHit.status === 'known' ? attack.toHit.value : null, notes: attack.notes }
	}
	it('Unarmed Fighting is 1d8 with empty hands and 1d6 otherwise', async () => {
		const style = { fightingStyles: [{ className: 'Fighter', name: 'Unarmed Fighting', source: 'XPHB' }] }
		expect((await strike(build('Fighter', 1, null, style))).damage).toBe('1d8 bludgeoning')
		const armed = { ...style, inventory: [{ name: 'Shield', source: 'XPHB', quantity: 1, equipped: 'held' }] }
		expect((await strike(build('Fighter', 1, null, armed))).damage).toBe('1d6 bludgeoning')
	})
	it('Tavern Brawler and Dragon Hide replace the flat 1, never a better Martial Arts die', async () => {
		expect((await strike(build('Fighter', 4, null, withFeats(['Tavern Brawler', 'XPHB'])))).damage).toBe('1d4 bludgeoning')
		expect((await strike(build('Fighter', 4, null, withFeats(['Dragon Hide', 'XGE'])))).damage).toBe('1d4 slashing')
		expect((await strike(build('Monk', 4, null, withFeats(['Tavern Brawler', 'XPHB'])))).damage).toBe('1d6 + 3 bludgeoning')
	})
	it('Bardic Damage uses the Bardic die and Dexterity, not in armour', async () => {
		const dancer = build('Bard', 5, 'College of Dance')
		expect(await strike(dancer)).toMatchObject({ damage: '1d8 + 3 bludgeoning', toHit: 6 })
		expect((await strike(dancer, { ...NO_GEAR, armour: HALF_PLATE })).damage).toBe('1 bludgeoning')
	})
	it('names the Champion critical range and the Bugbear reach', async () => {
		expect((await strike(build('Fighter', 3, 'Champion'))).notes).toEqual(['Critical Hit on 19–20 (Improved Critical)'])
		expect((await strike(build('Fighter', 15, 'Champion', { species: { name: 'Bugbear', source: 'MPMM' } }))).notes).toEqual(['Critical Hit on 18–20 (Superior Critical)', 'Reach +5 ft. on your turn (Long-Limbed)'])
	})
})

describe('Spells', () => {
	it('College of Spirits knows Guidance', async () => {
		expect((await loadCombinedSpells(build('Bard', 3, 'College of Spirits'))).map((spell) => spell.name)).toContain('Guidance')
	})
	it("Potent Dragonmark prepares the mark's whole list, the mark alone does not", async () => {
		const names = async (character: Character) => (await loadFeatGrantedSpells(character)).map((spell) => spell.name)
		expect(await names(build('Wizard', 4, null, withFeats(['Mark of Storm', 'EFA'])))).toEqual(['Gust of Wind', 'Thunderclap'])
		expect(await names(build('Wizard', 8, null, withFeats(['Mark of Storm', 'EFA'], ['Potent Dragonmark', 'EFA'])))).toEqual(expect.arrayContaining(['Feather Fall', 'Levitate', 'Conjure Elemental']))
	})
})
