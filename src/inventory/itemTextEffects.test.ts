import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeArmourClass } from '../calculation/armourClass'
import { flatBonusesByTarget } from '../calculation/itemFlatBonuses'
import { computeInitiative } from '../calculation/initiative'
import { computeDarkvision, computeSpeed } from '../calculation/speciesTraits'
import { computeWeaponAttacks } from '../calculation/weaponAttacks'
import { buildEquippedGear } from '../sheet/armourClassData'
import { buildItemGrants } from '../sheet/damageResponseData'
import { armourPenaltyAfterItems, buildItemDarkvisionGrants, buildItemSpeedAdjustments, buildItemSpeedMinimums, buildItemSpeedModeGrants } from '../sheet/itemEffectData'
import { buildDeathSaveBonuses, buildItemFlatBonusGrants, buildUnarmedItemBonus } from '../sheet/itemFlatBonusData'
import { buildItemConditionGrants, conditionsGranted, itemAttackAdvantageNotes, itemAttackersDisadvantageLines, itemSaveAdvantageLines } from '../sheet/itemProficiencyData'
import { buildHeldWeapons } from '../sheet/weaponAttackData'
import type { Character, CharacterInventoryItem } from '../storage/character'
import { customItemFromRef, customItemRef, describeCustomItemProblem, equipSlotOf, extractItemRefs, handsRequiredOf, isWeapon, type ItemRef } from './inventoryData'
import { extractItemEntryTemplates, resolveItemEntryRefs } from './itemEntryResolver'
import { itemRefsFor } from './nimbleLancer'
import { ITEM_TEXT_EFFECTS } from './itemTextEffects'

const items = JSON.parse(readFileSync('data/items.json', 'utf8')) as { name: string; entries?: unknown[]; resist?: string[] }[]
const refs = extractItemRefs(items)
const templates = extractItemEntryTemplates(JSON.parse(readFileSync('data/item-entries.json', 'utf8')))

/** 5etools markup down to the words it shows, so a phrase can be matched (DATA.md). */
function plainText(name: string): string {
	const item = items.find((candidate) => candidate.name === name)
	let text = JSON.stringify(resolveItemEntryRefs(item?.entries, { ...item }, templates))
	for (let previous = ''; previous !== text; ) {
		previous = text
		text = text.replace(/\{@\w+ ([^{}|]*)(?:\|[^{}]*)?\}/g, '$1')
	}
	return text
}

/** What each row of the table claims, in the item's own words. */
const PHRASES: Record<string, RegExp[]> = {
	'+1 Wraps of Unarmed Power': [/\+1 bonus to attack rolls and damage rolls made with your Unarmed Strikes/, /your choice of Force damage/],
	'+2 Wraps of Unarmed Power': [/\+2 bonus to attack rolls and damage rolls made with your Unarmed Strikes/],
	'+3 Wraps of Unarmed Power': [/\+3 bonus to attack rolls and damage rolls made with your Unarmed Strikes/],
	'Eldritch Claw Tattoo': [/\+1 bonus to attack and damage rolls with unarmed strikes/],
	'Armor of Invulnerability': [/Resistance to Bludgeoning, Piercing, and Slashing damage while you wear/],
	'Arrow-Catching Shield': [/\+2 bonus to Armor Class against ranged attack rolls/],
	'Axe of the Dwarvish Lords': [/its range increases by 60 feet/, /Constitution increases by 2, to a maximum of 20/, /proficiency with Brewer's Supplies, Mason's Tools, and Smith's Tools/],
	'Barrier Tattoo (Large)': [/Armor Class of 18\./],
	'Barrier Tattoo (Medium)': [/Armor Class of 15 \+ your Dexterity modifier \(maximum of \+2\)/],
	'Barrier Tattoo (Small)': [/Armor Class of 12 \+ your dexterity bonus/i],
	'Belt of Dwarvenkind': [/You know Dwarvish/, /Darkvision with a range of 60 feet/, /avoid or end the Poisoned condition/, /Advantage on Charisma \(Persuasion\) checks made to interact with dwarves and duergar/],
	Blackrazor: [/Immunity to the Charmed and Frightened conditions, and you have Blindsight with a range of 30 feet/],
	'Book of Exalted Deeds': [/Immunity to the Charmed and Frightened conditions and Resistance to Psychic damage/, /While present, the halo gives you Advantage on Charisma \(Persuasion\) checks/, /Bright Light in a 10-foot radius/, /Fiends and Undead within the halo's Bright Light make attack rolls against you with Disadvantage/],
	'Book of Vile Darkness': [/Immunity to the Exhaustion condition/, /Intelligence check to recall information about some aspect of evil.*you have Advantage on that check/],
	'Boots of Elvenkind': [/Advantage on Dexterity \(Stealth\) checks/],
	'Boots of Striding and Springing': [/your Speed becomes 30 feet unless your Speed is higher, and your Speed isn't reduced by .* wearing Heavy Armor/],
	'Cloak of Arachnida': [/Climb Speed equal to your Speed/],
	'Cloak of Displacement': [/any creature to have Disadvantage on attack rolls against you\. If you take damage, the property ceases to function until the start of your next turn\. This property is suppressed while your Speed is 0/],
	'Cloak of Elvenkind': [/Advantage on Dexterity \(Stealth\) checks/],
	'Cloak of the Bat': [/Advantage on Dexterity \(Stealth\) checks/],
	'Cloak of the Manta Ray': [/Swim Speed of 60 feet/],
	...Object.fromEntries(refs.filter((ref) => ref.name.endsWith(' Dragon Scale Mail')).map((ref) => [ref.name, [/Advantage on saving throws against the breath weapons of Dragons/]])),
	'Demonomicon of Iggwilv': [/Intelligence check to discern information about demons or a Wisdom \(Survival\) check related to the Abyss\. When you do so, you gain Advantage/],
	Ebonbane: [/Advantage on saving throws against spells and other magical effects/],
	'Eye of Vecna': [/Truesight out to 240 feet/],
	'Eyes of Minute Seeing': [/range of 1 foot, .*Advantage on Intelligence \(Investigation\) checks made to examine something within that range/],
	'Eyes of the Eagle': [/Advantage on Wisdom \(Perception\) checks that rely on sight/],
	'Garb of Light and Shadow': [/Advantage on ability checks to influence Fey associated with that Domain of Delight/],
	'Genie Robe': [/Advantage on ability checks made to influence Elementals associated with that plane/],
	'Gloves of Thievery': [/\+5 bonus to Dexterity \(Sleight of Hand\) checks/],
	'Goggles of Night': [/Darkvision out to 60 feet\. If you already have Darkvision, wearing the goggles increases its range by 60 feet/],
	"Harkon's Bite": [/\+1 bonus to ability checks and saving throws/],
	'Helm of Awareness': [/Advantage on Initiative rolls/],
	'Ioun Stone, Awareness': [/Advantage on Initiative rolls and Wisdom \(Perception\) checks/],
	'Mantle of Spell Resistance': [/Advantage on saving throws against spells/],
	'Necklace of Adaptation': [/Advantage on saving throws made to avoid or end the Poisoned condition/],
	'Periapt of Health': [/Advantage on saving throws to avoid or end the Poisoned condition/],
	'Periapt of Proof against Poison': [/Immunity to the Poisoned condition/],
	'Quarterstaff of the Acrobat': [/take a Reaction to twirl .* \+5 bonus to your Armor Class against the triggering attack/, /Advantage on Dexterity \(Acrobatics\) checks/],
	'Ring of Elemental Command (Air)': [/you have Advantage on attack rolls against Elementals and they have Disadvantage on attack rolls against you/, /You know Auran/, /Fly Speed equal to your Speed/],
	'Ring of Elemental Command (Earth)': [/you have Advantage on attack rolls against Elementals and they have Disadvantage on attack rolls against you/, /You know Terran/],
	'Ring of Elemental Command (Fire)': [/you have Advantage on attack rolls against Elementals and they have Disadvantage on attack rolls against you/, /You know Ignan/],
	'Ring of Elemental Command (Water)': [/you have Advantage on attack rolls against Elementals and they have Disadvantage on attack rolls against you/, /You know Aquan, you gain a Swim Speed of 60 feet/],
	'Ring of Spell Turning': [/Advantage on saving throws against spells/],
	'Ring of Swimming': [/Swim Speed of 40 feet/],
	'Ring of Warmth': [/reduces the damage you take by 2d8/],
	'Robe of Eyes': [/Darkvision and Truesight, both with a range of 120 feet/, /Perception\) checks that rely on sight/],
	'Robe of the Archmagi': [/If you aren't wearing armor, your base Armor Class is 15 plus your Dexterity modifier/, /Advantage on saving throws against spells and other magical effects/],
	'Rod of Alertness': [/While in that Bright Light, you and your allies gain a \+1 bonus to Armor Class and saving throws/, /Advantage on Wisdom \(Perception\) checks and on Initiative rolls/],
	'Scarab of Protection': [/Advantage on saving throws against spells/],
	'Sentinel Shield': [/Advantage on Initiative rolls and Wisdom \(Perception\) checks/],
	'Shadowfell Brand Tattoo': [/darkvision with a range of 60 feet, and you have advantage on Dexterity \(Stealth\) checks/],
	'Slippers of Spider Climbing': [/Climb Speed equal to your Speed/],
	'Spellguard Shield': [/Advantage on saving throws against spells and other magical effects, and spell attack rolls have Disadvantage against you/],
	'Staff of the Magi': [/Advantage on saving throws against spells/],
	'Sword of Kas': [/Resistance to Necrotic damage/, /add 1d10 to your Initiative rolls/],
	'Talisman of the Sphere': [/Advantage on any Intelligence \(Arcana\) check you make to control a Sphere of Annihilation/],
	'Teeth of Dahlver-Nar': [/reptilian scales, granting you a \+2 bonus to your AC/],
	'Winter Camouflage': [/in an appropriate environment, you have Advantage on Dexterity \(Stealth\) checks/],
	Wave: [/Advantage on Initiative rolls/],
}

const row = (name: string, extra: Partial<CharacterInventoryItem> = {}): CharacterInventoryItem => ({ name, source: refs.find((ref) => ref.name === name)!.source, quantity: 1, ...extra })
const attuned = (name: string, extra: Partial<CharacterInventoryItem> = {}): CharacterInventoryItem => row(name, { attuned: true, ...extra })

// DEX 16 (+3), STR 10, WIS 10; no armour.
const hero = {
	classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 1 }],
	abilityScores: { method: 'standardArray', scores: { strength: 10, dexterity: 16, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10 } },
	species: { name: 'Human', source: 'XPHB' },
} as unknown as Character

const bonuses = (inventory: CharacterInventoryItem[]) => flatBonusesByTarget(buildItemFlatBonusGrants(inventory, refs))
function armourClass(inventory: CharacterInventoryItem[]): number {
	const result = computeArmourClass(hero, buildEquippedGear(inventory, refs), [], [], bonuses(inventory).armourClass)
	if (result.status !== 'known') throw new Error(result.reason)
	return result.value.value
}
const sum = (lines: { amount: number }[]): number => lines.reduce((total, line) => total + line.amount, 0)

describe('the table against the item text', () => {
	it('has a phrase for every row', () => {
		expect(Object.keys(PHRASES).sort()).toEqual(Object.keys(ITEM_TEXT_EFFECTS).sort())
	})
	it.each(Object.entries(PHRASES))('%s', (name, phrases) => {
		const text = plainText(name)
		for (const phrase of phrases) expect(text).toMatch(phrase)
	})
	it('attaches to a real item once', () => {
		for (const name of Object.keys(ITEM_TEXT_EFFECTS)) expect(refs.filter((ref) => ref.name === name)).toHaveLength(1)
	})
})

/** Items that name Advantage on a save but do not give it to whoever carries them all the time (D76, D518). */
const NOT_STEADY = [
	'Antitoxin', // drunk, 1 hour
	'Blanket', // while wrapped in it
	'Candle of Invocation', // in its light, D20 Tests
	'Cuddly Strixhaven Mascot', // once per Long Rest, declared before the roll
	'Deck of Many Things', // drawn cards
	'Iron Flask', // the target's save
	"Luba's Tarokka of Souls", // a drawn card
	'Mirror of Life Trapping', // the target's save
	"Murgaxor's Elixir of Life", // drunk, 24 hours
]

it('every item whose text gives Advantage on a save is in the table or a known exception', () => {
	const naming = items
		.map((item) => item.name)
		.filter((name) => plainText(name).split(/(?<=[.!])\s+/).some((sentence) => /\badvantage\b/i.test(sentence) && /\bsav(e|es|ing)\b|D20 Test/i.test(sentence)))
	const covered = refs.filter((ref) => ref.saveAdvantage || ref.conditionAdvantage).map((ref) => ref.name)
	expect(naming.sort()).toEqual([...covered, ...NOT_STEADY].sort())
})

/** Items that name Advantage on a check or Initiative without giving it to whoever has them all the time (D76, D521). */
const NO_CHECK_ADVANTAGE = [
	"Baba Yaga's Mortar and Pestle", // a tool check, and the sheet has no line for one
	'Candle of Invocation', // in its light
	"Cobbler's Tools", // the next check, after Utilize
	'Costume', // names no skill
	'Crowbar', // a use of the item, as are the next ones
	'Deck of Many Things', // a drawn card
	"Luba's Tarokka of Souls", // a drawn card
	'Magnifying Glass',
	'Military Saddle',
	'Monster Camouflage', // the observer's check
	'Perfume', // applied, 1 hour
	'Perfume of Bewitching', // applied, 1 hour
	'Pole',
	'Portable Ram',
	'Potion of Climbing', // drunk, 1 hour
	'Rope of Climbing',
]

/** Items that name Advantage on an attack roll without giving it to every attack of whoever has them (D76, D523). */
const NO_ATTACK_ADVANTAGE = [
	'Blood Fury Tattoo', // a charge and a Reaction
	'Candle of Invocation', // in its light, D20 Tests
	'Cuddly Strixhaven Mascot', // "on the roll" is a save
	'Deck of Many Things', // a drawn card
	"Luba's Tarokka of Souls", // a drawn card
	"Planecaller's Codex", // a charge, for the summoned creature
	'Sword of Answering', // its own Reaction only
]

/** Items that name Disadvantage other than on attacks against the bearer (D526). None puts it on its bearer's own rolls all the time (D521). */
const DISADVANTAGE_ELSEWHERE = [
	// On attacks against you, but only once switched on or for a charge (D76).
	...['Boots of Speed', 'Robe of Scintillating Colors'],
	// On the rolls of others: against your mount or your lock, or to see through you.
	...['Cloak of Elvenkind', 'Devil Mask', 'Lock of Trickery', 'Saddle of the Cavalier'],
	// On a target of the item or of a spell.
	...['Demonomicon of Iggwilv', 'Duplicitous Manuscript', "Heart Weaver's Primer", 'Manacles', 'Outer Essence Shard (Chaotic)', 'Rival Coin'],
	...['Shadowfell Shard', 'Staff of Withering', 'Talisman of Pure Good', 'Talisman of Ultimate Evil'],
	// A drawn card, or one implanted tooth.
	...['Deck of Many Things', "Luba's Tarokka of Souls", 'Teeth of Dahlver-Nar'],
]

const namesWhere = (test: (sentence: string) => boolean): string[] => items.map((item) => item.name).filter((name) => plainText(name).split(/(?<=[.!])\s+/).some(test))

it('every item whose text gives Advantage on a check or Initiative is in the table or a known exception (D521)', () => {
	const covered = refs.filter((ref) => ref.itemNotes?.some(({ note }) => note.startsWith('Advantage'))).map((ref) => ref.name)
	expect(namesWhere((sentence) => /\badvantage\b.*(\bchecks?\b|\binitiative\b|D20 Test)/i.test(sentence)).sort()).toEqual([...covered, ...NO_CHECK_ADVANTAGE].sort())
})

it('every item whose text gives Advantage on an attack roll is in the table or a known exception (D523)', () => {
	const covered = refs.filter((ref) => ref.attackAdvantage).map((ref) => ref.name)
	const naming = namesWhere((sentence) => /\badvantage\b(?! on (saving|ability|initiative|dexterity|wisdom|intelligence|charisma))[^,]*(\battack|\bthe rolls?\b|D20 Test)/i.test(sentence))
	expect(naming.sort()).toEqual([...covered, ...NO_ATTACK_ADVANTAGE].sort())
})

it('every item whose text names Disadvantage gives it to attackers in the table or is a known exception (D521, D526)', () => {
	const covered = refs.filter((ref) => ref.attackersDisadvantage).map((ref) => ref.name)
	expect(namesWhere((sentence) => /\bdisadvantage\b/i.test(sentence)).sort()).toEqual([...covered, ...DISADVANTAGE_ELSEWHERE].sort())
})

describe('Armour Class', () => {
	it.each(['Quarterstaff of the Acrobat', 'Rod of Alertness', 'Teeth of Dahlver-Nar'])('%s adds nothing by itself and says when it would', (name) => {
		expect(armourClass([attuned(name)])).toBe(13)
		expect(bonuses([attuned(name)]).armourClass[0].note).toMatch(/not applied: only/)
	})
	it('Rod of Alertness adds nothing to saving throws either', () => {
		expect(sum(bonuses([attuned('Rod of Alertness')]).savingThrow)).toBe(0)
	})
	it('Arrow-Catching Shield counts as an ordinary Shield', () => {
		expect(armourClass([attuned('Arrow-Catching Shield', { equipped: 'held' })])).toBe(15)
	})
	it('unconditional bonuses still count', () => {
		expect(armourClass([attuned('Shield of the Cavalier', { equipped: 'held' }), attuned('Cloak of Protection')])).toBe(18)
	})
	it('Robe of the Archmagi and the Barrier Tattoos set the base, attuned and without armour only', () => {
		expect(armourClass([attuned('Robe of the Archmagi')])).toBe(18)
		expect(armourClass([row('Robe of the Archmagi')])).toBe(13)
		expect(armourClass([attuned('Barrier Tattoo (Small)')])).toBe(15)
		expect(armourClass([attuned('Barrier Tattoo (Medium)')])).toBe(17)
		expect(armourClass([attuned('Barrier Tattoo (Large)'), row('Shield', { equipped: 'held' })])).toBe(20)
		expect(armourClass([attuned('Barrier Tattoo (Large)'), row('Leather Armor', { equipped: 'worn' })])).toBe(14)
	})
})

describe('movement and senses', () => {
	const species = [{ name: 'Human', source: 'XPHB', speed: 30 }] as unknown as Parameters<typeof computeSpeed>[1]
	const speedWith = (inventory: CharacterInventoryItem[], penalty = 0) => {
		const lines = penalty ? [{ source: 'Plate Armor', amount: penalty }] : []
		const result = computeSpeed(hero, species, [...armourPenaltyAfterItems(lines, inventory, refs), ...buildItemSpeedAdjustments(inventory, refs)], buildItemSpeedModeGrants(inventory, refs), undefined, buildItemSpeedMinimums(inventory, refs))
		return result.status === 'known' ? result.value : null
	}
	it('reads fixed and walk-equal modes', () => {
		expect(speedWith([row('Ring of Swimming')])).toEqual({ walk: 30, swim: 40 })
		expect(speedWith([attuned('Cloak of Arachnida')])).toEqual({ walk: 30, climb: 30 })
		expect(speedWith([row('Cloak of Arachnida')])).toEqual({ walk: 30 })
	})
	it('Boots of Striding and Springing cancel the heavy armour penalty and set a floor', () => {
		expect(speedWith([], -10)).toEqual({ walk: 20 })
		expect(speedWith([attuned('Boots of Striding and Springing')], -10)).toEqual({ walk: 30 })
		const slow = computeSpeed(hero, [{ name: 'Human', source: 'XPHB', speed: 25 }] as unknown as typeof species, [], [], undefined, buildItemSpeedMinimums([attuned('Boots of Striding and Springing')], refs))
		expect(slow.status === 'known' && slow.value.walk).toBe(30)
	})
	it('two rows of one custom item add their speed once', () => {
		const boots = { name: 'Fast Boots', source: 'Custom', quantity: 1, custom: { name: 'Fast Boots', kind: 'worn' as const, speedBonus: 10 } }
		expect(sum(buildItemSpeedAdjustments([boots, { ...boots }], refs))).toBe(10)
	})
	it('Goggles of Night extend Darkvision the character has', () => {
		const elf = [{ name: 'Human', source: 'XPHB', darkvision: 60 }] as unknown as typeof species
		const goggles = buildItemDarkvisionGrants([row('Goggles of Night')], refs)
		const extended = computeDarkvision(hero, elf, goggles)
		const alone = computeDarkvision(hero, species, goggles)
		expect([extended, alone].map((result) => result.status === 'known' && result.value)).toEqual([120, 60])
	})
})

describe('defenses, checks and attacks', () => {
	it('resistances follow the 2024 text', () => {
		const types = (name: string) => buildItemGrants([attuned(name)], refs).flatMap((grant) => grant.damageTypes)
		expect(types('Ring of Warmth')).toEqual([])
		expect(types('Armor of Invulnerability')).toEqual(['bludgeoning', 'piercing', 'slashing'])
		expect(types('Sword of Kas')).toEqual(['necrotic'])
	})
	it('condition immunity and save advantage need attunement', () => {
		const immune = (item: CharacterInventoryItem) => conditionsGranted(buildItemConditionGrants([item], refs), 'immune').map((entry) => entry.condition)
		expect(immune(attuned('Periapt of Proof against Poison'))).toEqual(['Poisoned'])
		expect(immune(row('Periapt of Proof against Poison'))).toEqual([])
		expect(itemSaveAdvantageLines([attuned('Mantle of Spell Resistance')], refs)).toEqual(['Advantage on saving throws against spells (Mantle of Spell Resistance)'])
		expect(itemSaveAdvantageLines([row('Mantle of Spell Resistance')], refs)).toEqual([])
	})
	it('armour gives its save advantage only while worn, a shield only while held (D518)', () => {
		const breath = ['Advantage on saving throws against the breath weapons of Dragons (Red Dragon Scale Mail)']
		expect(itemSaveAdvantageLines([attuned('Red Dragon Scale Mail', { equipped: 'worn' })], refs)).toEqual(breath)
		expect(itemSaveAdvantageLines([attuned('Red Dragon Scale Mail'), row('Red Dragon Scale Mail', { equipped: 'worn' })], refs)).toEqual([])
		expect(itemSaveAdvantageLines([attuned('Spellguard Shield', { equipped: 'held' })], refs)).toHaveLength(1)
		expect(itemSaveAdvantageLines([attuned('Spellguard Shield')], refs)).toEqual([])
	})
	it('a Ring of Elemental Command helps attack rolls, attuned only, and two rings share one note (D523)', () => {
		const [air, fire] = ['Ring of Elemental Command (Air)', 'Ring of Elemental Command (Fire)']
		expect(itemAttackAdvantageNotes([attuned(air), attuned(fire)], refs)).toEqual(['Advantage against Elementals (Ring of Elemental Command)'])
		expect(itemAttackAdvantageNotes([row(air)], refs)).toEqual([])
	})
	it('names what hampers attackers, attuned only, a shield only while held, two rings once (D526)', () => {
		const lines = (...inventory: CharacterInventoryItem[]) => itemAttackersDisadvantageLines(inventory, refs, 'you')
		expect(lines(attuned('Cloak of Displacement'))).toEqual(['Disadvantage on attack rolls against you (Cloak of Displacement), except at Speed 0 and after taking damage until the next turn starts'])
		expect(lines(row('Cloak of Displacement'))).toEqual([])
		expect(lines(attuned('Ring of Elemental Command (Air)'), attuned('Ring of Elemental Command (Fire)'))).toEqual(['Disadvantage on attack rolls by Elementals against you (Ring of Elemental Command)'])
		expect(lines(attuned('Spellguard Shield', { equipped: 'held' }))).toEqual(['Disadvantage on spell attack rolls against you (Spellguard Shield)'])
		expect(lines(attuned('Spellguard Shield'))).toEqual([])
	})
	it('a bonus to ability checks reaches Initiative', () => {
		const lines = bonuses([attuned('Stone of Good Luck')])
		const result = computeInitiative(hero, [], [...lines.abilityCheck, ...lines.initiative])
		expect(result.status === 'known' && result.value).toBe(4)
	})
	it('a death save counts worn items and leaves out what an Unconscious character drops', () => {
		expect(sum(buildDeathSaveBonuses([attuned('Cloak of Protection'), attuned('Staff of Power')], refs))).toBe(1)
		expect(sum(buildDeathSaveBonuses([row('Cloak of Protection')], refs))).toBe(0)
	})
	it('Gloves of Thievery and the advantage notes land on their skill', () => {
		expect(sum(bonuses([row('Gloves of Thievery')]).skillFor['sleight of hand'])).toBe(5)
		expect(bonuses([row('Boots of Elvenkind')]).skillFor.stealth).toEqual([{ source: 'Boots of Elvenkind', amount: 0, note: 'Advantage on Dexterity (Stealth) checks' }])
		expect(bonuses([row('Sentinel Shield')]).initiative[0].note).toContain('not applied: you are not holding it')
		expect(bonuses([row('Sentinel Shield', { equipped: 'held' })]).initiative[0].note).toBe('Advantage on Initiative rolls')
	})
	it('a check no single skill names is noted on each skill it can use, attuned only (D521)', () => {
		const noted = (inventory: CharacterInventoryItem[]) => Object.entries(bonuses(inventory).skillFor).flatMap(([skill, lines]) => (lines.some((line) => line.note?.startsWith('Advantage')) ? [skill] : []))
		expect(noted([row('Garb of Light and Shadow')])).toEqual(['deception', 'intimidation', 'performance', 'persuasion'])
		expect(noted([attuned('Demonomicon of Iggwilv')])).toEqual(['arcana', 'history', 'nature', 'religion', 'survival'])
		expect(noted([row('Demonomicon of Iggwilv')])).toEqual([])
	})
	it('Wraps of Unarmed Power raise the Unarmed Strike and nothing else', () => {
		const inventory = [row('+2 Wraps of Unarmed Power'), row('Longsword', { equipped: 'held' })]
		const attacks = computeWeaponAttacks(hero, buildHeldWeapons(inventory, refs), [], [], null, undefined, [], undefined, [], [], buildUnarmedItemBonus(inventory, refs))
		const [sword, unarmed] = attacks
		expect(sword.toHit.status === 'known' && sword.toHit.value).toBe(0)
		expect(unarmed.toHit.status === 'known' && unarmed.toHit.value).toBe(4)
		expect(unarmed.damage.status === 'known' && unarmed.damage.value.text).toBe('3 bludgeoning')
		expect(unarmed.notes.join()).toContain('Force damage')
	})
	it.each(['Staff', 'Wooden Staff', 'Wand of Orcus'])('%s can be held and attacks as a melee weapon', (name) => {
		expect(equipSlotOf(refs.find((ref) => ref.name === name)!)).toBe('held')
		const [attack] = computeWeaponAttacks(hero, buildHeldWeapons([attuned(name, { equipped: 'held' })], refs), [])
		expect(attack).toMatchObject({ kind: 'melee' })
	})
	it('a custom copy keeps the steady effects and drops the conditional bonus', () => {
		expect(customItemFromRef(refs.find((ref) => ref.name === 'Rod of Alertness')!).bonuses).toBeUndefined()
		expect(customItemFromRef(refs.find((ref) => ref.name === 'Cloak of the Manta Ray')!).swimSpeed).toBe(60)
	})
	it('every item copies into a readable custom item, and a weapon keeps its properties, range and ammunition (D509)', () => {
		const weaponFields = (ref: ItemRef) => ({ properties: [...(ref.propertyFull ?? [])].sort(), range: ref.range, ammoType: ref.ammoType, dmg1: ref.dmg1, dmg2: ref.dmg2 })
		for (const ref of refs) {
			const copy = customItemFromRef(ref)
			expect(describeCustomItemProblem(copy), ref.name).toBeNull()
			if (isWeapon(ref)) expect(weaponFields(customItemRef(copy, 'Custom')), ref.name).toEqual(weaponFields(ref))
		}
	})
	it('a copied Rapier attacks with the higher of Strength and Dexterity', () => {
		const custom = customItemFromRef(refs.find((ref) => ref.name === 'Rapier' && ref.source === 'XPHB')!)
		const [attack] = computeWeaponAttacks(hero, buildHeldWeapons([row('Rapier', { source: 'Custom', custom, equipped: 'held' })], refs), [])
		expect(attack.abilityChoice?.options).toEqual(['strength', 'dexterity'])
	})
	it('Nimble Lancer makes the Lance Versatile for a Steel Hawk of level 3, and nobody else (D509)', () => {
		const hawk = (level: number) => ({ classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: 'Steel Hawk', level }] })
		const lance = refs.find((ref) => ref.name === 'Lance')!
		// The dice are the feature's own words; the record must still say them.
		expect(readFileSync('data/subclass-features.json', 'utf8')).toMatch(/Lances have the \S*\s?versatile/i)
		expect(itemRefsFor(hawk(2), refs)).toBe(refs)
		const changed = itemRefsFor(hawk(3), refs).find((ref) => ref.name === 'Lance')!
		expect(changed).toMatchObject({ dmg1: '1d8', dmg2: '1d12' })
		expect([handsRequiredOf(lance, undefined), handsRequiredOf(changed, undefined), handsRequiredOf(changed, 'two-handed')]).toEqual([2, 1, 2])
		const [attack] = computeWeaponAttacks(hero, buildHeldWeapons([row('Lance', { equipped: 'held' })], itemRefsFor(hawk(3), refs)), [])
		expect(attack.damage.status === 'known' && attack.damage.value.dice).toBe('1d8')
		expect(attack.notes.join()).toContain('Nimble Lancer')
	})
})
