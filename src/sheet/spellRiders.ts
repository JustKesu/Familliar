import type { SpellDetail } from '../spells/spellDetailData'
import type { SheetSpellEntry } from './SpellList'
import { affinityNote, diceTags, isScaledHealing, type SpellDamageAffinity } from './spellActionRowData'

/*
 * D479: subclass features that change one roll of a spell, or the healing on the
 * turn it is cast. Notes, never part of the dice: the player picks the roll.
 */
export interface SpellRiders {
	affinity: SpellDamageAffinity | null
	/** Life Domain 3: 2 plus the slot's level. */
	discipleOfLife: boolean
	/** Life Domain 17. */
	supremeHealing: boolean
	/** Evoker 10: the Wizard's Intelligence modifier. */
	empoweredEvocation: number | null
	/** Alchemist 5: the Artificer's Intelligence modifier, minimum 1. */
	alchemicalSavant: number | null
	/** Cartographer 5: the Artificer's Intelligence modifier. */
	guidedPrecision: number | null
	/** Artillerist 5. */
	arcaneFirearm: boolean
}

export const NO_SPELL_RIDERS: SpellRiders = { affinity: null, discipleOfLife: false, supremeHealing: false, empoweredEvocation: null, alchemicalSavant: null, guidedPrecision: null, arcaneFirearm: false }

export function spellRiders(
	features: readonly { name: string; kind: string }[],
	casters: readonly { className: string; abilityModifier?: number | undefined }[],
	affinity: SpellDamageAffinity | null,
): SpellRiders {
	const has = (name: string) => features.some((feature) => feature.kind === 'subclass' && feature.name === name)
	const modifierOf = (className: string) => casters.find((entry) => entry.className === className)?.abilityModifier ?? null
	const artificer = modifierOf('Artificer')
	return {
		affinity,
		discipleOfLife: has('Disciple of Life'),
		supremeHealing: has('Supreme Healing'),
		empoweredEvocation: has('Empowered Evocation') ? modifierOf('Wizard') : null,
		alchemicalSavant: has('Alchemical Savant') && artificer !== null ? Math.max(1, artificer) : null,
		guidedPrecision: has('Guided Precision') ? artificer : null,
		arcaneFirearm: has('Arcane Firearm'),
	}
}

/** The spells whose text restores Hit Points on the turn they are cast; the "HL" tag also covers Aid, Goodberry and the spells that raise the dead. */
const HEALS_WHEN_CAST = new Set([
	'Arcane Vigor',
	'Aura of Vitality',
	'Conjure Celestial',
	'Cure Wounds',
	'Enervation',
	'Heal',
	'Healing Spirit',
	'Healing Word',
	'Life Transference',
	'Mass Cure Wounds',
	'Mass Heal',
	'Mass Healing Word',
	'Power Word Heal',
	'Prayer of Healing',
	'Regenerate',
	'Vampiric Touch',
	'Wither and Bloom',
])

/** Their damage belongs to weapons, Unarmed Strikes or creatures, not to a roll of the spell. */
const NOT_THE_SPELLS_DAMAGE = new Set(['Alter Self', 'Animate Objects', 'Elemental Weapon', 'Flame Arrows'])

const ALCHEMY_TYPES = ['acid', 'fire', 'poison']

const capitalised = (word: string) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`

function castWith(entry: SheetSpellEntry, className: string): boolean {
	if (entry.chosen) return entry.chosenBy?.className === className
	return entry.classOrigins.includes(className) || (entry.subclassOwners ?? []).some((owner) => owner.className === className)
}

/** `slotLevel` is the slot a CAST row spends; null for a cantrip, a free cast or a use. */
export function riderNotes(entry: SheetSpellEntry, detail: SpellDetail, riders: SpellRiders, slotLevel: number | null): string[] {
	const notes: string[] = []
	const affinity = affinityNote(detail, riders.affinity)
	if (affinity) notes.push(affinity)

	const heals = HEALS_WHEN_CAST.has(detail.name)
	// Vampiric Touch and Life Transference roll damage and heal by a share of it.
	const rollsHealing = heals && (isScaledHealing(detail) || detail.damageInflict.length === 0) && diceTags(detail.entries).some((tag) => /\dd\d/.test(tag.dice))
	if (riders.discipleOfLife && heals && slotLevel !== null) notes.push(`+${2 + slotLevel} HP to each creature healed this turn (Disciple of Life)`)
	if (riders.supremeHealing && rollsHealing) notes.push('healing dice count as their maximum (Supreme Healing)')

	const damages = detail.damageInflict.length > 0 && !NOT_THE_SPELLS_DAMAGE.has(detail.name)
	if (riders.empoweredEvocation !== null && riders.empoweredEvocation > 0 && damages && detail.school === 'V' && castWith(entry, 'Wizard')) {
		notes.push(`+${riders.empoweredEvocation} to one damage roll (Empowered Evocation)`)
	}
	if (castWith(entry, 'Artificer')) {
		if (riders.alchemicalSavant !== null) {
			const types = detail.damageInflict.filter((type) => ALCHEMY_TYPES.includes(type)).map(capitalised)
			if (rollsHealing) notes.push(`+${riders.alchemicalSavant} to one healing roll (Alchemical Savant)`)
			else if (damages && types.length > 0) notes.push(`+${riders.alchemicalSavant} to one ${types.join(' or ')} damage roll (Alchemical Savant)`)
		}
		if (riders.arcaneFirearm && damages) notes.push('+1d8 to one damage roll (Arcane Firearm)')
		if (riders.guidedPrecision !== null && riders.guidedPrecision > 0 && damages && entry.subclassOrigins.length > 0) notes.push(`+${riders.guidedPrecision} to one damage roll per turn (Guided Precision)`)
	}
	return notes
}
