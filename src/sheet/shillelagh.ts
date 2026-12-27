import type { HeldWeapon, ResolvedWeapon } from '../calculation/weaponAttacks'
import { bestSpellSource, cantripDice, type WeaponSpellSource } from './trueStrike'

export const SHILLELAGH = 'Shillelagh'

const KEY_SUFFIX = '|shillelagh'

/**
 * XPHB: "A Club or Quarterstaff you are holding". Magic staffs and the staff focuses carry no base weapon in the data, only the
 * Quarterstaff's own numbers (DATA.md); the name covers a custom weapon with other dice.
 */
export function isClubOrQuarterstaff(weapon: ResolvedWeapon): boolean {
	if (weapon.typeCode !== 'M') return false
	if (/\b(club|quarterstaff)\b/i.test(weapon.name)) return true
	if (weapon.weaponCategory !== 'simple' || weapon.dmgTypeFull !== 'bludgeoning') return false
	const properties = weapon.propertyFull ?? []
	const quarterstaff = weapon.dmg1 === '1d6' && weapon.dmg2 === '1d8'
	const club = weapon.dmg1 === '1d4' && properties.includes('Light') && !properties.includes('Thrown')
	return quarterstaff || club
}

/** D522: one more attack line per held Club or Quarterstaff, with the numbers it has while the spell lasts. */
export function shillelaghWeapons(held: readonly HeldWeapon[], sources: readonly WeaponSpellSource[], characterLevel: number): HeldWeapon[] {
	const best = bestSpellSource(SHILLELAGH, sources)
	const die = best && cantripDice(best.detail, characterLevel)
	if (!best || !die) return []
	return held.flatMap((row) => {
		if (row.weapon === null || !isClubOrQuarterstaff(row.weapon)) return []
		// "melee attacks using that weapon": a thrown one keeps its plain line, so this one has no range.
		const { range: _range, ...weapon } = row.weapon
		return [
			{
				...row,
				key: `${row.key}${KEY_SUFFIX}`,
				// "the weapon's damage die becomes": the same in one hand and in two.
				weapon: { ...weapon, dmg1: die, ...(weapon.dmg2 !== undefined ? { dmg2: die } : {}) },
				notes: ['While the spell lasts (Bonus Action, 1 minute)', 'Force damage instead of the normal type, if you choose', ...(row.notes ?? []), ...best.notes],
				spell: { name: SHILLELAGH, ability: best.ability, enchants: true as const },
			},
		]
	})
}
