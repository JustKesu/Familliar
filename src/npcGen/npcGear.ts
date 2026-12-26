import type { Ability } from '../abilities/abilityScores'
import { computeProficiencies, extractFeatProficiencyEntries } from '../calculation/proficiencies'
import { loadDataFile } from '../dataLoader/dataLoader'
import { loadNpcStats } from '../encounters/npcStats'
import { plainName } from '../encounters/trackedUses'
import { featInstances, type FeatRef } from '../featAsi/featInstances'
import { toggleEquip } from '../inventory/equipActions'
import { BRACERS_OF_DEFENSE } from '../sheet/itemFlatBonusData'
import {
	armourCategoryOf,
	buildInventoryResolver,
	handsRequiredOf,
	isConsumable,
	isMagicItem,
	isShield,
	isWeapon,
	itemMagicBonusOf,
	loadItemRefs,
	type ItemRef,
} from '../inventory/inventoryData'
import type { Character, CharacterInventoryItem } from '../storage/character'
import { isProficientWithWeapon, weaponProficiencyGrantsFor } from '../weapons/weaponProficiency'
import type { NamePicker } from './namePicker'

export const NPC_ITEM_RARITIES = ['very rare', 'rare', 'uncommon', 'common'] as const
export type NpcItemRarity = (typeof NPC_ITEM_RARITIES)[number]

/** D467: XPHB "Starting Equipment at Higher Levels"; levels 1-4 get one Common item, though the book gives none at level 1. */
export function npcItemCounts(level: number): Record<NpcItemRarity, number> {
	if (level >= 17) return { 'very rare': 1, rare: 3, uncommon: 4, common: 2 }
	if (level >= 11) return { 'very rare': 0, rare: 1, uncommon: 3, common: 2 }
	if (level >= 5) return { 'very rare': 0, rare: 0, uncommon: 1, common: 1 }
	return { 'very rare': 0, rare: 0, uncommon: 0, common: 1 }
}

/** D471: the same table as the book has it. */
export const playerItemCounts = (level: number): Record<NpcItemRarity, number> => (level === 1 ? { 'very rare': 0, rare: 0, uncommon: 0, common: 0 } : npcItemCounts(level))

/** D471, in copper: the table's gold on top of the normal equipment, its 1d10 taken as the average, like the hit dice. */
export function startingCopperAtLevel(level: number): number {
	if (level >= 17) return (20_000 + 5.5 * 250) * 100
	if (level >= 11) return (5_000 + 5.5 * 250) * 100
	if (level >= 5) return (500 + 5.5 * 25) * 100
	return 0
}

const ITEM_DEFAULTS = [
	'Ring of Regeneration',
	'Ring of Protection',
	'Cloak of Displacement',
	'Bracers of Defense',
	'Cloak of Protection',
	'Boots of Speed',
	'Winged Boots',
	'Bag of Holding',
	'Boots of Elvenkind',
	'Goggles of Night',
	'Broom of Flying',
	'Potion of Healing',
	'Cloak of Billowing',
	'Clockwork Amulet',
]

const WARRIOR_DEFAULTS = ['+3 Weapon', '+2 Weapon', '+2 Armor', '+1 Weapon', '+1 Shield']

const MAX_ATTUNED = 3

/** The data has no "+1 Weapon" record; the sheet keeps such a bonus on the row (`magicBonus`), so the pick lands on the weapon, suit or shield in use. */
const ENCHANTED = [
	{ name: '+1 Weapon', rarity: 'uncommon', kind: 'weapon', bonus: 1 },
	{ name: '+2 Weapon', rarity: 'rare', kind: 'weapon', bonus: 2 },
	{ name: '+3 Weapon', rarity: 'very rare', kind: 'weapon', bonus: 3 },
	{ name: '+1 Armor', rarity: 'rare', kind: 'armour', bonus: 1 },
	{ name: '+2 Armor', rarity: 'very rare', kind: 'armour', bonus: 2 },
	{ name: '+1 Shield', rarity: 'uncommon', kind: 'shield', bonus: 1 },
	{ name: '+2 Shield', rarity: 'rare', kind: 'shield', bonus: 2 },
	{ name: '+3 Shield', rarity: 'very rare', kind: 'shield', bonus: 3 },
] as const
export type NpcEnchantment = (typeof ENCHANTED)[number]

const kindOf = (item: ItemRef): NpcEnchantment['kind'] | null =>
	armourCategoryOf(item) !== null ? 'armour' : isShield(item) ? 'shield' : isWeapon(item) && !isConsumable(item) ? 'weapon' : null

/** What "+1 Weapon" is called for a row that has the bonus, so a change can ask for the same one again. */
export async function heldEnchantments(character: Character): Promise<string[]> {
	const resolve = buildInventoryResolver(await loadItemRefs())
	return (character.inventory ?? []).flatMap((row) => {
		const item = row.magicBonus ? resolve(row).ref : undefined
		const name = item && ENCHANTED.find((entry) => entry.kind === kindOf(item) && entry.bonus === row.magicBonus)?.name
		return name ? [name] : []
	})
}

const CASTERS = ['Artificer', 'Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger', 'Sorcerer', 'Warlock', 'Wizard']
const WARRIORS = ['Barbarian', 'Fighter', 'Paladin', 'Ranger', 'Rogue']
const CLASS_NAMES = [...CASTERS, 'Barbarian', 'Fighter', 'Monk', 'Rogue']

interface GearRules {
	canUse: (item: ItemRef) => boolean
	refs: ItemRef[]
}

async function loadGearRules(character: Character, originFeat: FeatRef | null): Promise<GearRules> {
	const [refs, classes, feats] = await Promise.all([loadItemRefs(), loadDataFile('data/classes.json'), loadDataFile('data/feats.json')])
	const entries = extractFeatProficiencyEntries(feats)
	const armour = new Set(computeProficiencies(character, classes, featInstances(character, originFeat), entries).armor.map((item) => item.key))
	const weapons = weaponProficiencyGrantsFor(character, classes, entries, originFeat)
	return {
		refs,
		canUse(item) {
			const suit = armourCategoryOf(item)
			if (suit) return armour.has(suit)
			if (isShield(item)) return armour.has('shield')
			return !isWeapon(item) || isProficientWithWeapon(item, weapons)
		},
	}
}

/** Only a class named in the sentence is read; any other condition ("by a creature of good alignment") is shown to the AI, never judged here. */
function namesOtherClass(condition: string, className: string): boolean {
	const named = CLASS_NAMES.filter((name) => new RegExp(`\\b${name}\\b`, 'i').test(condition))
	return named.length > 0 && !named.includes(className)
}

/** The items the AI is offered carry the condition in the name, so the pick is matched on both forms. */
const offerText = (item: { name: string; attunementCondition?: string }): string => (item.attunementCondition ? `${item.name} (attunement ${plainName(item.attunementCondition)})` : item.name)

interface MagicPick {
	name: string
	rarity?: string
	requiresAttunement?: boolean
	attunementCondition?: string
	item?: ItemRef
	enchantment?: NpcEnchantment
}

export async function pickNpcMagicItems(
	character: Character,
	originFeat: FeatRef | null,
	picker: NamePicker,
	counts: Record<NpcItemRarity, number>,
): Promise<{ items: ItemRef[]; enchantments: NpcEnchantment[] }> {
	const { refs, canUse } = await loadGearRules(character, originFeat)
	const className = character.classes[0]!.className
	const resolve = buildInventoryResolver(refs)
	const carriedKinds = new Set(
		(character.inventory ?? []).flatMap((row) => {
			const item = resolve(row).ref
			return item && !row.magicBonus && canUse(item) ? [kindOf(item)] : []
		}),
	)
	const legal: MagicPick[] = [
		...ENCHANTED.filter((entry) => carriedKinds.has(entry.kind)).map((enchantment) => ({ name: enchantment.name, rarity: enchantment.rarity, enchantment })),
		...refs
			.filter((item) => isMagicItem(item) && canUse(item) && !(item.attunementCondition && namesOtherClass(item.attunementCondition, className)))
			.map((item) => ({ name: item.name, rarity: item.rarity, requiresAttunement: item.requiresAttunement, attunementCondition: item.attunementCondition, item })),
	]
	const kind = (pick: MagicPick) => pick.enchantment?.kind ?? (pick.item ? kindOf(pick.item) : null)
	const defaults = (WARRIORS.includes(className) ? [...WARRIOR_DEFAULTS, ...ITEM_DEFAULTS] : ITEM_DEFAULTS).filter(
		(name) => name !== BRACERS_OF_DEFENSE || !(carriedKinds.has('armour') || carriedKinds.has('shield')),
	)
	const picked: MagicPick[] = []
	for (const rarity of NPC_ITEM_RARITIES) {
		const pool = legal.filter((pick) => pick.rarity === rarity)
		picker.offer(`Magic items (${rarity})`, pool.map(offerText), counts[rarity])
		for (const pick of picker.ranked(pool, defaults)) {
			if (picked.filter((other) => other.rarity === rarity).length >= counts[rarity]) break
			if (picked.some((other) => other.name === pick.name)) continue
			if (pick.requiresAttunement && picked.filter((other) => other.requiresAttunement).length >= MAX_ATTUNED) continue
			if (!picker.wants(pick) && pick.attunementCondition) continue
			// One suit and one shield are all a body can wear, and one bonus is all a weapon takes.
			if (kind(pick) === 'armour' || kind(pick) === 'shield' || pick.enchantment) {
				if (picked.some((other) => kind(other) === kind(pick) && (kind(pick) !== 'weapon' || other.enchantment))) continue
			}
			picker.use(pick)
			picked.push(pick)
		}
	}
	return { items: picked.flatMap((pick) => pick.item ?? []), enchantments: picked.flatMap((pick) => pick.enchantment ?? []) }
}

export type HandBonus = Pick<CharacterInventoryItem, 'name' | 'source' | 'quantity' | 'magicBonus'>

const rowKey = (row: { name: string; source: string }): string => `${row.name}|${row.source}`

/** Bonuses typed on the sheet: a rebuild has the item, but not with this bonus. */
export function handBonuses(inventory: readonly CharacterInventoryItem[], rebuilt: readonly CharacterInventoryItem[]): HandBonus[] {
	const same = (row: CharacterInventoryItem) => rebuilt.filter((other) => !row.custom && rowKey(other) === rowKey(row))
	return inventory
		.filter((row) => row.magicBonus && same(row).length > 0 && !same(row).some((other) => other.magicBonus === row.magicBonus))
		.map(({ name, source, quantity, magicBonus }) => ({ name, source, quantity, magicBonus }))
}

/** `left` = bonuses whose item is not among the rows; they still are items the character owns. */
export function withHandBonuses(rows: readonly CharacterInventoryItem[], bonuses: readonly HandBonus[]): { rows: CharacterInventoryItem[]; left: HandBonus[] } {
	let next = [...rows]
	const left: HandBonus[] = []
	for (const bonus of bonuses) {
		const at = next.findIndex((row) => rowKey(row) === rowKey(bonus) && row.magicBonus === undefined)
		if (at === -1) {
			left.push(bonus)
			continue
		}
		const row = next[at]!
		const spare = row.quantity - bonus.quantity
		next = [...next.slice(0, at), { ...row, ...bonus }, ...(spare > 0 ? [{ ...row, quantity: spare }] : []), ...next.slice(at + 1)]
	}
	return { rows: next, left }
}

/** Puts each bonus on the row in use, or on the best other row of its kind; an item with magic of its own keeps only that. */
export async function enchantGear(inventory: CharacterInventoryItem[], enchantments: readonly NpcEnchantment[]): Promise<CharacterInventoryItem[]> {
	const resolve = buildInventoryResolver(await loadItemRefs())
	let rows = inventory
	for (const { kind, bonus } of enchantments) {
		const plain = rows.flatMap((row, index) => {
			const item = resolve(row).ref
			return item && !rows[index]!.magicBonus && !isMagicItem(item) && kindOf(item) === kind ? [index] : []
		})
		const target = plain.find((index) => rows[index]!.equipped) ?? plain[0]
		if (target === undefined) continue
		const { quantity, ...row } = rows[target]!
		const { equipped: _equipped, ...spare } = row
		rows = rows.flatMap((other, index) => (index !== target ? [other] : [{ ...row, quantity: 1, magicBonus: bonus }, ...(quantity > 1 ? [{ ...spare, quantity: quantity - 1 }] : [])]))
	}
	return rows
}

const averageDamage = (dice: string | undefined): number => {
	const match = /^(\d+)d(\d+)/.exec(dice ?? '')
	return match ? (Number(match[1]) * (Number(match[2]) + 1)) / 2 : Number(dice ?? 0) || 0
}

function weaponScore(item: ItemRef, modifiers: Record<Ability, number>): number {
	const finesse = item.propertyFull?.includes('Finesse') ?? false
	const ranged = item.typeCode === 'R'
	const ability = finesse ? Math.max(modifiers.strength, modifiers.dexterity) : ranged ? modifiers.dexterity : modifiers.strength
	return ability * 2 + averageDamage(item.dmg1) + (itemMagicBonusOf(item) ?? 0) * 2 + (isMagicItem(item) ? 1.5 : 0)
}

function equipped(inventory: CharacterInventoryItem[], item: ItemRef, resolve: ReturnType<typeof buildInventoryResolver>): CharacterInventoryItem[] {
	const index = inventory.findIndex((row) => row.name === item.name && row.source === item.source && !row.equipped)
	return index === -1 ? inventory : (toggleEquip(inventory, index, resolve)?.inventory ?? inventory)
}

/** Attunes, then puts on the armour, shield and weapon the sheet's own AC and the weapon's own dice rate best. */
export async function equipNpc(character: Character, originFeat: FeatRef | null, modifiers: Record<Ability, number>): Promise<CharacterInventoryItem[]> {
	const { refs, canUse } = await loadGearRules(character, originFeat)
	const resolve = buildInventoryResolver(refs)
	const className = character.classes[0]!.className
	// Items the DM attuned by hand come last in the list but keep their place under the limit.
	let attuned = (character.inventory ?? []).filter((row) => row.attuned).length
	const base = (character.inventory ?? []).map((row): CharacterInventoryItem => {
		const { equipped: _equipped, ...carried } = row
		const item = resolve(row).ref
		if (row.attuned || !item?.requiresAttunement || attuned >= MAX_ATTUNED) return carried
		attuned++
		return { ...carried, attuned: true }
	})
	const carried = base.flatMap((row) => {
		const item = resolve(row).ref
		return item && canUse(item) ? [item] : []
	})

	// XPHB Martial Arts and Unarmored Movement end with armour or a shield.
	const armoured = className !== 'Monk'
	const suits = armoured ? carried.filter((item) => armourCategoryOf(item) !== null && !(item.strength && modifiers.strength < Math.floor((Number(item.strength) - 10) / 2))) : []
	let dressed = base
	let bestAc = (await loadNpcStats({ ...character, inventory: base })).ac ?? 0
	for (const suit of suits) {
		const trial = equipped(base, suit, resolve)
		const ac = (await loadNpcStats({ ...character, inventory: trial })).ac ?? 0
		if (ac > bestAc) {
			bestAc = ac
			dressed = trial
		}
	}

	const weapons = carried.filter((item) => isWeapon(item) && !isConsumable(item)).sort((a, b) => weaponScore(b, modifiers) - weaponScore(a, modifiers))
	const shield = armoured ? carried.filter(isShield).sort((a, b) => (itemMagicBonusOf(b) ?? 0) - (itemMagicBonusOf(a) ?? 0))[0] : undefined
	const weapon = shield && !(weapons[0] && isMagicItem(weapons[0])) ? (weapons.find((item) => handsRequiredOf(item, undefined) === 1) ?? weapons[0]) : weapons[0]
	if (weapon) dressed = equipped(dressed, weapon, resolve)
	if (shield && (!weapon || handsRequiredOf(weapon, undefined) === 1)) dressed = equipped(dressed, shield, resolve)
	return dressed
}
