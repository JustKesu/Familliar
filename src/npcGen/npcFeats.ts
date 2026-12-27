import { ABILITIES, type Ability } from '../abilities/abilityScores'
import { upgradesHeldSkill } from '../calculation/featEffects'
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
import { featOptionChoice } from '../featAsi/featOptionChoices'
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
import { nameKey, WEAPON_MASTER_LABEL, type NamePicker } from './namePicker'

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

const names = (picks: readonly { name: string }[] | undefined): string[] => (picks ?? []).map((pick) => pick.name)

/** A change: what the feat's own choices took before, under the labels `npcFeatDetails` and the build use. */
export function hadByFeat(picker: NamePicker, feat: FeatRef & FeatChoiceDetails): void {
	const { magicInitiate, filterChoiceSpells, proficiencies } = feat
	if (magicInitiate) {
		picker.had('Magic Initiate spell list', [magicInitiate.className])
		picker.had(`Cantrips from ${feat.name} (${magicInitiate.className})`, names(magicInitiate.cantrips))
		picker.had(`Level 1 spell from ${feat.name} (${magicInitiate.className})`, [magicInitiate.spell?.name])
	}
	picker.had(`${feat.name} option`, [feat.blockName])
	picker.had(`Cantrips from ${feat.name}`, names(filterChoiceSpells?.cantrips))
	picker.had(`Spells from ${feat.name}`, names(filterChoiceSpells?.spells))
	picker.had(`Skills from ${feat.name}`, proficiencies?.skills)
	picker.had(`Tools from ${feat.name}`, proficiencies?.tools)
	picker.had(`Languages from ${feat.name}`, names(proficiencies?.languages))
	picker.had(`Expertise from ${feat.name}`, proficiencies?.expertise)
	picker.had(WEAPON_MASTER_LABEL, [feat.masteryWeapon])
	picker.had(`Damage type from ${feat.name}`, [feat.damageType])
	const options = featOptionChoice(feat)
	if (options) picker.had(`${options.label} from ${feat.name}`, names(feat.options))
}

const sameFeat = (a: FeatRef, b: FeatRef): boolean => a.name === b.name && a.source === b.source

export const previousAbility = (feat: FeatRef, before: readonly (FeatRef & FeatChoiceDetails)[] | undefined): Ability | undefined => before?.find((other) => sameFeat(other, feat))?.chosenAbility

/** Every sub-choice a feat owes, whichever way the NPC got it; `entry` is absent only for the feats the feat list hides. */
export async function npcFeatDetails(feat: FeatRef, entry: FeatEntry | undefined, level: number, picker: NamePicker, before: NpcHeld, keptAbility?: Ability): Promise<FeatChoiceDetails> {
	const held = keptAbility ? { ...before, abilityOrder: [keptAbility, ...before.abilityOrder] } : before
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
		const label = `Skills from ${feat.name}`
		const upgradable = upgradesHeldSkill(feat) ? (shape.skills?.from ?? []).filter((skill) => held.skills.has(skill) && !held.expertise.has(skill)) : []
		const fresh = (shape.skills?.from ?? []).filter((skill) => !held.skills.has(skill))
		// D501: Keen Mind or Observant turns a held skill into Expertise; taken when it had one before or no new skill is left.
		const offered = [...fresh, ...upgradable.filter((skill) => fresh.length === 0 || picker.hadAt(label).includes(skill))]
		const skills = shape.skills ? picker.pick(label, offered, shape.skills.count) : []
		skills.filter((skill) => upgradable.includes(skill)).forEach((skill) => held.expertise.add(skill))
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

/** `names` without one entry per name in `taken`: a repeatable feat counts as often as it stands there. */
function without(names: readonly string[], taken: readonly string[]): string[] {
	const left = taken.map(nameKey)
	return names.filter((name) => {
		const at = left.indexOf(nameKey(name))
		if (at !== -1) left.splice(at, 1)
		return at === -1
	})
}

/**
 * A change: which feats are tried at each level. A level keeps its own choice; a feat the answer adds goes to a new level first,
 * then in place of a feat the answer left out, then of an ability score increase.
 */
function changePlan(grants: FeatAsiStepData['grants'], before: readonly FeatAsiChoice[], picker: NamePicker) {
	const labelAt = new Map(grants.map((grant) => [grant.level, grant.kind === 'epicBoon' ? BOON_LABEL : FEAT_LABEL]))
	const fresh = new Map<string, string[]>()
	const rank = new Map<number, number>()
	for (const label of [FEAT_LABEL, BOON_LABEL]) {
		const levels = grants.map((grant) => grant.level).filter((level) => labelAt.get(level) === label)
		const own = before.flatMap((choice) => (choice.kind === 'feat' && levels.includes(choice.level) ? [choice.name] : []))
		const asked = picker.askedAt(label)
		fresh.set(label, without(asked, own))
		const repeated = without(own, without(own, asked))
		for (const level of levels) {
			const choice = before.find((other) => other.level === level)
			if (!choice) rank.set(level, 0)
			else if (choice.kind === 'asi') rank.set(level, 2)
			else {
				const at = repeated.findIndex((name) => nameKey(name) === nameKey(choice.name))
				if (at === -1) rank.set(level, 1)
				else repeated.splice(at, 1)
			}
		}
	}
	return {
		namesAt(level: number): string[] {
			const label = labelAt.get(level)!
			const left = fresh.get(label)!
			const own = before.flatMap((choice) => (choice.level === level && choice.kind === 'feat' ? [choice.name] : []))
			const mine = rank.get(level)
			// Higher levels that suit a new feat better than this one keep their claim on it.
			const better = [...rank].filter(([other, value]) => other > level && labelAt.get(other) === label && mine !== undefined && value < mine).length
			return mine !== undefined && left.length > better ? [...left, ...own] : own
		},
		take(level: number, name: string): void {
			const label = labelAt.get(level)!
			const own = before.some((choice) => choice.level === level && choice.kind === 'feat' && nameKey(choice.name) === nameKey(name))
			if (!own) fresh.set(label, without(fresh.get(label)!, [name]))
		},
	}
}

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
	/** A change: the stored choices; `sameAbilities` = the ability priority stands, so the increases do too. */
	previous?: { choices: readonly FeatAsiChoice[]; sameAbilities: boolean }
}): Promise<FeatAsiChoice[]> {
	const { data, granted, draft, level, picker, held, previous } = input
	const choices: FeatAsiChoice[] = []
	if (previous) {
		const feats = previous.choices.flatMap((choice) => (choice.kind === 'feat' ? [choice] : []))
		const isBoon = (level: number) => data.grants.some((grant) => grant.level === level && grant.kind === 'epicBoon')
		picker.had(FEAT_LABEL, names(feats.filter((feat) => !isBoon(feat.level))))
		picker.had(BOON_LABEL, names(feats.filter((feat) => isBoon(feat.level))))
	}
	const plan = previous && changePlan(data.grants, previous.choices, picker)
	/** A repeatable feat fills one level per time it was asked for, not every level. */
	const timesLeft = (feat: FeatEntry) => Math.max(1, [...picker.askedAt(FEAT_LABEL), ...picker.askedAt(BOON_LABEL)].filter((name) => nameKey(name) === nameKey(feat.name)).length) - choices.filter((choice) => choice.kind === 'feat' && sameFeat(choice, feat)).length
	for (const grant of data.grants) {
		const levels = featAsiLevels(data, choices, granted, draft)
		const legal = featAsiLevelOffers(levels, grant.level)
			.filter((offer) => offer.result.eligible && !offer.held)
			.map((offer) => offer.feat)
		const isBoon = grant.kind === 'epicBoon'
		const boons = legal.filter((feat) => feat.category === 'EB')
		const general = legal.filter((feat) => feat.category !== 'EB')
		picker.offer(isBoon ? BOON_LABEL : FEAT_LABEL, isBoon ? boons : general, 1)
		const before = previous?.choices.find((choice) => choice.level === grant.level)
		const planned = plan?.namesAt(grant.level).flatMap((name) => legal.filter((feat) => nameKey(feat.name) === nameKey(name)).sort((a, b) => Number(isBefore(b)) - Number(isBefore(a))))
		const wanted = planned ?? picker.ranked(isBoon ? [...boons, ...general] : legal).filter((feat) => picker.wants(feat) && timesLeft(feat) > 0)
		const candidates = [...wanted, ...(isBoon && before?.kind !== 'asi' ? boons : [])]
		let taken: FeatAsiChoice | undefined
		for (const feat of candidates) {
			const trial = await feasibleFeat(feat, grant.level, isBefore(feat) && before?.kind === 'feat' && previous?.sameAbilities ? before.chosenAbility : undefined)
			if (!trial) continue
			const choice: FeatAsiChoice = { level: grant.level, kind: 'feat', name: feat.name, source: feat.source, ...(await npcFeatDetails(feat, feat, level, picker, held, trial)) }
			if (!isCompleteFeatAsiChoice(choice, data.featsRequiringAbilityChoice, level)) continue
			taken = choice
			picker.use(feat)
			plan?.take(grant.level, feat.name)
			break
		}
		if (!taken && before?.kind === 'asi' && previous?.sameAbilities && featAsiChoiceProblem(featAsiLevels(data, [...choices, before], granted, draft), before) === null) taken = before
		choices.push(taken ?? abilityIncrease(grant.level, levels.scoresBelow(grant.level), held.abilityOrder))

		function isBefore(feat: FeatRef): boolean {
			return before?.kind === 'feat' && sameFeat(before, feat)
		}

		/** The ability the feat's own bonus fits under the cap with; the first of the order for a feat without one; null when the feat cannot be taken. */
		async function feasibleFeat(feat: FeatEntry, at: number, kept?: Ability): Promise<Ability | null> {
			const options = featAbilityChoiceOptions(feat)
			const preferred = feat.name === 'Resilient' ? held.abilityOrder.filter((ability) => !held.classSaves.includes(ability)) : held.abilityOrder
			const order = options ? [...(kept ? [kept] : []), ...preferred].filter((ability) => options.includes(ability)) : [kept ?? held.abilityOrder[0]!]
			for (const ability of order) {
				const choice: FeatAsiChoice = { level: at, kind: 'feat', name: feat.name, source: feat.source, ...(options ? { chosenAbility: ability } : {}) }
				if (featAsiChoiceProblem(featAsiLevels(data, [...choices, choice], granted, draft), choice) === null) return ability
			}
			return null
		}
	}
	return choices
}
