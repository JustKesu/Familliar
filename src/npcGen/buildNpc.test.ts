import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Ability } from '../abilities/abilityScores'
import { loadBackgrounds } from '../backgrounds/backgroundData'
import { loadBaseClasses } from '../classes/classData'
import { isMagicItem, loadItemRefs } from '../inventory/inventoryData'
import { loadSpeciesOptions } from '../species/speciesData'
import { compareText } from '../text/compareText'
import { loadSpellDetails } from '../spells/spellDetailData'
import type { Character } from '../storage/character'
import { loadSubclassesFor } from '../subclass/subclassData'
import { buildNpc, type NpcPlan } from './buildNpc'
import { storedNames } from './npcJob'
import { npcItemCounts, playerItemCounts, startingCopperAtLevel } from './npcGear'

beforeAll(() => {
	vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(join(process.cwd(), url.replace(/^\//, '')), 'utf8')))
})

const ORDER: Ability[] = ['charisma', 'dexterity', 'constitution', 'wisdom', 'intelligence', 'strength']

const plan = (over: Partial<NpcPlan> = {}): NpcPlan => ({
	name: 'Test',
	level: 5,
	className: 'Sorcerer',
	classSource: 'XPHB',
	subclass: null,
	species: { name: 'Orc', source: 'XPHB' },
	background: { name: 'Sage', source: 'XPHB' },
	abilityPriority: ORDER,
	wanted: [],
	...over,
})

async function subclassOf(className: string, classSource: string, name: string) {
	const found = (await loadSubclassesFor(className, classSource)).find((option) => option.name === name)!
	return { name: found.name, source: found.source, featureType: found.featureType }
}

describe('buildNpc', () => {
	it('builds a legal NPC for every class and subclass, whatever the species and background', { timeout: 600_000 }, async () => {
		const [classes, options, backgrounds] = await Promise.all([loadBaseClasses(), loadSpeciesOptions(), loadBackgrounds()])
		const species = options.flatMap((option): { name: string; source: string }[] => (option.variants.length > 0 ? option.variants : [option]))
		const refs = await loadItemRefs()
		const failures: string[] = []
		const levels = [3, 7, 12, 20, 5, 17]
		let run = 0
		for (const cls of classes) {
			const subclasses = await loadSubclassesFor(cls.name, cls.source)
			for (const subclass of [null, ...subclasses]) {
				const level = subclass ? levels[run % levels.length]! : 1 + (run % 2)
				const candidate = plan({
					level,
					className: cls.name,
					classSource: cls.source,
					subclass: subclass && { name: subclass.name, source: subclass.source, featureType: subclass.featureType },
					species: species[run % species.length]!,
					background: backgrounds[run % backgrounds.length]!,
				})
				run++
				const label = `${cls.name} ${subclass?.name ?? '-'} ${level} ${candidate.species.name} ${candidate.background.name}`
				try {
					const { input } = await buildNpc(candidate)
					const magic = (input.inventory ?? []).filter((row) => row.magicBonus || refs.some((ref) => ref.name === row.name && ref.source === row.source && isMagicItem(ref)))
					const wanted = Object.values(npcItemCounts(level)).reduce((sum, count) => sum + count, 0)
					if (magic.length !== wanted) failures.push(`${label}: ${magic.length} magic items instead of ${wanted}`)
					if ((input.inventory ?? []).filter((row) => row.attuned).length > 3) failures.push(`${label}: attuned to more than 3`)
					if (!input.currentHp) failures.push(`${label}: no hit points`)
				} catch (error) {
					failures.push(`${label}: ${error instanceof Error ? error.message : String(error)}`)
				}
			}
		}
		expect(failures).toEqual([])
		expect(run).toBeGreaterThan(species.length)
	})

	it('takes the names it was given when they are legal and reports the ones that are not', async () => {
		const { input, unused } = await buildNpc(
			plan({
				level: 10,
				subclass: await subclassOf('Sorcerer', 'XPHB', 'Draconic Sorcery'),
				wanted: ['fire bolt', 'Fireball', 'Wall of Fire', 'Wish', 'Elemental Adept', 'Quickened Spell', 'Wand of Fireballs', 'Amulet of Health', 'Ring of Spell Storing', 'Broom of Flying', 'arcana', 'persuasion'],
			}),
		)
		const spells = input.spellChoices!.flatMap((choice) => choice.spells.map((spell) => spell.name))
		expect(spells).toEqual(expect.arrayContaining(['Fireball', 'Wall of Fire']))
		// The Sage's own Magic Initiate chooses first, and no spell is taken twice.
		expect(input.grantedFeats![0]!.magicInitiate!.cantrips.map((spell) => spell.name)).toContain('Fire Bolt')
		expect(spells).not.toContain('Fire Bolt')
		expect(input.featAsiChoices!.some((choice) => choice.kind === 'feat' && choice.name === 'Elemental Adept')).toBe(true)
		expect(input.optionalFeatureChoices!.flatMap((entry) => entry.choices.map((choice) => choice.name))).toContain('Quickened Spell')
		// Level 10 gives one Uncommon and one Common item, so the rare ones asked for are refused.
		expect(input.inventory!.map((item) => item.name)).toContain('Broom of Flying')
		expect(unused).toEqual(expect.arrayContaining(['Wish', 'Wand of Fireballs', 'Amulet of Health', 'Ring of Spell Storing']))
		expect(unused).not.toContain('Fireball')
	})

	it('gives Weapon Master a weapon its class did not master, the wanted one first (D495)', async () => {
		const { input } = await buildNpc(plan({ level: 4, className: 'Fighter', subclass: await subclassOf('Fighter', 'XPHB', 'Champion'), wanted: ['Weapon Master', 'Whip'] }))
		const feat = input.featAsiChoices!.find((choice) => choice.kind === 'feat' && choice.name === 'Weapon Master')
		const mastered = (input.masteries ?? []).map((mastery) => (typeof mastery === 'string' ? mastery : mastery.name))
		const weapon = feat?.kind === 'feat' ? feat.masteryWeapon : undefined
		expect(weapon).toBeTruthy()
		expect(mastered).not.toContain(weapon)
		expect([weapon, ...mastered]).toContain('Whip')
	})

	it('makes the choices of Elemental Adept, Metamagic Adept and Eldritch Adept, never an option held already (D502)', async () => {
		const { input } = await buildNpc(plan({ level: 12, subclass: await subclassOf('Sorcerer', 'XPHB', 'Draconic Sorcery'), wanted: ['Metamagic Adept', 'Eldritch Adept', 'Elemental Adept', 'Cold'] }))
		const feat = (name: string) => input.featAsiChoices!.flatMap((choice) => (choice.kind === 'feat' && choice.name === name ? [choice] : []))[0]
		expect(feat('Elemental Adept')?.damageType).toBe('Cold')
		const metamagic = feat('Metamagic Adept')!.options!.map((option) => option.name)
		expect(metamagic).toHaveLength(2)
		const own = input.optionalFeatureChoices!.flatMap((entry) => entry.choices.map((choice) => choice.name))
		expect(own.filter((name) => metamagic.includes(name))).toEqual([])
		// A Sorcerer may only take an invocation without a prerequisite.
		expect(['Armor of Shadows', 'Eldritch Mind', 'Pact of the Blade', 'Pact of the Chain', 'Pact of the Tome']).toContain(feat('Eldritch Adept')?.options?.[0]?.name)
		expect(feat('Eldritch Adept')?.chosenAbility).toBe('charisma')
	})

	it('picks the damage type or god of its subclass and a land, the wanted one first (D473)', async () => {
		const play = async (className: string, name: string, level: number, wanted: string[] = []) =>
			(await buildNpc(plan({ className, level, wanted, subclass: await subclassOf(className, 'XPHB', name) }))).input.play
		expect((await play('Sorcerer', 'Draconic Sorcery', 6))?.damageTypeChoices).toEqual({ 'Elemental Affinity': 'Fire' })
		expect((await play('Rogue', 'Scion of the Three', 3, ['Myrkul']))?.damageTypeChoices).toEqual({ 'Dread Allegiance': 'Myrkul' })
		expect((await play('Druid', 'Circle of the Land', 3, ['Polar Land']))?.circleLand).toBe('Polar Land')
		const armorer = await buildNpc(plan({ className: 'Artificer', classSource: 'EFA', level: 3, wanted: ['Infiltrator'], subclass: await subclassOf('Artificer', 'EFA', 'Armorer') }))
		expect(armorer.input.play?.armorModel).toBe('Infiltrator')
	})

	it('picks two types for Boon of Energy Resistance, never the one its subclass resists (D474)', async () => {
		const { input } = await buildNpc(plan({ level: 19, subclass: await subclassOf('Sorcerer', 'XPHB', 'Draconic Sorcery'), wanted: ['Boon of Energy Resistance', 'Fire', 'thunder'] }))
		expect(input.play?.damageTypeChoices).toEqual({ 'Elemental Affinity': 'Fire' })
		expect(input.play?.energyResistances).toEqual(['thunder', 'cold'])
	})

	it('counts what the DM attuned by hand and picks types for a boon added by hand', async () => {
		const byHand = { name: 'Ring of Mind Shielding', source: 'XDMG', quantity: 1, attuned: true as const }
		const kept = { items: [byHand], feats: [{ origin: 'manual' as const, name: 'Boon of Energy Resistance', source: 'XPHB' }] }
		const fighter = { className: 'Fighter', level: 17, subclass: await subclassOf('Fighter', 'XPHB', 'Champion') }
		const wanted = ['Ring of Protection', 'Cloak of Displacement', 'Ring of Regeneration']
		const attuned = (rows: { attuned?: boolean }[] = []) => rows.filter((row) => row.attuned).length
		expect(attuned((await buildNpc(plan({ ...fighter, wanted }))).input.inventory)).toBe(3)
		const { input } = await buildNpc(plan({ ...fighter, wanted: [...wanted, 'Thunder', 'Cold'], kept }))
		expect(attuned(input.inventory)).toBe(3)
		expect(input.inventory).toContainEqual(byHand)
		expect(input.play?.energyResistances).toEqual(['thunder', 'cold'])
	})

	it('puts on the armour, shield and weapon and starts at full hit points', async () => {
		const { input } = await buildNpc(plan({ className: 'Paladin', level: 6, subclass: await subclassOf('Paladin', 'XPHB', 'Oath of Devotion'), abilityPriority: ['strength', 'charisma', 'constitution', 'wisdom', 'dexterity', 'intelligence'] }))
		const inUse = input.inventory!.filter((item) => item.equipped).map((item) => item.name)
		expect(inUse).toContain('Chain Mail')
		expect(inUse).toContain('Shield')
		expect(inUse.length).toBe(3)
		// 10 + 5 × 6 on the hit dice; Constitution 13 + 2 (Sage) + 1 (level 4) gives +3 per level.
		expect(input.currentHp).toBe(58)
	})

	it('puts only a Monk weapon in the hand of a Monk, so Martial Arts stays on (D494, D519)', async () => {
		// The Soldier brings a Shortbow, which scores best on its dice.
		const monk = { className: 'Monk', level: 5, background: { name: 'Soldier', source: 'XPHB' }, abilityPriority: ['dexterity', 'wisdom', 'constitution', 'strength', 'intelligence', 'charisma'] as Ability[] }
		const held = async (name: string, wanted: string[] = []) => (await buildNpc(plan({ ...monk, wanted, subclass: await subclassOf('Monk', 'XPHB', name) }))).input.inventory!.filter((item) => item.equipped).map((item) => item.name)
		const open = await held('Warrior of the Open Hand')
		expect(open).toHaveLength(1)
		expect(open).not.toContain('Shortbow')
		expect(await held('Way of the Kensei', ['Shortbow'])).toEqual(['Shortbow'])
	})

	it('lets an Armorer wear heavy armour without the Strength for it (D486, D519)', async () => {
		const kept = { items: [{ name: 'Plate Armor', source: 'XPHB', quantity: 1 }], feats: [] }
		const armorer = await buildNpc(plan({ className: 'Artificer', classSource: 'EFA', level: 3, kept, subclass: await subclassOf('Artificer', 'EFA', 'Armorer') }))
		expect(armorer.input.inventory!.find((item) => item.name === 'Plate Armor')?.equipped).toBe('worn')
		const fighter = await buildNpc(plan({ className: 'Fighter', level: 3, kept, subclass: await subclassOf('Fighter', 'XPHB', 'Champion') }))
		expect(fighter.input.inventory!.find((item) => item.name === 'Plate Armor')?.equipped).toBeUndefined()
	})

	it('turns a held skill into Expertise when Observant has no new one to give, and keeps it on a rebuild (D501, D519)', async () => {
		const rogue = { className: 'Rogue', level: 4, subclass: await subclassOf('Rogue', 'XPHB', 'Thief'), background: { name: 'Acolyte', source: 'XPHB' } }
		const observant = (input: Partial<Character>) => input.featAsiChoices!.flatMap((choice) => (choice.kind === 'feat' && choice.name === 'Observant' ? (choice.proficiencies?.skills ?? []) : []))
		const { input } = await buildNpc(plan({ ...rogue, wanted: ['Observant', 'investigation', 'perception'] }))
		const [skill] = observant(input)
		expect(['insight', 'investigation', 'perception']).toContain(skill)
		const expertise = (input.expertiseSkills ?? []).map((entry) => (typeof entry === 'string' ? entry : entry.name))
		expect(expertise).toHaveLength(2)
		expect(expertise).not.toContain(skill)
		const again = await buildNpc(plan({ ...rogue, wanted: storedNames({ ...input, id: 'x' } as Character), previous: { ...input, id: 'x' } as Character }))
		expect(observant(again.input)).toEqual([skill])
	})

	it('gives a player character what the book table gives at its level (D471)', () => {
		const total = (level: number) => Object.values(playerItemCounts(level)).reduce((sum, count) => sum + count, 0)
		expect([1, 2, 4, 5, 10, 11, 16, 17, 20].map(total)).toEqual([0, 1, 1, 2, 2, 6, 6, 10, 10])
		expect([1, 4, 5, 11, 17].map(startingCopperAtLevel)).toEqual([0, 0, 63_750, 637_500, 2_137_500])
	})

	it('writes a full spellbook and prepares only from it', async () => {
		const { input } = await buildNpc(plan({ className: 'Wizard', level: 9, subclass: await subclassOf('Wizard', 'XPHB', 'Evoker'), wanted: ['Fireball', 'Counterspell', 'Cone of Cold', 'Wall of Force', 'Hold Monster', 'Cloudkill'] }))
		const character = { ...input, id: 'x' } as Character
		const book = character.spellbooks![0]!.spells.map((spell) => spell.name)
		const chosen = character.subclassSpellChoices!.flatMap((choice) => choice.picks.map((pick) => pick.name))
		const prepared = character.spellChoices![0]!.spells.map((spell) => spell.name)
		expect(book.length + chosen.filter((name) => !book.includes(name)).length).toBeGreaterThanOrEqual(22)
		expect(prepared).toContain('Fireball')
	})

	it('gives a Wizard its Spell Mastery at 18 and Signature Spells at 20, the wanted ones first (D479)', async () => {
		// Burning Hands goes to the Sage's Magic Initiate.
		const build = async (level: number, wanted: string[] = []) => (await buildNpc(plan({ className: 'Wizard', level, subclass: await subclassOf('Wizard', 'XPHB', 'Evoker'), wanted }))).input
		const [below, mastery, both] = [await build(17), await build(18, ['Burning Hands', 'Thunderwave', 'Web']), await build(20)]
		expect(below.spellbooks![0]!.mastery).toBeUndefined()
		expect(mastery.spellbooks![0]!.mastery!.map((spell) => spell.name)).toEqual(['Thunderwave', 'Web'])
		expect(mastery.spellbooks![0]!.signature).toBeUndefined()
		expect(both.spellbooks![0]!.mastery).toHaveLength(2)
		expect(both.spellbooks![0]!.signature!.map((spell) => spell.name).sort()).toEqual(['Counterspell', 'Fireball'])
		// Always prepared, so they take none of the 25 prepared spells of level 20.
		const prepared = both.spellChoices![0]!.spells.map((spell) => spell.name)
		expect(prepared).not.toContain('Fireball')
		expect(prepared).toHaveLength(5 + 25)
	})

	it('builds an Evoker again from its stored names with the same spells everywhere (D479)', async () => {
		const evoker = await subclassOf('Wizard', 'XPHB', 'Evoker')
		const spellsOf = ({ spellbooks, spellChoices, subclassSpellChoices, grantedFeats }: Partial<Character>) => ({ spellbooks, spellChoices, subclassSpellChoices, grantedFeats })
		for (const level of [3, 13, 20]) {
			const { input } = await buildNpc(plan({ className: 'Wizard', level, subclass: evoker }))
			// Signature Spells picked by hand, not the ones the app would take.
			if (level === 20) input.spellbooks![0]!.signature = [{ name: 'Blink', source: 'XPHB' }, { name: 'Clairvoyance', source: 'XPHB' }]
			const again = await buildNpc(plan({ className: 'Wizard', level, subclass: evoker, wanted: storedNames({ ...input, id: 'x' } as Character), bookSpells: input.spellbooks![0]!.spells.map((spell) => spell.name) }))
			const [before, after] = [spellsOf(input), spellsOf(again.input)].map((spells) => JSON.stringify(spells, (key, value) => (key === 'origin' ? undefined : Array.isArray(value) ? [...value].sort((a, b) => compareText(JSON.stringify(a), JSON.stringify(b))) : value)))
			expect(after).toBe(before)
		}
	})

	it('never writes a cantrip into the spellbook through a Savant slot (D479)', async () => {
		const { input } = await buildNpc(plan({ className: 'Wizard', level: 3, subclass: await subclassOf('Wizard', 'XPHB', 'Evoker'), wanted: ['Acid Splash', 'Light', 'Ray of Frost', 'Fire Bolt'] }))
		const cantrips = (await loadSpellDetails()).filter((spell) => spell.level === 0).map((spell) => spell.name)
		const savant = input.subclassSpellChoices!.flatMap((choice) => choice.picks.map((pick) => pick.name))
		expect(savant).toHaveLength(2)
		expect(savant.filter((name) => cantrips.includes(name))).toEqual([])
	})

	it('finishes a Cleric whose feats took more of the short cantrip list than its class can spare', async () => {
		const { input } = await buildNpc(plan({ className: 'Cleric', level: 12, subclass: await subclassOf('Cleric', 'XPHB', 'Grave Domain'), background: { name: 'Acolyte', source: 'XPHB' }, wanted: ['Thaumaturge', 'Strixhaven Initiate'] }))
		expect(input.featAsiChoices).toContainEqual(expect.objectContaining({ name: 'Strixhaven Initiate' }))
		expect(input.spellChoices![0]!.spells.length).toBeGreaterThanOrEqual(5)
	})

	it('offers every choice with its count and options', async () => {
		const { offers } = await buildNpc(plan({ level: 4, subclass: await subclassOf('Sorcerer', 'XPHB', 'Draconic Sorcery') }))
		const byLabel = new Map(offers.map((offer) => [offer.label, offer]))
		expect(byLabel.get('Cantrips')!.count).toBe(5)
		expect(byLabel.get('Feats')!.options).toContain('War Caster')
		expect(byLabel.get('Magic items (common)')!.count).toBe(1)
		expect((await buildNpc(plan({ species: { name: 'Human', source: 'XPHB' }, level: 1 }))).input.speciesSize).toBe('M')
	})
})
