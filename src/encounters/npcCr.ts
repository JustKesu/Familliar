import { ABILITIES } from '../abilities/abilityScores'
import { ABILITY_ABBREVIATIONS } from '../calculation/abilityAbbreviations'
import { armorModelWeapon } from '../armorer/armorModel'
import { totalCharacterLevel } from '../calculation/characterLevel'
import { hasSubclass } from '../calculation/featureGrants'
import { flatBonusesByTarget } from '../calculation/itemFlatBonuses'
import { computeAbilitySpellcasting, computeFeatSpellcasting, computeSpeciesSpellcasting, computeSpellcasting } from '../calculation/spellcasting'
import { characterSpellSlotMaxima } from '../calculation/spellSlots'
import { extraAttacksWith, subclassSpellAttacks, subclassSpellAttackUses, subclassWeapons } from '../calculation/subclassWeapons'
import { averageOf, computeAttacksPerAction, computeWeaponAttacks, unarmedStrikeOptions, type AttackDamage } from '../calculation/weaponAttacks'
import { loadDataFile } from '../dataLoader/dataLoader'
import { heldInvocations } from '../featAsi/featInstances'
import { itemSpellGrants } from '../inventory/customItemGrants'
import { loadItemRefs } from '../inventory/inventoryData'
import { itemRefsFor } from '../inventory/nimbleLancer'
import { loadCombinedSpellParts } from '../sheet/combinedSpells'
import { buildEquippedGear } from '../sheet/armourClassData'
import { buildItemAbilityGrants } from '../sheet/itemAbilityScoreData'
import { buildBracersOfArcheryBonus, buildItemFlatBonusGrants, buildUnarmedItemBonus } from '../sheet/itemFlatBonusData'
import { itemSpellActionRows, itemSpells as buildItemSpells } from '../sheet/itemSpellRows'
import { pactWeaponInvocations } from '../sheet/pactWeapon'
import { attacksWithWeapon, casterFor, hasAgonizingBlast, spellActionData, spellActionRows, toCaster, type SpellActionData } from '../sheet/spellActionRowData'
import { SHILLELAGH, shillelaghWeapons } from '../sheet/shillelagh'
import { spellEntryKey } from '../sheet/SpellList'
import { loadFeatEffectEntries, loadSpellcastingAbilityClassData } from '../sheet/sheetData'
import { isTrueStrikeKey, TRUE_STRIKE, trueStrikeWeapons, type WeaponSpellSource } from '../sheet/trueStrike'
import { buildHeldWeapons, loadWeaponAttackData } from '../sheet/weaponAttackData'
import { hitCountAtSlot } from '../spells/spellAtSlot'
import { loadClassSpellList } from '../spells/classSpellListData'
import { findSpellDetail } from '../spells/spellDetailData'
import { loadSpellSlotsClassData } from '../spells/spellSlotsClassData'
import type { Character } from '../storage/character'
import { crForLevel } from './npcLevel'
import { loadNpcStats } from './npcStats'

/** One row of DMG 2014 "Monster Statistics by Challenge Rating" (data/cr-statistics.json, D439). */
export interface CrStatRow {
	cr: string
	crNumber: number
	ac: number
	hpMin: number
	hpMax: number
	attackBonus: number
	dprMin: number
	dprMax: number
	saveDc: number
}

/** The strongest option's damage per round and what it rolls against: an attack bonus, or a save DC for a save cantrip. */
export interface NpcOffence {
	dpr: number
	bonus: number
	kind: 'attack' | 'save'
}

/** D476: one turn that spends a spell slot. */
export interface SpellTurn extends NpcOffence {
	area: boolean
}

export interface CrEstimate {
	cr: string
	defence: string
	offence: string
}

const FIELDS = ['crNumber', 'ac', 'hpMin', 'hpMax', 'attackBonus', 'dprMin', 'dprMax', 'saveDc'] as const

export function extractCrStatistics(parsed: unknown): CrStatRow[] {
	if (!Array.isArray(parsed)) throw new Error('cr-statistics.json: expected an array.')
	return parsed.filter(
		(row): row is CrStatRow => typeof row === 'object' && row !== null && typeof (row as CrStatRow).cr === 'string' && FIELDS.every((field) => typeof (row as Record<string, unknown>)[field] === 'number'),
	)
}

export async function loadCrStatistics(): Promise<CrStatRow[]> {
	return extractCrStatistics(await loadDataFile('data/cr-statistics.json'))
}

/** The last row whose minimum the value reaches: a fractional DPR between two rows counts in the lower one, anything below the table in the first. */
function rowFor(rows: CrStatRow[], value: number, min: (row: CrStatRow) => number): number {
	let index = 0
	rows.forEach((row, i) => {
		if (min(row) <= value) index = i
	})
	return index
}

/** DMG 2014: one CR step per full 2 points above or below the row's value, clamped to the table. */
function adjusted(rows: CrStatRow[], index: number, difference: number): number {
	return Math.min(rows.length - 1, Math.max(0, index + Math.trunc(difference / 2)))
}

export function estimateCr(rows: CrStatRow[], maxHp: number | null, ac: number | null, offence: NpcOffence | null): CrEstimate | null {
	if (rows.length === 0 || maxHp === null || ac === null || offence === null) return null
	const hpRow = rowFor(rows, maxHp, (row) => row.hpMin)
	const defence = rows[adjusted(rows, hpRow, ac - rows[hpRow]!.ac)]!
	const dprRow = rowFor(rows, offence.dpr, (row) => row.dprMin)
	const target = offence.kind === 'save' ? rows[dprRow]!.saveDc : rows[dprRow]!.attackBonus
	const attack = rows[adjusted(rows, dprRow, offence.bonus - target)]!
	const average = (defence.crNumber + attack.crNumber) / 2
	// Equally near two CRs rounds up.
	const nearest = rows.reduce((best, row) => (Math.abs(row.crNumber - average) <= Math.abs(best.crNumber - average) ? row : best))
	return { cr: nearest.cr, defence: defence.cr, offence: attack.cr }
}

/** D475: the sheet method misses leveled spells and features, so the level sets the lowest CR. */
export interface NpcCrEstimate extends CrEstimate {
	level: number
	sheetCr: string
	levelCr: string
}

export const crTitle = (estimate: NpcCrEstimate): string =>
	`Estimate, the higher of two: level ${estimate.level} counts as CR ${estimate.levelCr}; the sheet gives CR ${estimate.sheetCr} (DMG 2014 method: defence CR ${estimate.defence}, offence CR ${estimate.offence}, without spells of level 1+ and other features).`

export function withLevelCr(rows: CrStatRow[], estimate: CrEstimate, level: number): NpcCrEstimate {
	const levelCr = crForLevel(level)
	const numberOf = (cr: string) => rows.find((row) => row.cr === cr)?.crNumber ?? 0
	return { ...estimate, cr: numberOf(levelCr) > numberOf(estimate.cr) ? levelCr : estimate.cr, level, sheetCr: estimate.cr, levelCr }
}

function weaponAverage(damage: AttackDamage): number {
	return damage.dice === null ? Math.max(0, 1 + damage.modifier) : averageOf(damage.dice) + damage.modifier
}

/** Hand list: "takes 2d10 Bludgeoning damage and 4d6 Cold damage", one hit that deals every roll at once (DATA.md). */
const ALL_ROLLS_IN_ONE_HIT = ['Destructive Wave', 'Flame Strike', 'Ice Storm', "Jallarzi's Storm of Radiance", 'Meteor Swarm']

/** D527, hand list: features that let an action cantrip take the place of one attack of the Attack action; the text exists only as prose (DATA.md). */
const CANTRIP_FOR_ATTACK = [
	{ className: 'Bard', subclass: 'College of Valor', level: 6, wizardOnly: false },
	{ className: 'Fighter', subclass: 'Eldritch Knight', level: 7, wizardOnly: true },
	{ className: 'Wizard', subclass: 'Bladesinger', level: 6, wizardOnly: true },
]

/** One attack line as the Attack action uses it: `count` attacks of `hit` average damage. */
interface AttackActionLine {
	hit: number
	count: number
	bonus: number
}

/** The turn has one roll in the estimate, so it takes the one of the part that deals more. */
function withCantrip(line: AttackActionLine, cantrip: NpcOffence): NpcOffence {
	const attacks = line.hit * (line.count - 1)
	return { ...(cantrip.dpr > attacks ? cantrip : { bonus: line.bonus, kind: 'attack' as const }), dpr: attacks + cantrip.dpr }
}

/** "2d10 Fire damage", "1d10 + 3 Force"; "+ mod" (no known modifier) counts the dice only. */
function cantripAverage(spell: SpellActionData): number | null {
	const match = /^(\d+)d(\d+)(?:\s*([+−])\s*(\d+))?/.exec(spell.damage[0] ?? '')
	if (!match) return null
	const flat = match[4] === undefined ? 0 : (match[3] === '−' ? -1 : 1) * Number(match[4])
	const beams = Number(/^(\d+) beams$/.exec(spell.notes ?? '')?.[1] ?? 1)
	return (averageOf(`${match[1]}d${match[2]}`) + flat) * beams
}

/** The average of a leveled spell's dice line: "10d6 + 40", "1d8 + 2×1d6"; null = a term the app cannot read. */
export function diceLineAverage(line: string): number | null {
	let total = 0
	for (const [index, term] of line.split(/\s+(?=[+−]\s)/).entries()) {
		const match = /^([+−])?\s*(?:(\d+)×)?(?:(\d+)d(\d+)|(\d+))$/.exec(term.trim())
		// "+ mod" is an unknown modifier: the dice still count.
		if (!match && index > 0 && /mod$/.test(term)) continue
		if (!match) return null
		const value = match[5] !== undefined ? Number(match[5]) : averageOf(`${match[3]}d${match[4]}`)
		total += (match[1] === '−' ? -1 : 1) * Number(match[2] ?? 1) * value
	}
	return total
}

/** D439: the attack lines and cantrip rows from the same calls CharacterSheet makes; spells of level 1+ are left out. */
export async function loadNpcOffence(character: Character): Promise<NpcOffence | null> {
	return (await loadNpcTurns(character)).atWill
}

/** `atWill` = the turn it can repeat forever; `spells` = the strongest spell for each of its slots, in no order. */
export async function loadNpcTurns(character: Character): Promise<{ atWill: NpcOffence | null; spells: SpellTurn[] }> {
	const [itemRefs, feats, weaponData, spellcastingData, spells, slotData] = await Promise.all([
		loadItemRefs().then((refs) => itemRefsFor(character, refs)),
		loadFeatEffectEntries(),
		loadWeaponAttackData(character),
		loadSpellcastingAbilityClassData(),
		loadCombinedSpellParts(character),
		loadSpellSlotsClassData(),
	])
	const inventory = character.inventory ?? []
	const level = totalCharacterLevel(character.classes)
	const itemAbilityGrants = buildItemAbilityGrants(inventory, itemRefs)
	const bonuses = flatBonusesByTarget(buildItemFlatBonusGrants(inventory, itemRefs), level)
	const options: NpcOffence[] = []
	const attackActions: AttackActionLine[] = []
	const replacingCantrips: NpcOffence[] = []

	const known = <T>(result: { status: 'known'; value: T[] } | { status: 'unknown' }): T[] => (result.status === 'known' ? result.value : [])
	const classEntries = known(computeSpellcasting(character, spellcastingData, feats, bonuses.spellAttack, bonuses.spellSaveDc, itemAbilityGrants))
	const subclassEntries = spells.subclassInfos.flatMap((info) => {
		if (info.ability === null || classEntries.some((e) => e.className === info.className && e.classSource === info.classSource)) return []
		const ability = ABILITIES.find((a) => ABILITY_ABBREVIATIONS[a] === info.ability)!
		const own = computeAbilitySpellcasting(character, ability, feats, bonuses.spellAttack, bonuses.spellSaveDc, itemAbilityGrants)
		return own.status === 'known' ? [{ className: info.className, classSource: info.classSource, ...own.value }] : []
	})
	const agonizingBlast = hasAgonizingBlast(heldInvocations(character))
	const itemSpells = buildItemSpells(itemSpellGrants(character.inventory), spells.spellDetails, (ability) => {
		const own = computeAbilitySpellcasting(character, ability, feats, bonuses.spellAttack, bonuses.spellSaveDc, itemAbilityGrants)
		return own.status === 'known' ? toCaster(own.value) : { reason: own.reason }
	})
	const itemRows = itemSpellActionRows(itemSpells, level, agonizingBlast)
	const featEntries = known(computeFeatSpellcasting(character, spells.featSpells, feats, bonuses.spellAttack, bonuses.spellSaveDc, itemAbilityGrants))
	const speciesEntries = known(computeSpeciesSpellcasting(character, spells.raceSpells, feats, bonuses.spellAttack, bonuses.spellSaveDc, itemAbilityGrants))
	const rows = spellActionRows(
		spells.entries,
		spells.spellDetails,
		level,
		classEntries,
		featEntries,
		speciesEntries,
		itemRows,
		subclassEntries,
		agonizingBlast,
	)

	const gear = buildEquippedGear(inventory, itemRefs)
	const modelWeapon = armorModelWeapon(character, gear)
	const weaponsInHand = buildHeldWeapons(inventory, itemRefs)
	const pactInvocations = pactWeaponInvocations(character)
	const weaponSpellSources: WeaponSpellSource[] = [
		...spells.entries.flatMap((entry) => {
			const detail = entry.name === TRUE_STRIKE || entry.name === SHILLELAGH ? findSpellDetail(spells.spellDetails, entry.name, entry.source) : undefined
			return detail ? [{ detail, caster: casterFor(entry, classEntries, featEntries, speciesEntries, null, subclassEntries) }] : []
		}),
		...itemSpells.flatMap(({ detail, caster }) => (detail ? [{ detail, caster }] : [])),
	]
	const trueStrikeLines = trueStrikeWeapons(weaponsInHand, weaponData.grants, pactInvocations.improvedPactWeapon, weaponSpellSources, level)
	// D522: cast once as a Bonus Action, so the attacks of every later turn have its numbers.
	const shillelaghLines = shillelaghWeapons(weaponsInHand, weaponSpellSources, level)
	const held = [...(modelWeapon ? [modelWeapon] : []), ...subclassWeapons(character), ...weaponsInHand, ...shillelaghLines, ...trueStrikeLines]
	const attacks = computeWeaponAttacks(character, held, weaponData.grants, feats, weaponData.martialArtsDie, { attack: bonuses.weaponAttack, damage: bonuses.weaponDamage }, itemAbilityGrants, pactInvocations, buildBracersOfArcheryBonus(inventory, itemRefs), unarmedStrikeOptions(character, feats, weaponData.bardicDie, gear), buildUnarmedItemBonus(inventory, itemRefs), gear)
	const countOf = (result: ReturnType<typeof computeAttacksPerAction>): number => (result.status === 'known' ? result.value : 1)
	// D363: Thirsting/Devouring Blade cover the pact weapon only, so other weapons count without the invocations.
	const pactCount = countOf(computeAttacksPerAction(weaponData.featureNames, heldInvocations(character).map((pick) => pick.name)))
	const count = countOf(computeAttacksPerAction(weaponData.featureNames))
	const pactKeys = new Set(held.filter((row) => row.pactWeapon).map((row) => row.key))
	const replacing = CANTRIP_FOR_ATTACK.filter((row) => hasSubclass(character, row.className, row.subclass, row.level))
	const wizardList = replacing.length > 0 && replacing.every((row) => row.wizardOnly) ? await loadClassSpellList('Wizard', 'XPHB') : null
	/** The character's own cantrips only: a spell cast from an item is not one of "your cantrips". */
	const replacingEntries = replacing.length === 0 ? [] : spells.entries.filter((entry) => {
		const detail = findSpellDetail(spells.spellDetails, entry.name, entry.source)
		return detail?.level === 0 && detail.time[0]?.unit === 'action' && (wizardList === null || wizardList.some((spell) => spell.name === detail.name && spell.source === detail.source))
	})
	const replacingKeys = new Set(replacingEntries.map(spellEntryKey))
	const trueStrikeReplaces = replacingEntries.some((entry) => entry.name === TRUE_STRIKE)
	const addAttackAction = (line: AttackActionLine) => {
		attackActions.push(line)
		options.push({ dpr: line.hit * line.count, bonus: line.bonus, kind: 'attack' })
	}
	const addCantrip = (cantrip: NpcOffence, replaces: boolean) => {
		options.push(cantrip)
		if (replaces) replacingCantrips.push(cantrip)
	}
	for (const attack of attacks) {
		if (attack.toHit.status !== 'known' || attack.damage.status !== 'known') continue
		if (isTrueStrikeKey(attack.key)) {
			// D520: one attack per casting, with the spell's own extra dice.
			const extraDice = held.find((row) => row.key === attack.key)?.spell?.extraDice
			addCantrip({ dpr: weaponAverage(attack.damage.value) + (extraDice ? averageOf(extraDice) : 0), bonus: attack.toHit.value, kind: 'attack' }, trueStrikeReplaces)
			continue
		}
		addAttackAction({ hit: weaponAverage(attack.damage.value), count: (pactKeys.has(attack.key) ? pactCount : count) + extraAttacksWith(attack.key), bonus: attack.toHit.value })
	}

	// D519: the same attack lines the sheet adds (D504); a Bonus Action one comes on top of a turn, so it is no turn of its own.
	for (const attack of subclassSpellAttacks(character, weaponData.martialArtsDie, feats, bonuses.spellAttack, itemAbilityGrants)) {
		const uses = subclassSpellAttackUses(attack.key)
		if (uses === 'bonus' || attack.toHit.status !== 'known' || attack.damage.status !== 'known') continue
		const hit = weaponAverage(attack.damage.value)
		if (uses === 'attack') addAttackAction({ hit, count, bonus: attack.toHit.value })
		else options.push({ dpr: hit, bonus: attack.toHit.value, kind: 'attack' })
	}

	const heldKeys = new Set([...weaponsInHand, ...shillelaghLines].map((row) => row.key))
	/** The one hit Booming Blade and Green-Flame Blade make, with the best melee weapon in hand. */
	const heldMelee = attacks.reduce<NpcOffence | null>((best, attack) => {
		if (attack.kind !== 'melee' || !heldKeys.has(attack.key) || attack.toHit.status !== 'known' || attack.damage.status !== 'known') return best
		const dpr = weaponAverage(attack.damage.value)
		return best === null || dpr > best.dpr ? { dpr, bonus: attack.toHit.value, kind: 'attack' } : best
	}, null)
	for (const spell of rows) {
		if (spell.level !== 0 || spell.unresolved) continue
		const replaces = replacingKeys.has(spell.key)
		if (attacksWithWeapon(spell)) {
			const onHit = diceLineAverage(/^(.+) \w+ damage on hit$/.exec(spell.damage.find((line) => line.endsWith(' damage on hit')) ?? '')?.[1] ?? '')
			if (onHit !== null && heldMelee) addCantrip({ ...heldMelee, dpr: heldMelee.dpr + onHit }, replaces)
			continue
		}
		const average = cantripAverage(spell)
		if (average === null) continue
		if (spell.attack) addCantrip({ dpr: average, bonus: spell.attack.bonus, kind: 'attack' }, replaces)
		else if (spell.save) addCantrip({ dpr: average, bonus: spell.save.dc, kind: 'save' }, replaces)
	}
	for (const line of attackActions) {
		if (line.count > 1) options.push(...replacingCantrips.map((cantrip) => withCantrip(line, cantrip)))
	}

	const atWill = options.reduce<NpcOffence | null>((best, option) => (best === null || option.dpr > best.dpr ? option : best), null)

	/** Several dice lines can be alternatives or later turns, so only the largest one counts, unless one hit rolls them all (D486). */
	const strongestAt = (slotLevel: number): SpellTurn | null => {
		let best: SpellTurn | null = null
		for (const entry of spells.entries) {
			const detail = findSpellDetail(spells.spellDetails, entry.name, entry.source)
			if (!detail || detail.level === 0 || detail.level > slotLevel || detail.time[0]?.unit !== 'action') continue
			const row = spellActionData(spellEntryKey(entry), entry.name, detail, () => casterFor(entry, classEntries, featEntries, speciesEntries, null, subclassEntries), level, slotLevel)
			const roll = row?.attack ? { bonus: row.attack.bonus, kind: 'attack' as const } : row?.save ? { bonus: row.save.dc, kind: 'save' as const } : null
			if (!row || !roll) continue
			const averages = row.damage.map((line) => diceLineAverage(line) ?? 0)
			const dpr = ALL_ROLLS_IN_ONE_HIT.includes(entry.name) ? averages.reduce((sum, average) => sum + average, 0) : Math.max(0, ...averages) * hitCountAtSlot(detail, slotLevel)
			const area = (detail.areaTags ?? []).some((tag) => tag !== 'ST' && tag !== 'MT')
			if (dpr > 0 && (best === null || dpr * (area ? 2 : 1) > best.dpr * (best.area ? 2 : 1))) best = { dpr, ...roll, area }
		}
		return best
	}
	const slots = characterSpellSlotMaxima(character, slotData)
	const pools = slots.status === 'known' ? [...slots.value.ordinary.map((count, index) => ({ count, slotLevel: index + 1 })), { count: slots.value.pact, slotLevel: slots.value.pactSlotLevel }] : []
	const spellTurns = pools.flatMap(({ count, slotLevel }) => {
		const turn = count > 0 ? strongestAt(slotLevel) : null
		return turn ? Array.from({ length: count }, () => turn) : []
	})
	return { atWill, spells: spellTurns }
}

/** null when the sheet cannot give max HP, AC or any damage option, or a data file fails to load. */
export async function loadNpcCr(character: Character): Promise<NpcCrEstimate | null> {
	try {
		const [rows, stats, offence] = await Promise.all([loadCrStatistics(), loadNpcStats(character), loadNpcOffence(character)])
		const estimate = estimateCr(rows, stats.maxHp, stats.ac, offence)
		return estimate && withLevelCr(rows, estimate, totalCharacterLevel(character.classes))
	} catch {
		return null
	}
}
