import { ABILITIES, type Ability } from '../abilities/abilityScores'
import { abilityModifier, type AbilityScoreValue } from '../calculation/abilityScores'
import type { ItemAbilityGrant } from '../calculation/itemAbilityScores'
import type { FlatBonusTarget, ItemFlatBonusGrant } from '../calculation/itemFlatBonuses'
import type { ItemProficiencyGrant } from '../calculation/itemProficiencies'
import type { SavingThrowValue } from '../calculation/savingThrows'
import { FORM_ATTACK, riderNotesFor, type AttackRider } from '../calculation/featureValues'
import { SKILL_ABILITIES, SKILL_LABELS, SKILLS, type Skill, type SkillValue } from '../calculation/skills'
import type { Calculated } from '../calculation/types'
import type { Beast } from './beastData'

type BeastAbility = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'

const BEAST_ABILITY: Record<Ability, BeastAbility> = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' }
const RETAINED: readonly Ability[] = ['intelligence', 'wisdom', 'charisma']

/** D529: the druid's numbers WITHOUT their items; an item that merges into the form has no effect and the form's AC leaves items out too. */
export interface WildShapeSelf {
	abilityScores: Record<Ability, Calculated<AbilityScoreValue>>
	savingThrows: Record<Ability, Calculated<SavingThrowValue>>
	skills: Record<Skill, Calculated<SkillValue>>
	proficiencyBonus: Calculated<number>
	initiative: Calculated<number>
	passivePerception: Calculated<number>
	/** Improved Circle Forms (XPHB Moon 6). */
	increasedToughness: boolean
}

export interface WildShapeStats {
	/** The stat block with the druid's own numbers in it. */
	beast: Beast
	initiative: number
}

const signed = (value: number): string => (value >= 0 ? `+${value}` : `${value}`)

/**
 * D496, Wild Shape (XPHB), "Game Statistics": the druid keeps Intelligence, Wisdom and
 * Charisma and their skill and save proficiencies, gains the Beast's, and uses the
 * stat block's modifier where it is higher. Null when a number of the druid's own is unknown (D43).
 * `beastInitiative` is the stat block's own Initiative.
 */
export function wildShapeStats(beast: Beast, self: WildShapeSelf, beastInitiative: number): WildShapeStats | null {
	const { proficiencyBonus, initiative, passivePerception } = self
	if (proficiencyBonus.status === 'unknown' || initiative.status === 'unknown' || passivePerception.status === 'unknown') return null

	const own = {} as Record<Ability, number>
	const inForm = {} as Record<Ability, number>
	const scores: Partial<Record<BeastAbility, number>> = {}
	for (const ability of ABILITIES) {
		const result = self.abilityScores[ability]
		if (result.status === 'unknown') return null
		own[ability] = result.value.modifier
		const key = BEAST_ABILITY[ability]
		if (RETAINED.includes(ability)) scores[key] = result.value.score
		inForm[ability] = abilityModifier(scores[key] ?? beast[key])
	}

	/** The druid's modifier moved onto the form's ability score, with the Beast's proficiency where the druid has none. */
	const moved = (value: { status: string; modifier: number }, ability: Ability, beastProficient: boolean): number => {
		const held = value.status === 'none' ? 0 : value.status === 'half' ? Math.floor(proficiencyBonus.value / 2) : proficiencyBonus.value
		return value.modifier - own[ability] + inForm[ability] + (beastProficient ? proficiencyBonus.value - held : 0)
	}

	const save: Record<string, string> = {}
	for (const ability of ABILITIES) {
		const result = self.savingThrows[ability]
		if (result.status === 'unknown') return null
		const key = BEAST_ABILITY[ability]
		const listed = beast.save?.[key]
		const best = Math.max(moved(result.value, ability, listed !== undefined), listed !== undefined ? Number(listed) : abilityModifier(beast[key]))
		save[key] = signed(best + (ability === 'constitution' && self.increasedToughness ? own.wisdom : 0))
	}

	const skill: Record<string, string> = {}
	let perceptionGain = 0
	for (const name of SKILLS) {
		const result = self.skills[name]
		if (result.status === 'unknown') return null
		const listed = beast.skill?.[name]
		const value = Math.max(moved(result.value, SKILL_ABILITIES[name], listed !== undefined), listed !== undefined ? Number(listed) : -Infinity)
		if (name === 'perception') perceptionGain = value - result.value.modifier
		if (listed !== undefined || result.value.status === 'proficient' || result.value.status === 'expertise') skill[name] = signed(value)
	}

	return {
		beast: { ...beast, ...scores, save, skill, passive: Math.max(passivePerception.value + perceptionGain, beast.passive ?? 0) },
		initiative: Math.max(initiative.value - own.dexterity + inForm.dexterity, beastInitiative),
	}
}

/** D496: what the stat block cannot say about a druid in this form. Names are granted features (XPHB). */
export function wildShapeFormNotes(featureNames: ReadonlySet<string>): string[] {
	const notes = ['You keep your own Hit Points, creature type, languages, feats and class features. The numbers here already include your Intelligence, Wisdom, Charisma and proficiencies.']
	if (featureNames.has('Beast Spells')) notes.push('You can cast spells in this form, except those whose Material component has a cost or is consumed.')
	else if (featureNames.has('Circle of the Moon Spells')) notes.push("You can't cast spells in this form, except your Circle of the Moon Spells.")
	else notes.push("You can't cast spells in this form, but you keep your Concentration.")
	if (featureNames.has('Improved Circle Forms')) notes.push('Each attack can deal Radiant damage instead of its normal type (Lunar Radiance).')
	if (featureNames.has('Lunar Form')) notes.push('Once per turn a hit deals an extra 2d10 Radiant damage (Improved Lunar Radiance).')
	return notes
}

/**
 * D528: what the druid's running spells, class features and worn items add to the form's attacks. The stat block's
 * attacks are prose, so this stands above them. Wild Shape (XPHB): a spell already cast goes on, equipment that merges has no effect.
 */
export function wildShapeAttackNotes(beast: Beast, riders: readonly AttackRider[], itemNotes: readonly string[]): string[] {
	if (!JSON.stringify([beast.action, beast.bonus]).includes('{@atkr')) return []
	return [...riderNotesFor(FORM_ATTACK, riders), ...itemNotes.map((note) => `${note}, only while the form wears the item. An item merged into the form has no effect.`)]
}

const capitalized = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1)

/** What a flat bonus raises, in words; null for a target the stat block of a form has no number for. */
function formTargetLabel(target: FlatBonusTarget): string | null {
	if (target === 'armourClass') return 'AC'
	if (target === 'savingThrow') return 'saving throws'
	if (target === 'abilityCheck') return 'ability checks'
	if (target === 'initiative') return 'Initiative'
	const [kind, name] = target.split(':')
	if (kind === 'savingThrow') return `${capitalized(name)} saving throws`
	if (kind === 'skill') return SKILL_LABELS[name as Skill]
	if (kind === 'passive') return `passive ${SKILL_LABELS[name as Skill]}`
	return null
}

/** D529: the items in effect on the druid that the form's numbers leave out, in one line; empty without any. Wild Shape (XPHB): "Worn equipment functions as normal". */
export function wildShapeItemNotes(flat: readonly ItemFlatBonusGrant[], abilities: readonly ItemAbilityGrant[], proficiencies: readonly ItemProficiencyGrant[]): string[] {
	const byItem = new Map<string, Set<string>>()
	const add = (item: string, part: string) => byItem.set(item, (byItem.get(item) ?? new Set()).add(part))
	for (const { sourceName, target, amount, note, withheldReason, unresolvedReason } of flat) {
		const label = formTargetLabel(target)
		if (label === null || withheldReason !== undefined || unresolvedReason !== undefined) continue
		if (note !== undefined) add(sourceName, note)
		else if (amount !== 0) add(sourceName, `${signed(amount)} to ${label}`)
	}
	for (const { sourceName, ability, effect, withheldReason } of abilities) {
		if (!effect || withheldReason !== undefined) continue
		add(sourceName, effect.kind === 'set' ? `${capitalized(ability)} ${effect.score} if lower` : `${signed(effect.amount)} to ${capitalized(ability)}`)
	}
	for (const { sourceName, proficiency, withheldReason } of proficiencies) {
		if (withheldReason !== undefined) continue
		if (proficiency.kind === 'savingThrow') add(sourceName, `proficiency in ${capitalized(proficiency.ability)} saving throws`)
		if (proficiency.kind === 'skill') add(sourceName, `${proficiency.expertise ? 'Expertise' : 'proficiency'} in ${SKILL_LABELS[proficiency.skill as Skill] ?? proficiency.skill}`)
	}
	if (byItem.size === 0) return []
	const items = [...byItem].map(([item, parts]) => `${item} (${[...parts].join(', ')})`)
	return [`Not included: ${items.join('; ')}. An item counts only while the form wears it. An item merged into the form has no effect.`]
}
