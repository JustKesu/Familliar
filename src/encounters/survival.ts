import { monsterSave, type Monster } from '../monsters/monsterData'
import { currentHp, isDown, rollD20, setUsed, usedCount, RISES_KEY, type Combat } from './combat'
import { plainName, withoutParens } from './trackedUses'

/** D490: what a monster's own text does at 0 HP or at the start of its turn. The app only reminds; the DM rolls and confirms. */
export interface Regeneration {
	amount: number
	/** Troll, Revenant…: it heals from 0 HP too and dies only on a turn it does not. */
	atZero: boolean
	/** The sentence that switches it off for a turn, as printed. */
	unless: string | null
}

const traitText = (monster: Monster | undefined, name: RegExp): string | null => {
	const block = (monster?.trait ?? []).find((trait) => name.test(withoutParens(trait.name ?? '')))
	return block ? plainName((block.entries ?? []).filter((entry) => typeof entry === 'string').join(' ')) : null
}

export function regenerationOf(monster: Monster | undefined): Regeneration | null {
	const text = traitText(monster, /^Regeneration$/)
	const amount = text && /\b(?:re)?gains (\d+) hit points/i.exec(text)
	if (!text || !amount) return null
	return { amount: Number(amount[1]), atZero: !/at least 1 hit point/i.test(text), unless: /If [^.]* takes [^.]*doesn't function[^.]*\./.exec(text)?.[0] ?? null }
}

/** The trait's name; its DC is 5 + the damage taken on every monster that has it (survival.test.ts checks the data). */
export function fortitudeOf(monster: Monster | undefined): string | null {
	const block = (monster?.trait ?? []).find((trait) => /^(?:Undead|Fungal) Fortitude$/.test(trait.name ?? ''))
	return block?.name ?? null
}

export interface FortitudeSave {
	trait: string
	dc: number
	bonus: number
	total?: number
}

/** Members that just went from above 0 HP to 0: a Fortitude save each, and a mark on those that may still regenerate. `taken` = damage after a halved save. */
export function dropsToZero(before: Combat, after: Combat, ids: string[], monsterOf: (id: string) => Monster | undefined, maxOf: (id: string) => number, taken: (id: string) => number): { combat: Combat; saves: Record<string, FortitudeSave> } {
	let combat = after
	const saves: Record<string, FortitudeSave> = {}
	for (const id of ids) {
		if (currentHp(before, id, maxOf(id)) === 0 || !isDown(after, id)) continue
		const monster = monsterOf(id)
		const trait = fortitudeOf(monster)
		if (monster && trait) saves[id] = { trait, dc: 5 + taken(id), bonus: monsterSave(monster, 'con').bonus }
		if (regenerationOf(monster)?.atZero) combat = setUsed(combat, id, RISES_KEY, 1)
	}
	return { combat, saves }
}

export function rollFortitude(save: FortitudeSave, advantage: boolean, roll: () => number = rollD20): FortitudeSave {
	return { ...save, total: (advantage ? Math.max(roll(), roll()) : roll()) + save.bonus }
}

/** Null when there is nothing to heal: full HP, no trait, or down for good. */
export function regenerationDue(combat: Combat, id: string, monster: Monster | undefined, max: number): Regeneration | null {
	const regeneration = regenerationOf(monster)
	if (!regeneration || currentHp(combat, id, max) >= max) return null
	return isDown(combat, id) && usedCount(combat, id, RISES_KEY) === 0 ? null : regeneration
}
