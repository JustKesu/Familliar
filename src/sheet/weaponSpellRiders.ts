import { riderNotesFor, spellAttackTraits, type AttackRider, type AttackTraits } from '../calculation/featureValues'
import type { SpellActionData } from './spellActionRowData'

type SpellRiderNote = (attack: AttackTraits, foeSlayer: boolean) => string | null

const weapon = (note: string): SpellRiderNote => (attack) => (attack.unarmed || attack.spell || attack.form ? null : note)
const nonmagicalWeapon = (note: string): SpellRiderNote => (attack) => (attack.unarmed || attack.spell || attack.form || attack.magic ? null : note)
const weaponOrUnarmed = (note: string): SpellRiderNote => (attack) => (attack.spell || attack.form ? null : note)
const melee = (note: string): SpellRiderNote => (attack) => (attack.melee || attack.unarmed ? note : null)
const every = (note: string): SpellRiderNote => () => note

/**
 * D524 hand table: spells that change the caster's own later attacks; the rule is prose only.
 * weaponSpellRiders.test.ts reads that prose and fails on a spell that is missing here.
 */
const SPELL_RIDERS: Record<string, SpellRiderNote> = {
	'Divine Favor': weapon('+1d4 radiant'),
	'Magic Weapon': nonmagicalWeapon('+1 to hit and damage (+2 from slot 3, +3 from slot 6)'),
	'Elemental Weapon': nonmagicalWeapon('+1 to hit and +1d4 elemental (+2 and 2d4 from slot 5, +3 and 3d4 from slot 7)'),
	'Holy Weapon': weapon('+2d8 radiant'),
	'Flame Arrows': (attack) => (attack.ranged && /arrow|bolt/i.test(attack.ammunition ?? '') ? '+1d6 fire' : null),
	Hex: every('+1d6 necrotic against the cursed target'),
	// Ranger 20, Foe Slayer.
	"Hunter's Mark": (_attack, foeSlayer) => `+${foeSlayer ? '1d10' : '1d6'} force against the marked target`,
	// From slot 5 the curse needs no Concentration, so only then can it run beside a spell that does.
	'Bestow Curse': (attack) => `+1d8 necrotic against the cursed target, if you chose that effect${attack.spell?.concentration ? ' and cast it from slot 5' : ''}`,
	Bless: every('+1d4 to hit'),
	"Crusader's Mantle": weaponOrUnarmed('+1d4 radiant'),
	'Enlarge/Reduce': weaponOrUnarmed('+1d4 while enlarged'),
	'Spirit Shroud': every('+1d8 radiant, necrotic or cold within 10 ft. (+1d8 per two slot levels above 3)'),
	'Conjure Minor Elementals': every('+2d8 acid, cold, fire or lightning within 15 ft. (+2d8 per slot level above 4)'),
	'Fount of Moonlight': (attack) => (attack.form ? '+2d6 radiant on a melee hit' : melee('+2d6 radiant')(attack, false)),
	'Absorb Elements': melee('+1d6 on your first melee hit next turn (+1d6 per slot level above 1)'),
	'Zephyr Strike': weapon('Advantage and +1d8 force on one attack'),
	"Tenser's Transformation": weapon('Advantage and +2d12 force'),
	'Guardian of Nature': (attack) => {
		if (attack.form) return 'Advantage as Primal Beast if the attack uses Strength, as Great Tree if it uses Dexterity'
		const beast = [...(attack.strength ? ['Advantage'] : []), ...(attack.melee && !attack.unarmed && !attack.spell ? ['+1d6 force'] : [])]
		if (beast.length > 0) return `${beast.join(' and ')} as Primal Beast`
		return attack.ability === 'dexterity' || attack.ability === 'wisdom' ? 'Advantage as Great Tree' : null
	},
	"Tasha's Otherworldly Guise": weapon('can use your spellcasting ability'),
	// The new growth is an Unarmed Strike of its own.
	'Alter Self': (attack) => (attack.unarmed ? '1d6 as the damage die and your spellcasting ability, with Natural Weapons' : null),
}

/** The riders above that work without the caster's Concentration, at least from a higher slot. */
const WITHOUT_CONCENTRATION = new Set(['Absorb Elements', 'Bestow Curse'])

export const WEAPON_SPELL_RIDERS: readonly string[] = Object.keys(SPELL_RIDERS)

/** Named beside the attack, never in its numbers: the app does not know whether the spell is running (D76). */
export function weaponSpellRiders(spellNames: readonly string[], foeSlayer: boolean, group = 'If cast (not included)'): AttackRider[] {
	const known = new Set(spellNames)
	return Object.entries(SPELL_RIDERS)
		.filter(([name]) => known.has(name))
		.map(([name, note]) => ({
			group,
			applies: (attack) => (!attack.spell?.concentration || WITHOUT_CONCENTRATION.has(name)) && note(attack, foeSlayer) !== null,
			note: (attack) => `${name} ${note(attack, foeSlayer)}`,
		}))
}

/** D525: the same reminder on a spell's own attack row; a row that only asks for a save has no `spellAttack`. */
export function withSpellRiders(row: SpellActionData, riders: readonly AttackRider[]): SpellActionData {
	if (!row.spellAttack) return row
	const { melee, ability } = row.spellAttack
	const added = riderNotesFor(spellAttackTraits(melee, ability, row.concentration), riders)
	return added.length === 0 ? row : { ...row, notes: [...(row.notes ? [row.notes] : []), ...added].join(' · ') }
}
