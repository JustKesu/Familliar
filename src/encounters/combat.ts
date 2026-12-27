import { CONDITION_NAMES, EXHAUSTION, INCAPACITATING_CONDITIONS } from '../conditions/conditions'
import type { AbilityKey, Monster } from '../monsters/monsterData'
import type { EncounterGroup } from './encounterStore'
import { LEGENDARY_ACTIONS_KEY } from './trackedUses'

/** D434: Exhaustion is a plain chip here, without a level. */
export const COMBAT_CONDITIONS: readonly string[] = [...CONDITION_NAMES.slice(0, 3), EXHAUSTION, ...CONDITION_NAMES.slice(3)]

export const SAVE_ABILITIES: readonly AbilityKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha']

export type InitiativeEntry =
	| { kind: 'group'; groupId: string; initiative: number; bonus: number }
	| { kind: 'member'; groupId: string; memberId: string; initiative: number; bonus: number }
	/** D438: HP and conditions live on the NPC's character, not in the combat. */
	| { kind: 'npc'; npcId: string; initiative: number; bonus: number }
	/** null = no number entered; such a player acts last. */
	| { kind: 'player'; name: string; initiative: number | null }

export interface SaveResult {
	ability: AbilityKey
	total: number
	success: boolean
	/** D470: a failed save of a creature that may have Advantage (Magic Resistance, an NPC's own traits), rolled without it; present while its second d20 can still be rolled. */
	secondDie?: { dc: number; bonus: number }
}

export interface Combat {
	round: number
	/** Index into `order` of the entry whose turn it is. */
	turn: number
	order: InitiativeEntry[]
	hp: Record<string, number>
	conditions: Record<string, string[]>
	/** D485: rounds left per member or NPC id per condition; no number = no countdown. 0 only reminds, the DM removes the condition. */
	conditionRounds?: Record<string, Record<string, number>>
	adv: Record<string, boolean>
	saveResults: Record<string, SaveResult>
	/** D435: used count per member per tracked-use key; absent in combats saved before MON-5 = nothing used. */
	uses?: Record<string, Record<string, number>>
	lair?: Record<string, boolean>
	/** D468: creatures summoned during this fight; they end with it and never reach the setup. Checked in encounterStore. */
	summoned?: EncounterGroup[]
}

export type OnSuccess = 'half' | 'none'

export const rollD20 = (): number => 1 + Math.floor(Math.random() * 20)

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isWhole = (value: unknown, min: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min
const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value)
const isNonEmpty = (value: unknown): value is string => typeof value === 'string' && value !== ''

function isEntry(value: unknown): value is InitiativeEntry {
	if (!isRecord(value)) return false
	if (value.kind === 'player') return isNonEmpty(value.name) && (value.initiative === null || isInt(value.initiative))
	if (value.kind === 'npc') return isNonEmpty(value.npcId) && isInt(value.initiative) && isInt(value.bonus)
	if (!isNonEmpty(value.groupId) || !isInt(value.initiative) || !isInt(value.bonus)) return false
	return value.kind === 'group' || (value.kind === 'member' && isNonEmpty(value.memberId))
}

function recordOf<T>(value: unknown, check: (item: unknown) => item is T): value is Record<string, T> {
	return isRecord(value) && Object.values(value).every(check)
}

const isSaveResult = (value: unknown): value is SaveResult =>
	isRecord(value) && SAVE_ABILITIES.includes(value.ability as AbilityKey) && isInt(value.total) && typeof value.success === 'boolean' &&
	(value.secondDie === undefined || (isRecord(value.secondDie) && isInt(value.secondDie.dc) && isInt(value.secondDie.bonus)))

export function isCombat(value: unknown): value is Combat {
	return (
		isRecord(value) &&
		isWhole(value.round, 1) &&
		isWhole(value.turn, 0) &&
		Array.isArray(value.order) &&
		value.order.every(isEntry) &&
		(value.order.length === 0 || value.turn < value.order.length) &&
		recordOf(value.hp, (hp): hp is number => isWhole(hp, 0)) &&
		recordOf(value.conditions, (list): list is string[] => Array.isArray(list) && list.every((name) => typeof name === 'string')) &&
		recordOf(value.adv, (flag): flag is boolean => typeof flag === 'boolean') &&
		recordOf(value.saveResults, isSaveResult) &&
		(value.uses === undefined || recordOf(value.uses, (used): used is Record<string, number> => recordOf(used, (n): n is number => isWhole(n, 0)))) &&
		(value.conditionRounds === undefined || recordOf(value.conditionRounds, (rounds): rounds is Record<string, number> => recordOf(rounds, (n): n is number => isWhole(n, 0)))) &&
		(value.lair === undefined || recordOf(value.lair, (flag): flag is boolean => typeof flag === 'boolean'))
	)
}

export function entryKey(entry: InitiativeEntry): string {
	if (entry.kind === 'player') return `p:${entry.name}`
	if (entry.kind === 'npc') return `n:${entry.npcId}`
	return entry.kind === 'group' ? `g:${entry.groupId}` : `m:${entry.memberId}`
}

/** A group with one roll is one entry; otherwise one per member; an NPC is rolled like a monster (D438); players one each, number left blank. */
export function initiativeEntries(
	groups: EncounterGroup[],
	players: string[],
	bonusOf: (group: EncounterGroup) => number,
	roll: () => number = rollD20,
	npcs: { id: string; bonus: number; advantage?: boolean }[] = [],
	advantageOf: (group: EncounterGroup) => boolean = () => false,
): InitiativeEntry[] {
	const monsters = groups.flatMap((group): InitiativeEntry[] => {
		const bonus = bonusOf(group)
		const total = (): number => (advantageOf(group) ? Math.max(roll(), roll()) : roll()) + bonus
		if (group.oneInitiative && group.members.length > 1) return [{ kind: 'group', groupId: group.id, initiative: total(), bonus }]
		return group.members.map((member) => ({ kind: 'member', groupId: group.id, memberId: member.id, initiative: total(), bonus }))
	})
	const npcEntries = npcs.map((npc): InitiativeEntry => ({ kind: 'npc', npcId: npc.id, initiative: (npc.advantage ? Math.max(roll(), roll()) : roll()) + npc.bonus, bonus: npc.bonus }))
	return [...monsters, ...npcEntries, ...players.map((name): InitiativeEntry => ({ kind: 'player', name, initiative: null }))]
}

/** Higher total first; on a tie the higher bonus among monsters, a player before a monster (D434); a blank player goes last. */
export function sortInitiative(entries: InitiativeEntry[]): InitiativeEntry[] {
	const indexed = entries.map((entry, index) => ({ entry, index }))
	indexed.sort((a, b) => compareEntries(a.entry, b.entry) || a.index - b.index)
	return indexed.map(({ entry }) => entry)
}

/** Negative when `a` acts before `b`; 0 = a full tie. */
function compareEntries(a: InitiativeEntry, b: InitiativeEntry): number {
	const ia = a.initiative
	const ib = b.initiative
	if (ia === null || ib === null) return ia === ib ? 0 : ia === null ? 1 : -1
	if (ia !== ib) return ib - ia
	const pa = a.kind === 'player'
	const pb = b.kind === 'player'
	if (pa !== pb) return pa ? -1 : 1
	if (a.kind !== 'player' && b.kind !== 'player') return b.bonus - a.bonus
	return 0
}

/** A creature in the setup without a place in the order; `join` = a member of a one-roll group whose group already has an entry (D444). */
export type MissingEntry =
	| { kind: 'join'; groupId: string; memberIds: string[]; into: string }
	| { kind: 'group'; groupId: string }
	| { kind: 'member'; groupId: string; memberId: string }
	| { kind: 'npc'; npcId: string }
	| { kind: 'player'; name: string }

export const missingKey = (missing: MissingEntry): string =>
	missing.kind === 'player' ? `p:${missing.name}` : missing.kind === 'npc' ? `n:${missing.npcId}` : missing.kind === 'member' ? `m:${missing.memberId}` : `g:${missing.groupId}`

/** D444, D511: creatures and players added in the setup after the fight started. `npcIds` = NPCs that may join (deleted ones excluded by the caller). */
export function missingFromOrder(combat: Combat, groups: EncounterGroup[], npcIds: string[], players: string[] = []): MissingEntry[] {
	const covered = new Set(combat.order.flatMap((entry) => entryMemberIds(entry, groups)))
	const missing: MissingEntry[] = []
	for (const group of groups) {
		const absent = group.members.filter((member) => !covered.has(member.id))
		if (absent.length === 0) continue
		const own = combat.order.filter((entry) => entry.kind !== 'player' && entry.kind !== 'npc' && entry.groupId === group.id)
		// Several own entries (one roll switched on mid-fight) would double up after a join, so those members get entries of their own.
		if (group.oneInitiative && group.members.length > 1 && own.length <= 1) {
			const existing = own[0]
			missing.push(existing ?{ kind: 'join', groupId: group.id, memberIds: absent.map((m) => m.id), into: entryKey(existing) } : { kind: 'group', groupId: group.id })
		} else {
			for (const member of absent) missing.push({ kind: 'member', groupId: group.id, memberId: member.id })
		}
	}
	const inOrder = new Set(combat.order.map(entryKey))
	for (const npcId of npcIds) if (!inOrder.has(`n:${npcId}`)) missing.push({ kind: 'npc', npcId })
	for (const name of players) if (!inOrder.has(`p:${name}`)) missing.push({ kind: 'player', name })
	return missing
}

/** D511: whoever was taken out of the setup leaves the order too; if it was acting, the turn passes on. Summoned groups are not in the setup and stay. */
export function removeAbsent(combat: Combat, groups: EncounterGroup[], npcIds: string[], players: string[], npcDown?: (npcId: string) => boolean): Combat {
	const present = fightGroups(groups, combat)
	const absent = combat.order.filter((entry) => (entry.kind === 'player' ? !players.includes(entry.name) : entry.kind === 'npc' ? !npcIds.includes(entry.npcId) : entryMemberIds(entry, present).length === 0))
	// The acting one last, so the turn cannot land on another one that is leaving.
	const acting = combat.order[combat.turn]
	const ordered = [...absent.filter((entry) => entry !== acting), ...absent.filter((entry) => entry === acting)]
	return ordered.reduce((next, entry) => removeEntry(next, entryKey(entry), present, npcDown), combat)
}

/** Inserts by initiative; `initiative` null = a player with no number, who acts last; the acting creature and the round stay the same. A join turns the group's entry into one group entry in place. */
export function addToOrder(combat: Combat, missing: MissingEntry, initiative: number | null, bonus: number): Combat {
	if (missing.kind === 'join') {
		const order = combat.order.map((entry): InitiativeEntry =>
			entryKey(entry) === missing.into && entry.kind === 'member' ? { kind: 'group', groupId: entry.groupId, initiative: entry.initiative, bonus: entry.bonus } : entry,
		)
		return { ...combat, order }
	}
	const place = { initiative: initiative ?? 0, bonus }
	const entry: InitiativeEntry =
		missing.kind === 'player'
			? { kind: 'player', name: missing.name, initiative }
			: missing.kind === 'npc'
				? { kind: 'npc', npcId: missing.npcId, ...place }
				: missing.kind === 'group'
					? { kind: 'group', groupId: missing.groupId, ...place }
					: { kind: 'member', groupId: missing.groupId, memberId: missing.memberId, ...place }
	// A newcomer goes after everyone it ties with.
	const found = combat.order.findIndex((other) => compareEntries(entry, other) < 0)
	const at = found === -1 ? combat.order.length : found
	const order = [...combat.order.slice(0, at), entry, ...combat.order.slice(at)]
	return { ...combat, order, turn: combat.order.length > 0 && at <= combat.turn ? combat.turn + 1 : combat.turn }
}

/** D444: a reminder next to a rolled save; the result itself is not changed. */
export function saveWarning(ability: AbilityKey, conditions: string[]): string | null {
	const autoFail = ability === 'str' || ability === 'dex' ? INCAPACITATING_CONDITIONS.find((name) => conditions.includes(name)) : undefined
	if (autoFail) return `auto-fail (${autoFail})`
	return ability === 'dex' && conditions.includes('Restrained') ? 'disadvantage (Restrained)' : null
}

export function startCombat(order: InitiativeEntry[], groups: EncounterGroup[], maxHpOf: (group: EncounterGroup) => number): Combat {
	const hp: Record<string, number> = {}
	for (const group of groups) for (const member of group.members) hp[member.id] = maxHpOf(group)
	return { round: 1, turn: 0, order: sortInitiative(order), hp, conditions: {}, adv: {}, saveResults: {} }
}

/** D434: a monster missing from the bestiary (renamed in the data) gets 1 max HP rather than blocking the fight. */
export const monsterMaxHp = (monster: Pick<Monster, 'hp'> | undefined): number => Math.max(1, monster?.hp.average ?? 1)

/** D464: a group whose CR changed mid-fight keeps the damage each member took; one at 0 HP stays down. */
export function keepDamageTaken(combat: Combat, before: EncounterGroup[], after: EncounterGroup[], maxOf: (group: EncounterGroup) => number): Combat {
	const hp = { ...combat.hp }
	for (const group of after) {
		const old = before.find((g) => g.id === group.id)
		if (!old || old.cr === group.cr) continue
		const change = maxOf(group) - maxOf(old)
		for (const member of group.members) {
			const current = hp[member.id]
			if (current !== undefined && current > 0) hp[member.id] = Math.max(0, current + change)
		}
	}
	return { ...combat, hp }
}

/** Member ids an entry stands for; members removed in the setup since the start drop out. */
export function entryMemberIds(entry: InitiativeEntry, groups: EncounterGroup[]): string[] {
	if (entry.kind === 'player' || entry.kind === 'npc') return []
	const group = groups.find((g) => g.id === entry.groupId)
	if (!group) return []
	if (entry.kind === 'group') return group.members.map((member) => member.id)
	return group.members.some((member) => member.id === entry.memberId) ? [entry.memberId] : []
}

export const currentHp = (combat: Combat, memberId: string, max: number): number => combat.hp[memberId] ?? max

export const isDown = (combat: Combat, memberId: string): boolean => combat.hp[memberId] === 0

/** D491: kept in `uses` of a member at 0 HP that may still regenerate, until the DM says it dies. */
export const RISES_KEY = 'rises'

export const mayRise = (combat: Combat, memberId: string): boolean => isDown(combat, memberId) && usedCount(combat, memberId, RISES_KEY) > 0

/** Players have no HP here, so they are never down; an entry with no members left counts as down; an NPC asks its sheet (`npcDown`). */
export function isEntryDown(combat: Combat, entry: InitiativeEntry, groups: EncounterGroup[], npcDown: (npcId: string) => boolean = () => false): boolean {
	if (entry.kind === 'player') return false
	if (entry.kind === 'npc') return npcDown(entry.npcId)
	return entryMemberIds(entry, groups).every((id) => isDown(combat, id) && !mayRise(combat, id))
}

/** Skips entries whose every member is down; passing the end of the order starts the next round. */
export function nextTurn(combat: Combat, groups: EncounterGroup[], npcDown?: (npcId: string) => boolean): Combat {
	const count = combat.order.length
	if (count === 0) return combat
	for (let step = 1; step <= count; step++) {
		const raw = combat.turn + step
		if (!isEntryDown(combat, combat.order[raw % count], groups, npcDown)) {
			return refillLegendary({ ...combat, turn: raw % count, round: combat.round + Math.floor(raw / count) }, groups)
		}
	}
	return refillLegendary({ ...combat, turn: (combat.turn + 1) % count, round: combat.round + Math.floor((combat.turn + 1) / count) }, groups)
}

/** Drops one entry from the order; the turn stays on the same creature, or, when the removed entry was acting, moves on exactly like Next turn. */
export function removeEntry(combat: Combat, key: string, groups: EncounterGroup[], npcDown?: (npcId: string) => boolean): Combat {
	const index = combat.order.findIndex((entry) => entryKey(entry) === key)
	if (index === -1) return combat
	const order = combat.order.filter((_, i) => i !== index)
	if (order.length === 0) return { ...combat, order, turn: 0 }
	if (index !== combat.turn) return { ...combat, order, turn: index < combat.turn ? combat.turn - 1 : combat.turn }
	// Turn -1 lets nextTurn land on the old index, or wrap into the next round when the last entry left.
	const removed = { ...combat, order, turn: index - 1 }
	return nextTurn(tickEntries(removed, 1, skippedAfter(removed, groups, npcDown), groups), groups, npcDown)
}

/** The setup's groups and the ones summoned since the fight started. */
export const fightGroups = (groups: EncounterGroup[], combat: Combat | null): EncounterGroup[] => (combat?.summoned?.length ? [...groups, ...combat.summoned] : groups)

/** D468: the summoned group acts right after its summoner, so it copies that entry's initiative; `groups` = everyone in the fight. */
export function summonIntoFight(combat: Combat, summoned: EncounterGroup, groups: EncounterGroup[], maxHp: number): Combat {
	const at = combat.order.findIndex((entry) => summoned.summonedBy !== undefined && entryMemberIds(entry, groups).includes(summoned.summonedBy))
	const summoner = combat.order[at]
	if (!summoner || summoner.kind === 'player') return combat
	const place = { groupId: summoned.id, initiative: summoner.initiative, bonus: summoner.bonus }
	const entry: InitiativeEntry = summoned.members.length > 1 ? { kind: 'group', ...place } : { kind: 'member', memberId: summoned.members[0]!.id, ...place }
	return {
		...combat,
		order: [...combat.order.slice(0, at + 1), entry, ...combat.order.slice(at + 1)],
		turn: at < combat.turn ? combat.turn + 1 : combat.turn,
		hp: { ...combat.hp, ...Object.fromEntries(summoned.members.map((member) => [member.id, maxHp])) },
		summoned: [...(combat.summoned ?? []), summoned],
	}
}

export function dismissSummoned(combat: Combat, groupId: string, groups: EncounterGroup[], npcDown?: (npcId: string) => boolean): Combat {
	const entry = combat.order.find((other) => (other.kind === 'group' || other.kind === 'member') && other.groupId === groupId)
	const summoned = (combat.summoned ?? []).filter((group) => group.id !== groupId)
	return { ...(entry ? removeEntry(combat, entryKey(entry), groups, npcDown) : combat), summoned }
}

/** Legendary actions come back at the start of the monster's own turn. */
function refillLegendary(combat: Combat, groups: EncounterGroup[]): Combat {
	const entry = combat.order[combat.turn]
	if (!entry || !combat.uses) return combat
	let uses = combat.uses
	for (const id of entryMemberIds(entry, groups)) {
		if (uses[id]?.[LEGENDARY_ACTIONS_KEY] === undefined) continue
		const member = { ...uses[id] }
		delete member[LEGENDARY_ACTIONS_KEY]
		uses = { ...uses, [id]: member }
	}
	return uses === combat.uses ? combat : { ...combat, uses }
}

export const usedCount = (combat: Combat, memberId: string, key: string): number => combat.uses?.[memberId]?.[key] ?? 0

/** A lair toggle can lower the total below what was already used. */
export const shownUsed = (combat: Combat, memberId: string, key: string, total: number): number => Math.min(total, usedCount(combat, memberId, key))

export function setUsed(combat: Combat, memberId: string, key: string, used: number): Combat {
	const member = { ...combat.uses?.[memberId] }
	if (used > 0) member[key] = used
	else delete member[key]
	return { ...combat, uses: { ...combat.uses, [memberId]: member } }
}

/** Clicking a filled box empties it and every box after it; clicking an empty one fills up to it. */
export function toggleUseBox(combat: Combat, memberId: string, key: string, box: number): Combat {
	const used = usedCount(combat, memberId, key)
	return setUsed(combat, memberId, key, box < used ? box : box + 1)
}

export const isInLair = (combat: Combat, memberId: string): boolean => combat.lair?.[memberId] === true

export function toggleLair(combat: Combat, memberId: string): Combat {
	const lair = { ...combat.lair }
	if (lair[memberId]) delete lair[memberId]
	else lair[memberId] = true
	return { ...combat, lair }
}

export const rollD6 = (): number => 1 + Math.floor(Math.random() * 6)

/** A roll at or above the recharge number makes the ability ready again. */
export function rollRecharge(combat: Combat, memberId: string, key: string, from: number, roll: () => number = rollD6): { combat: Combat; roll: number; success: boolean } {
	const value = roll()
	const success = value >= from
	return { combat: success ? setUsed(combat, memberId, key, 0) : combat, roll: value, success }
}

/** With advantage (ADV, or `advantageOf`) two d20, the higher counts; `secondDieOf` = an advantage only the DM can confirm (D470, D517). Down members and unknown bonuses (null) are not rolled for. */
export function rollSaves(
	combat: Combat,
	memberIds: string[],
	ability: AbilityKey,
	dc: number,
	bonusOf: (memberId: string) => number | null,
	roll: () => number = rollD20,
	secondDieOf: (memberId: string) => boolean = () => false,
	advantageOf: (memberId: string) => boolean = () => false,
): Combat {
	const saveResults = { ...combat.saveResults }
	for (const id of memberIds) {
		const bonus = bonusOf(id)
		if (isDown(combat, id) || bonus === null) continue
		const advantage = combat.adv[id] === true || advantageOf(id)
		const d20 = advantage ? Math.max(roll(), roll()) : roll()
		const total = d20 + bonus
		const success = total >= dc
		saveResults[id] = { ability, total, success, ...(!success && !advantage && secondDieOf(id) ? { secondDie: { dc, bonus } } : {}) }
	}
	return { ...combat, saveResults }
}

export function flipSave(combat: Combat, memberId: string): Combat {
	const result = combat.saveResults[memberId]
	if (!result) return combat
	return { ...combat, saveResults: { ...combat.saveResults, [memberId]: { ...result, success: !result.success } } }
}

/** D470: the trait covers only magic, which the app cannot tell, so the DM asks for the second d20; the higher of the two counts, as with advantage. */
export function rollSecondDie(combat: Combat, memberId: string, roll: () => number = rollD20): Combat {
	const result = combat.saveResults[memberId]
	if (!result?.secondDie) return combat
	const { dc, bonus } = result.secondDie
	const total = Math.max(result.total, roll() + bonus)
	return { ...combat, saveResults: { ...combat.saveResults, [memberId]: { ability: result.ability, total, success: total >= dc } } }
}

/** D470: a failed save becomes a success for one use of Legendary Resistance. */
export function resistLegendary(combat: Combat, memberId: string, key: string, total: number): Combat {
	const result = combat.saveResults[memberId]
	const used = shownUsed(combat, memberId, key, total)
	if (!result || result.success || used >= total) return combat
	return { ...setUsed(combat, memberId, key, used + 1), saveResults: { ...combat.saveResults, [memberId]: { ability: result.ability, total: result.total, success: true } } }
}

/** Without a chosen save everyone takes full damage; with one, a success takes half (rounded down) or none. The damaged targets' results clear afterwards; `npcIds` only clear theirs. */
export function applyDamage(
	combat: Combat,
	memberIds: string[],
	amount: number,
	saveChosen: boolean,
	onSuccess: OnSuccess,
	maxOf: (memberId: string) => number,
	npcIds: string[] = [],
	evades: (memberId: string) => boolean = () => false,
): Combat {
	const hp = { ...combat.hp }
	const saveResults = { ...combat.saveResults }
	for (const id of memberIds) hp[id] = Math.max(0, currentHp(combat, id, maxOf(id)) - damageTaken(combat, id, amount, saveChosen, onSuccess, evades(id)))
	for (const id of [...memberIds, ...npcIds]) delete saveResults[id]
	return { ...combat, hp, saveResults }
}

/** `evades` (D489): Evasion takes nothing on a success and half on a failure, but only where a success would halve the damage. */
export function damageTaken(combat: Combat, id: string, amount: number, saveChosen: boolean, onSuccess: OnSuccess, evades = false): number {
	const result = saveChosen ? combat.saveResults[id] : undefined
	if (result && evades && onSuccess === 'half') return result.success ? 0 : Math.floor(amount / 2)
	return result?.success ? (onSuccess === 'half' ? Math.floor(amount / 2) : 0) : amount
}

export function applyHeal(combat: Combat, memberIds: string[], amount: number, maxOf: (memberId: string) => number): Combat {
	const hp = { ...combat.hp }
	for (const id of memberIds) hp[id] = Math.min(maxOf(id), currentHp(combat, id, maxOf(id)) + amount)
	return { ...combat, hp }
}

export function addCondition(combat: Combat, memberIds: string[], condition: string): Combat {
	const conditions = { ...combat.conditions }
	for (const id of memberIds) {
		const current = conditions[id] ?? []
		if (!current.includes(condition)) conditions[id] = [...current, condition]
	}
	return { ...combat, conditions }
}

export function removeCondition(combat: Combat, memberId: string, condition: string): Combat {
	const remaining = (combat.conditions[memberId] ?? []).filter((name) => name !== condition)
	const conditions = { ...combat.conditions }
	if (remaining.length === 0) delete conditions[memberId]
	else conditions[memberId] = remaining
	return setConditionRounds({ ...combat, conditions }, [memberId], condition, null)
}

/** An NPC's condition can go away on its sheet, so its count is dropped here, or the same condition added there later would inherit it. */
export function dropStaleRounds(combat: Combat, npcId: string, conditions: readonly string[]): Combat {
	return Object.keys(combat.conditionRounds?.[npcId] ?? {}).reduce((next, name) => (conditions.includes(name) ? next : setConditionRounds(next, [npcId], name, null)), combat)
}

/** `rounds` null drops the count, so a condition added again later does not inherit it. */
export function setConditionRounds(combat: Combat, ids: string[], condition: string, rounds: number | null): Combat {
	const conditionRounds = { ...combat.conditionRounds }
	for (const id of ids) {
		const { [condition]: _old, ...others } = conditionRounds[id] ?? {}
		const next = rounds === null ? others : { ...others, [condition]: rounds }
		if (Object.keys(next).length === 0) delete conditionRounds[id]
		else conditionRounds[id] = next
	}
	const { conditionRounds: _before, ...rest } = combat
	return Object.keys(conditionRounds).length === 0 ? rest : { ...rest, conditionRounds }
}

/** How many down creatures nextTurn passes over from the current turn; 0 when nobody can act, because then it moves by one place only. */
function skippedAfter(combat: Combat, groups: EncounterGroup[], npcDown?: (npcId: string) => boolean): number {
	const count = combat.order.length
	for (let step = 1; step <= count; step++) if (!isEntryDown(combat, combat.order[(combat.turn + step) % count]!, groups, npcDown)) return step - 1
	return 0
}

/** One round less on every counted condition of `count` entries, the first one `from` places after the current turn. */
function tickEntries(combat: Combat, from: number, count: number, groups: EncounterGroup[]): Combat {
	if (!combat.conditionRounds) return combat
	const entries = Array.from({ length: count }, (_, step) => combat.order[(combat.turn + from + step) % combat.order.length]!)
	const ids = entries.flatMap((entry) => (entry.kind === 'npc' ? [entry.npcId] : entryMemberIds(entry, groups)))
	const ticked = ids.flatMap((id) => {
		const rounds = combat.conditionRounds?.[id]
		return rounds ? [[id, Object.fromEntries(Object.entries(rounds).map(([name, left]) => [name, Math.max(0, left - 1)]))] as const] : []
	})
	return ticked.length === 0 ? combat : { ...combat, conditionRounds: { ...combat.conditionRounds, ...Object.fromEntries(ticked) } }
}

/**
 * D485: the end of the acting creature's turn, and of the turns nextTurn skips because their creature is down: its rounds pass too.
 * Not part of nextTurn, which also runs when a creature is taken out of the fight.
 */
export function tickConditions(combat: Combat, groups: EncounterGroup[], npcDown?: (npcId: string) => boolean): Combat {
	return combat.order.length === 0 ? combat : tickEntries(combat, 0, 1 + skippedAfter(combat, groups, npcDown), groups)
}

export function toggleAdv(combat: Combat, memberId: string): Combat {
	const adv = { ...combat.adv }
	if (adv[memberId]) delete adv[memberId]
	else adv[memberId] = true
	return { ...combat, adv }
}
