import type { SpellDetail } from '../spells/spellDetailData'
import type { SheetSpellEntry } from './SpellList'
import { affinityNote, agonizingBlastFor, diceTags, isScaledHealing, rollsSpellAttack, type SpellCaster, type SpellDamageAffinity } from './spellActionRowData'
import { spellRange } from './spellFormatting'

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
	/** Celestial Patron 6: the Warlock's Charisma modifier. */
	radiantSoul: number | null
	/** Circle of Wildfire 6. */
	enhancedBond: boolean
	/** Ranger 20: Hunter's Mark deals d10. */
	foeSlayer: boolean
	/** D488, what lengthens a spell's range. */
	spellSniper: boolean
	telekinetic: boolean
	improvedIllusions: boolean
	/** College of Spirits 3: Guidance reaches 60 feet. */
	channeler: boolean
	/** Druid 15 with Potent Spellcasting. */
	improvedElementalFury: boolean
	/** The Warlock level behind Eldritch Spear, null without the invocation. Counted for Eldritch Blast only, like Agonizing Blast (D372). */
	eldritchSpear: number | null
	/** D523: what magic items add to every attack roll, spells included. */
	attackNotes: readonly string[]
}

export const NO_SPELL_RIDERS: SpellRiders = { affinity: null, discipleOfLife: false, supremeHealing: false, empoweredEvocation: null, alchemicalSavant: null, guidedPrecision: null, arcaneFirearm: false, radiantSoul: null, enhancedBond: false, foeSlayer: false, spellSniper: false, telekinetic: false, improvedIllusions: false, channeler: false, improvedElementalFury: false, eldritchSpear: null, attackNotes: [] }

export function spellRiders(
	features: readonly { name: string; kind: string }[],
	casters: readonly { className: string; abilityModifier?: number | undefined; potentSpellcasting?: true }[],
	affinity: SpellDamageAffinity | null,
	held: { feats: readonly { name: string }[]; invocations: readonly { name: string }[]; warlockLevel: number; attackNotes?: readonly string[] } = { feats: [], invocations: [], warlockLevel: 0 },
): SpellRiders {
	const has = (name: string) => features.some((feature) => feature.kind === 'subclass' && feature.name === name)
	const hasClassFeature = (name: string) => features.some((feature) => feature.kind === 'class' && feature.name === name)
	const hasFeat = (name: string) => held.feats.some((feat) => feat.name === name)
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
		radiantSoul: has('Radiant Soul') ? modifierOf('Warlock') : null,
		enhancedBond: has('Enhanced Bond'),
		foeSlayer: hasClassFeature('Foe Slayer'),
		spellSniper: hasFeat('Spell Sniper'),
		telekinetic: hasFeat('Telekinetic'),
		improvedIllusions: has('Improved Illusions'),
		channeler: has('Channeler'),
		improvedElementalFury: hasClassFeature('Improved Elemental Fury') && casters.some((entry) => entry.className === 'Druid' && entry.potentSpellcasting === true),
		eldritchSpear: held.warlockLevel > 0 && held.invocations.some((invocation) => invocation.name === 'Eldritch Spear') ? held.warlockLevel : null,
		attackNotes: held.attackNotes ?? [],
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
	const notes: string[] = rollsSpellAttack(detail) ? [...riders.attackNotes] : []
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
	if (riders.radiantSoul !== null && riders.radiantSoul > 0 && damages && detail.damageInflict.some((type) => type === 'radiant' || type === 'fire')) {
		notes.push(`+${riders.radiantSoul} Radiant or Fire damage to one target, once per turn (Radiant Soul)`)
	}
	if (riders.enhancedBond && (rollsHealing || (damages && detail.damageInflict.includes('fire')))) {
		notes.push('+1d8 to one damage or healing roll while your wildfire spirit is summoned (Enhanced Bond)')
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

/** Ranger 20: "The damage die of your Hunter's Mark is a d10 rather than a d6." */
export function riderDice(detail: Pick<SpellDetail, 'name'>, riders: SpellRiders, dice: string[]): string[] {
	return riders.foeSlayer && detail.name === "Hunter's Mark" ? dice.map((line) => line.replace('d6', 'd10')) : dice
}

/** D488: the range with the features that always lengthen it, and where the extra comes from. */
export function riderRange(entry: SheetSpellEntry, detail: SpellDetail, caster: SpellCaster, riders: SpellRiders, characterLevel: number): { range: string; notes: string[] } {
	const range = spellRange(detail, characterLevel)
	const base = detail.range?.type === 'point' ? (/^(\d+) feet$/.exec(range)?.[1] ?? null) : null
	if (riders.channeler && detail.name === 'Guidance') return { range: '60 feet', notes: ['range 60 ft. (Channeler)'] }
	if (base === null) return { range, notes: [] }

	const extras: { feet: number; source: string }[] = []
	if (riders.telekinetic && detail.name === 'Mage Hand') extras.push({ feet: 30, source: 'Telekinetic' })
	// Every other source asks for a spell that already reaches 10 feet.
	if (Number(base) >= 10) {
		if (riders.spellSniper && rollsSpellAttack(detail)) extras.push({ feet: 60, source: 'Spell Sniper' })
		if (riders.improvedIllusions && detail.school === 'I') extras.push({ feet: 60, source: 'Improved Illusions' })
		if (riders.improvedElementalFury && detail.level === 0 && castWith(entry, 'Druid')) extras.push({ feet: 300, source: 'Improved Elemental Fury' })
		if (riders.eldritchSpear !== null && detail.name === 'Eldritch Blast' && agonizingBlastFor(caster, true)) extras.push({ feet: 30 * riders.eldritchSpear, source: 'Eldritch Spear' })
	}
	return {
		range: `${extras.reduce((feet, extra) => feet + extra.feet, Number(base))} feet`,
		notes: extras.map((extra) => `range +${extra.feet} ft. (${extra.source})`),
	}
}
