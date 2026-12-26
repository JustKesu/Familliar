import { ABILITIES, type Ability } from '../abilities/abilityScores'
import { ALL_SKILLS } from '../classSkills/classSkillData'
import {
	featAbilityChoiceOptions,
	featSpellcastingAbilityOptions,
	isMagicInitiateFamily,
	loadFeatProficiencyChoice,
	magicInitiateFixedClass,
	MAGIC_INITIATE_ABILITY_OPTIONS,
	MAGIC_INITIATE_CLASS_OPTIONS,
	type FeatEntry,
} from '../featAsi/featAsiData'
import { featAsiChoiceProblem, featAsiLevelOffers, featAsiLevels, type FeatAsiStepData, type GrantedFeat } from '../featAsi/featAsiLevels'
import type { FeatRef } from '../featAsi/featInstances'
import { isCompleteFeatAsiChoice } from '../creation/wizardState'
import { loadClassSpellList } from '../spells/classSpellListData'
import {
	filterChoiceRequiredCounts,
	isFilterChoiceFeat,
	isNamedBlockFeat,
	loadFilterChoiceFeatShape,
	loadNamedBlockOptions,
	loadSlotCandidates,
	type SpellChoiceSlot,
} from '../spells/featSpellChoiceData'
import type { Character, FeatAsiChoice, FeatChoiceDetails } from '../storage/character'
import { nameKey, type NamePicker } from './namePicker'

export const CANTRIP_DEFAULTS = ['Fire Bolt', 'Sacred Flame', 'Eldritch Blast', 'Vicious Mockery', 'Produce Flame', 'Guidance', 'Minor Illusion', 'Mage Hand', 'Prestidigitation', 'Light']
export const SPELL_DEFAULTS = ['Shield', 'Healing Word', 'Cure Wounds', 'Bless', 'Hex', "Hunter's Mark", 'Misty Step', 'Counterspell', 'Fireball', 'Spirit Guardians', 'Banishment', 'Wall of Force']

/** What the NPC already has, so no two choices give the same thing. */
export interface NpcHeld {
	skills: Set<string>
	expertise: Set<string>
	tools: Set<string>
	languages: Set<string>
	/** nameKey of every spell the NPC has from any source. */
	spells: Set<string>
	magicInitiateLists: Set<string>
	abilityOrder: readonly Ability[]
	classSaves: readonly Ability[]
}

export const withoutHeld = <T extends string | { name: string }>(options: readonly T[], held: ReadonlySet<string>): T[] =>
	options.filter((option) => !held.has(nameKey(typeof option === 'string' ? option : option.name)))

const ref = ({ name, source }: { name: string; source: string }) => ({ name, source })

const bestAbility = (options: readonly Ability[], held: NpcHeld): Ability => held.abilityOrder.find((ability) => options.includes(ability)) ?? options[0]!

async function pickSlotSpells(label: string, slot: SpellChoiceSlot | null, count: number, picker: NamePicker, held: NpcHeld, defaults: readonly string[]) {
	if (!slot || count === 0) return []
	const picked = picker.pick(label, withoutHeld(await loadSlotCandidates(slot), held.spells), count, defaults).map(ref)
	picked.forEach((spell) => held.spells.add(nameKey(spell.name)))
	return picked
}

/** Every sub-choice a feat owes, whichever way the NPC got it; `entry` is absent only for the feats the feat list hides. */
export async function npcFeatDetails(feat: FeatRef, entry: FeatEntry | undefined, level: number, picker: NamePicker, held: NpcHeld): Promise<FeatChoiceDetails> {
	const details: FeatChoiceDetails = {}

	if (isMagicInitiateFamily(feat)) {
		const fixed = magicInitiateFixedClass(feat)
		const open = MAGIC_INITIATE_CLASS_OPTIONS.filter((option) => !held.magicInitiateLists.has(option.className))
		const list = fixed ?? picker.pick('Magic Initiate spell list', open.map((option) => ({ ...option, name: option.className })), 1)[0]
		if (!list) return details
		const spells = await loadClassSpellList(list.className, list.classSource)
		const cantrips = picker.pick(`Cantrips from ${feat.name} (${list.className})`, withoutHeld(spells.filter((spell) => spell.level === 0), held.spells), 2, CANTRIP_DEFAULTS)
		const [spell] = picker.pick(`Level 1 spell from ${feat.name} (${list.className})`, withoutHeld(spells.filter((candidate) => candidate.level === 1), held.spells), 1, SPELL_DEFAULTS)
		held.magicInitiateLists.add(list.className)
		for (const picked of [...cantrips, ...(spell ? [spell] : [])]) held.spells.add(nameKey(picked.name))
		return {
			chosenAbility: bestAbility(MAGIC_INITIATE_ABILITY_OPTIONS, held),
			magicInitiate: { className: list.className, classSource: list.classSource, cantrips: cantrips.map(ref), spell: spell ? ref(spell) : null },
		}
	}

	if (isNamedBlockFeat(feat)) {
		const [block] = picker.pick(`${feat.name} option`, await loadNamedBlockOptions(feat.name, feat.source), 1)
		if (block) details.blockName = block.name
		details.chosenAbility = bestAbility(MAGIC_INITIATE_ABILITY_OPTIONS, held)
	}
	if (isFilterChoiceFeat(feat)) {
		const shape = await loadFilterChoiceFeatShape(feat.name, feat.source, details.blockName)
		const counts = filterChoiceRequiredCounts(feat.name, feat.source, level) ?? { cantrips: 0, spells: 0 }
		details.filterChoiceSpells = {
			cantrips: await pickSlotSpells(`Cantrips from ${feat.name}`, shape.cantripSlot, counts.cantrips, picker, held, CANTRIP_DEFAULTS),
			spells: await pickSlotSpells(`Spells from ${feat.name}`, shape.spellSlot, counts.spells, picker, held, SPELL_DEFAULTS),
		}
	}

	const abilities = entry ? (featAbilityChoiceOptions(entry) ?? featSpellcastingAbilityOptions(entry)) : null
	if (abilities && details.chosenAbility === undefined) {
		// Resilient on a save the class already gives would do nothing for the save.
		const useful = feat.name === 'Resilient' ? abilities.filter((ability) => !held.classSaves.includes(ability)) : abilities
		details.chosenAbility = bestAbility(useful.length > 0 ? useful : abilities, held)
	}

	const choice = await loadFeatProficiencyChoice(feat.name, feat.source)
	if (choice) {
		const { shape } = choice
		shape.fixedSkills.forEach((skill) => held.skills.add(skill))
		const skills = shape.skills ? picker.pick(`Skills from ${feat.name}`, shape.skills.from.filter((skill) => !held.skills.has(skill)), shape.skills.count) : []
		skills.push(...picker.pick(`Skills from ${feat.name}`, shape.skillsOrTools > 0 ? ALL_SKILLS.filter((skill) => !held.skills.has(skill)) : [], shape.skillsOrTools))
		skills.forEach((skill) => held.skills.add(skill))
		const tools = shape.tools ? picker.pick(`Tools from ${feat.name}`, withoutHeld(choice.toolOptions, held.tools), shape.tools.count) : []
		tools.forEach((tool) => held.tools.add(nameKey(tool)))
		const languages = picker.pick(`Languages from ${feat.name}`, withoutHeld(choice.languages, held.languages), shape.languages).map(ref)
		languages.forEach((language) => held.languages.add(nameKey(language.name)))
		const expertise = picker.pick(`Expertise from ${feat.name}`, [...held.skills].filter((skill) => !held.expertise.has(skill)), shape.expertise)
		expertise.forEach((skill) => held.expertise.add(skill))
		const proficiencies = {
			...(skills.length > 0 ? { skills } : {}),
			...(tools.length > 0 ? { tools } : {}),
			...(languages.length > 0 ? { languages } : {}),
			...(expertise.length > 0 ? { expertise } : {}),
		}
		if (Object.keys(proficiencies).length > 0) details.proficiencies = proficiencies
	}
	return details
}

/** D20: +2 to the first ability that has room, or +1 to the first two; an odd score is evened out first. */
function abilityIncrease(level: number, scores: Partial<Record<Ability, number>>, order: readonly Ability[]): FeatAsiChoice {
	const open = order.filter((ability) => (scores[ability] ?? 20) < 20)
	const [first, ...rest] = open.length > 0 ? open : ABILITIES
	const score = scores[first!] ?? 10
	if (score <= 18 && score % 2 === 0) return { level, kind: 'asi', increases: { [first!]: 2 } }
	const second = rest.slice(0, 3).find((ability) => (scores[ability] ?? 10) % 2 === 1) ?? rest[0]
	return { level, kind: 'asi', increases: second ? { [first!]: 1, [second]: 1 } : { [first!]: 2 } }
}

const FEAT_LABEL = 'Feats'
const BOON_LABEL = 'Epic Boon'

/**
 * One choice per grant level, lowest first. A wanted feat is taken at the first level it is legal at;
 * a level with none left becomes an ability score increase, a level 19 one an Epic Boon.
 */
export async function npcFeatAsiChoices(input: {
	data: FeatAsiStepData
	granted: readonly GrantedFeat[]
	/** The draft without its ASI / feat choices. */
	draft: Character
	level: number
	picker: NamePicker
	held: NpcHeld
}): Promise<FeatAsiChoice[]> {
	const { data, granted, draft, level, picker, held } = input
	const choices: FeatAsiChoice[] = []
	for (const grant of data.grants) {
		const levels = featAsiLevels(data, choices, granted, draft)
		const legal = featAsiLevelOffers(levels, grant.level)
			.filter((offer) => offer.result.eligible && !offer.held)
			.map((offer) => offer.feat)
		const isBoon = grant.kind === 'epicBoon'
		const boons = legal.filter((feat) => feat.category === 'EB')
		const general = legal.filter((feat) => feat.category !== 'EB')
		picker.offer(isBoon ? BOON_LABEL : FEAT_LABEL, isBoon ? boons : general, 1)
		const candidates = [...picker.ranked(isBoon ? [...boons, ...general] : legal).filter((feat) => picker.wants(feat)), ...(isBoon ? boons : [])]
		let taken: FeatAsiChoice | undefined
		for (const feat of candidates) {
			const trial = await feasibleFeat(feat, grant.level)
			if (!trial) continue
			const choice: FeatAsiChoice = { level: grant.level, kind: 'feat', name: feat.name, source: feat.source, ...(await npcFeatDetails(feat, feat, level, picker, { ...held, abilityOrder: [trial, ...held.abilityOrder] })) }
			if (!isCompleteFeatAsiChoice(choice, data.featsRequiringAbilityChoice, level)) continue
			taken = choice
			picker.use(feat)
			break
		}
		choices.push(taken ?? abilityIncrease(grant.level, levels.scoresBelow(grant.level), held.abilityOrder))

		/** The ability the feat's own bonus fits under the cap with; the first of the order for a feat without one; null when the feat cannot be taken. */
		async function feasibleFeat(feat: FeatEntry, at: number): Promise<Ability | null> {
			const options = featAbilityChoiceOptions(feat)
			const preferred = feat.name === 'Resilient' ? held.abilityOrder.filter((ability) => !held.classSaves.includes(ability)) : held.abilityOrder
			const order = options ? preferred.filter((ability) => options.includes(ability)) : [held.abilityOrder[0]!]
			for (const ability of order) {
				const choice: FeatAsiChoice = { level: at, kind: 'feat', name: feat.name, source: feat.source, ...(options ? { chosenAbility: ability } : {}) }
				if (featAsiChoiceProblem(featAsiLevels(data, [...choices, choice], granted, draft), choice) === null) return ability
			}
			return null
		}
	}
	return choices
}
