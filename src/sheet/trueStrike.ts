import type { Ability } from '../abilities/abilityScores'
import { canBePactWeapon, type HeldWeapon } from '../calculation/weaponAttacks'
import type { SpellDetail } from '../spells/spellDetailData'
import { isProficientWithWeapon, type WeaponProficiencyGrant } from '../weapons/weaponProficiency'
import { cantripDamage, type SpellCaster } from './spellActionRowData'

export const TRUE_STRIKE = 'True Strike'

/** One source of the spell: the character's own entry or a custom item's. */
export interface TrueStrikeSource {
	detail: SpellDetail
	caster: SpellCaster
	/** What the character's features add to the spell (riderNotes). */
	notes?: readonly string[]
}

const KEY_SUFFIX = '|true-strike'

export const isTrueStrikeKey = (key: string): boolean => key.endsWith(KEY_SUFFIX)

/**
 * D520: one more attack line per held weapon. XPHB: "a weapon with which you have proficiency and that is worth 1+ CP", so weapons
 * a feature makes and Unarmed Strikes are left to the caller to keep out; with several sources the best ability counts.
 */
export function trueStrikeWeapons(held: readonly HeldWeapon[], grants: WeaponProficiencyGrant[], improvedPactWeapon: boolean, sources: readonly TrueStrikeSource[], characterLevel: number): HeldWeapon[] {
	const best = sources
		.flatMap(({ detail, caster, notes }) => ('reason' in caster || caster.ability === undefined || detail.name !== TRUE_STRIKE ? [] : [{ detail, ability: caster.ability as Ability, modifier: caster.abilityModifier ?? 0, notes: notes ?? [] }]))
		.reduce<{ detail: SpellDetail; ability: Ability; modifier: number; notes: readonly string[] } | null>((top, source) => (top === null || source.modifier > top.modifier ? source : top), null)
	if (best === null) return []
	const extraDice = /^\d+d\d+/.exec(cantripDamage(best.detail, characterLevel)[0] ?? '')?.[0]
	return held.flatMap((row) => {
		if (row.weapon === null) return []
		const pact = row.pactWeapon === true && canBePactWeapon(row.weapon, improvedPactWeapon)
		if (!pact && !isProficientWithWeapon(row.weapon, grants)) return []
		return [
			{
				...row,
				key: `${row.key}${KEY_SUFFIX}`,
				notes: ['One attack, a Magic action', 'Radiant damage instead of the normal type, if you choose', ...(row.notes ?? []), ...best.notes],
				spell: { name: TRUE_STRIKE, ability: best.ability, ...(extraDice !== undefined ? { extraDice, extraDamageType: 'Radiant' } : {}) },
			},
		]
	})
}
