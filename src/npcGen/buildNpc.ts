import { ABILITIES, STANDARD_ARRAY, type Ability, type AbilityScores, type CharacterAbilityScores } from '../abilities/abilityScores'
import { abilityBonusDistributionToMap, type AbilityBonusDistribution } from '../backgrounds/abilityBonus'
import { loadBackgrounds } from '../backgrounds/backgroundData'
import { loadBeasts } from '../beasts/beastData'
import { wildShapeForms, wildShapeLimits } from '../beasts/wildShapeData'
import { ABILITY_ABBREVIATIONS } from '../calculation/abilityAbbreviations'
import { abilityModifier, computeAbilityScores } from '../calculation/abilityScores'
import { featFixedExpertiseSkills } from '../calculation/featEffects'
import { fixedAverage } from '../calculation/maxHitPoints'
import { computeSpellCounts } from '../calculation/spellCounts'
import { computeSpellSlots } from '../calculation/spellSlots'
import { areClassFeatureChoicesComplete, loadClassFeatureChoices } from '../classFeatureChoices/classFeatureChoiceData'
import { loadBaseClasses } from '../classes/classData'
import { loadClassSkillChoice } from '../classSkills/classSkillData'
import { subclassExpertiseSkills, subclassSkillChoiceCount, subclassSkillGrantsFor } from '../classSkills/subclassSkillGrants'
import { expertisePoolOf, featSkillSources, upgradedExpertise } from '../creation/expertisePool'
import { wizardMaxSpellLevel } from '../creation/wizardSpellbook'
import {
	emptyWizardData,
	isStepComplete,
	distributionFromBonusMap,
	saveCharacter,
	visibleSteps,
	wizardKenseiSlots,
	wizardSpeciesToolGrants,
	wizardSubclassSkillGrants,
	wizardToolGrants,
	type SubclassChoice,
	type WizardData,
	type WizardStepConditions,
} from '../creation/wizardState'
import { chosenDamageType, damageTypeChoicesFor, ENERGY_BOON, ENERGY_BOON_COUNT, ENERGY_BOON_TYPES, isEnergyBoon } from '../damageResponses/damageTypeChoices'
import { AFFINITY_SPELLS, affinityEntryFor, isDivineSoulClass } from '../divineSoul/divineSoul'
import { loadExpertiseEligibility } from '../expertise/expertiseData'
import { loadFeats } from '../featAsi/featAsiData'
import { featAsiLevels, grantedFeatsOf, invalidFeatAsiLevels, loadFeatAsiStepData } from '../featAsi/featAsiLevels'
import { backgroundOriginFeatFrom, featInstances, loadBackgroundOriginFeatLinks, type FeatRef } from '../featAsi/featInstances'
import { loadSpeciesGrantsOriginFeat, originFeatsOf } from '../featAsi/speciesOriginFeat'
import { fightingStyleOptions, loadFightingStyleGrantLevel } from '../fightingStyle/fightingStyleData'
import { genieEntryFor, isGenieClass } from '../genie/genie'
import { isArmorerClass } from '../armorer/armorModel'
import { isLandClass, landEntryFor } from '../land/land'
import { loadCharacterMaxHp } from '../hitPoints/hpDefault'
import { isValidHitPointEntry } from '../hitPoints/hitPointEntry'
import {
	buildStartingInventory,
	categoryPickKey,
	findOption,
	loadBackgroundStartingEquipment,
	loadClassStartingEquipment,
	loadEquipmentCategoryItems,
	missingCategoryPicks,
	type StartingEquipmentOffer,
	type StartingEquipmentOption,
} from '../inventory/startingEquipmentData'
import { hasElegantCourtier, loadKenseiWeaponOptions } from '../kensei/kensei'
import { classFeatureLanguageGrantsFor, FEATURE_LANGUAGE_TYPES, featureLanguageOptions, featureLanguageSlotCount } from '../languages/classFeatureLanguages'
import { AUTOMATIC_LANGUAGE, CHOSEN_LANGUAGE_COUNT, loadLanguages } from '../languages/languageData'
import { loadMasteryCountFor, loadMasteryWeaponsFor } from '../masteries/masteryData'
import { ELEMENTAL_ADEPT_TYPES, featOptionChoice, isElementalAdept } from '../featAsi/featOptionChoices'
import { loadFeatOptionPool } from '../featAsi/featOptionPool'
import { isWeaponMasterFeat } from '../masteries/weaponMaster'
import { loadWeaponMasterPool } from '../masteries/weaponMasterPool'
import {
	areClassOptionalFeaturesComplete,
	evaluateClassOptionalFeatureGroups,
	loadClassOptionalFeatureGroups,
	loadOptionalFeatureChoicesFor,
	subclassOptionPrerequisites,
} from '../optionalFeatures/optionalFeatureData'
import { loadPickSourceLookup } from '../optionalFeatures/pickSources'
import { hasSpellbook } from '../sheet/manageSpellsData'
import { loadFeatEffectEntries, loadSavingThrowClassData } from '../sheet/sheetData'
import { loadSpeciesSizeOptions } from '../species/speciesSizeData'
import { loadSpeciesSkillProficiencies } from '../speciesSkills/speciesSkillData'
import { preparedSubclassGrants } from '../spells/alsoCastableWithSlot'
import { expandedSpellListClassFor, spellListClassFor, type ClassSpellListSpell } from '../spells/classSpellListData'
import { loadClassSpellPool } from '../spells/classSpellPool'
import { filterChoiceRequiredCountsByName, loadFilterChoiceFeatShape, loadSlotCandidates } from '../spells/featSpellChoiceData'
import { loadFeatGrantedSpells } from '../spells/featSpells'
import { loadOptionalFeatureSlotCandidates, loadOptionalFeatureSpellChoiceShape } from '../spells/optionalFeatureSpellChoiceData'
import { loadOptionalFeatureGrantedSpells } from '../spells/optionalFeatureSpells'
import { loadRaceSpells } from '../spells/raceSpells'
import { loadSpeciesCantripChoice } from '../spells/speciesCantripData'
import { loadSpeciesSpellcastingAbilityChoice } from '../spells/speciesSpellcastingAbilityData'
import { loadSpellCountClassData } from '../spells/spellCountClassData'
import { damagingAttackCantripsAmong, damagingCantripsAmong, findSpellDetail, loadSpellDetails } from '../spells/spellDetailData'
import { filterSpellsByLevel } from '../spells/spellLevelFilter'
import { loadSpellSlotsClassData } from '../spells/spellSlotsClassData'
import { loadClassAlwaysPreparedSpells, loadSubclassAlwaysPreparedSpells } from '../spells/subclassPreparedSpells'
import { isSavantSubclass, isSubclassSpellChoice, loadSubclassSpellChoiceOffers } from '../spells/subclassSpellChoiceData'
import { bookPickKindFor, isBookPick, SPELL_MASTERY_LEVEL, withClassBookPicks, type BookPickKind, type BookPicks } from '../spells/wizardBookPicks'
import { ARMOR_MODELS, choiceNames, CIRCLE_LANDS, fightingStyleFor, DIVINE_SOUL_AFFINITIES, GENIE_KINDS, type AbilityBonusMap, type Character, type CharacterClass, type CharacterGrantedFeat, type CharacterHitPointLevel, type CharacterInventoryItem, type CharacterOptionalFeatureChoice } from '../storage/character'
import { CharacterStore, type CharacterCreateInput } from '../storage/characterStore'
import { loadSubclassLevelFor } from '../subclass/subclassData'
import { isKhoravar } from '../toolProficiencies/speciesToolChoices'
import { loadToolCategoryOptions } from '../toolProficiencies/toolProficiencyData'
import { NamePicker, nameKey, WEAPON_MASTER_LABEL, type NpcOffer } from './namePicker'
import { CANTRIP_DEFAULTS, hadByFeat, previousAbility, npcFeatAsiChoices, npcFeatDetails, SPELL_DEFAULTS, withoutHeld, type NpcHeld } from './npcFeats'
import { enchantGear, equipNpc, npcItemCounts, pickNpcMagicItems, playerItemCounts, startingCopperAtLevel, withHandBonuses, type HandBonus } from './npcGear'

export interface NpcPlan {
	name: string
	level: number
	className: string
	classSource: string
	/** Ignored below the class's subclass level. */
	subclass: SubclassChoice | null
	species: { name: string; source: string }
	background: { name: string; source: string }
	/** All six, most important first. */
	abilityPriority: readonly Ability[]
	/** Set by a change that keeps the priority, so hand-edited scores survive it. */
	abilityScores?: CharacterAbilityScores
	/** The same for the background's bonus and the hit dice; an entry this background or class does not allow is ignored. */
	abilityBonus?: AbilityBonusMap
	hitPointLevels?: CharacterHitPointLevel[]
	/** D471: a player character gets the book's starting items and gold for its level, an NPC the D467 counts. */
	forPlayer?: boolean
	/** Every name the NPC should have, whatever kind it is, in order of preference. */
	wanted: readonly string[]
	/** The names the AI gave to each choice, by its label. */
	asked?: ReadonlyMap<string, readonly string[]>
	/** A change: the character as stored, so each choice keeps what it took. */
	previous?: Character
	/** A change: the names in its spellbook, so a Savant's slot does not take one of them. */
	bookSpells?: readonly string[]
	/** A change: what the DM added on the sheet by hand and no choice of the build covers. */
	kept?: { items: CharacterInventoryItem[]; feats: CharacterGrantedFeat[]; bonuses?: HandBonus[] }
}

export interface NpcBuild {
	input: CharacterCreateInput
	offers: NpcOffer[]
	/** Wanted names no legal choice took. */
	unused: string[]
	/** The magic items it was given, by name. */
	magicItems: string[]
}

// The first of these that the class offers beats the alphabetical first when the plan names none.
const STYLE_DEFAULTS = ['Defense', 'Archery', 'Dueling']
const OPTION_DEFAULTS = ['Agonizing Blast', 'Pact of the Tome', 'Devil\'s Sight', 'Quickened Spell', 'Subtle Spell', 'Trip Attack', 'Riposte', 'Precision Attack']
const MASTERY_DEFAULTS = ['Magic Missile', 'Thunderwave', 'Mirror Image', 'Scorching Ray', 'Invisibility']
const PREPARED = 'Prepared spells'
const EXPERTISE_DEFAULTS = ['stealth', 'perception']

/** Spells from the highest level down, one per level at a time, so a plan without enough names still gets a spread; Player's Handbook spells first. */
function spreadByLevel(spells: readonly ClassSpellListSpell[]): ClassSpellListSpell[] {
	const byLevel = new Map<number, ClassSpellListSpell[]>()
	for (const spell of [...spells].sort((a, b) => b.level - a.level || Number(a.viaVariant || a.source !== 'XPHB') - Number(b.viaVariant || b.source !== 'XPHB'))) byLevel.set(spell.level, [...(byLevel.get(spell.level) ?? []), spell])
	const rows = [...byLevel.values()]
	const longest = Math.max(0, ...rows.map((row) => row.length))
	return Array.from({ length: longest }, (_, index) => rows.flatMap((row) => (row[index] ? [row[index]] : []))).flat()
}

/** D423: how many spells of `spellLevel` or higher a book can hold by `wizardLevel`: two per Wizard level that has slots for them. */
function bookRoom(spellLevel: number, wizardLevel: number): number {
	return spellLevel === 1 ? 6 + 2 * (wizardLevel - 1) : 2 * Math.max(0, wizardLevel - (2 * spellLevel - 1) + 1)
}

function pickSpellbook(ranked: readonly ClassSpellListSpell[], wizardLevel: number): ClassSpellListSpell[] {
	const size = bookRoom(1, wizardLevel)
	const book: ClassSpellListSpell[] = []
	for (const spell of ranked) {
		if (book.length === size) break
		const fits = Array.from({ length: spell.level }, (_, index) => index + 1).every((level) => book.filter((other) => other.level >= level).length < bookRoom(level, wizardLevel))
		if (fits) book.push(spell)
	}
	return book
}

const optionText = (option: StartingEquipmentOption): string => option.elements.map((element) => element.label).join(', ')

/** Runs the wizard's own steps without its screens: every choice is legal for this character, the numbers stay with the calculation layer (D466). */
export async function buildNpc(plan: NpcPlan): Promise<NpcBuild> {
	const { level, className, classSource, species, previous } = plan
	const picker = new NamePicker(plan.wanted, plan.asked)
	const data: WizardData = { ...emptyWizardData(), name: plan.name.trim() || className, classChoice: { className, classSource, level }, speciesChoice: { name: species.name, source: species.source } }

	const [baseClasses, subclassLevel, backgrounds, originLinks, feats, featEffects, saveData] = await Promise.all([
		loadBaseClasses(),
		loadSubclassLevelFor(className, classSource),
		loadBackgrounds(),
		loadBackgroundOriginFeatLinks(),
		loadFeats(),
		loadFeatEffectEntries(),
		loadSavingThrowClassData(),
	])
	const hitDie = baseClasses.find((entry) => entry.name === className && entry.source === classSource)?.hd.faces
	const background = backgrounds.find((entry) => entry.name === plan.background.name && entry.source === plan.background.source)
	if (hitDie === undefined || !background) throw new Error(`Class or background not found: ${className}, ${plan.background.name}.`)
	const hasSubclass = subclassLevel !== null && level >= subclassLevel
	data.subclass = hasSubclass ? plan.subclass : null
	const cls: CharacterClass = { className, classSource, subclass: data.subclass?.name ?? null, level }

	const abilityOrder = [...plan.abilityPriority, ...ABILITIES].filter((ability, index, all) => all.indexOf(ability) === index)
	data.abilityScores = plan.abilityScores ?? {
		method: 'standardArray',
		scores: Object.fromEntries(abilityOrder.map((ability, index) => [ability, STANDARD_ARRAY[index]!])) as AbilityScores,
	}
	const [plusTwo, plusOne] = abilityOrder.filter((ability) => background.abilityChoices.includes(ability))
	const ownBonus = abilityBonusDistributionToMap(distributionFromBonusMap(plan.abilityBonus), background.abilityChoices)
	const keepsBonus = ABILITIES.every((ability) => ownBonus[ability] === plan.abilityBonus?.[ability]) && Object.keys(ownBonus).length > 1
	const abilityBonusDistribution: AbilityBonusDistribution = (keepsBonus && distributionFromBonusMap(plan.abilityBonus)) || { mode: 'twoOne', plusTwo: plusTwo!, plusOne: plusOne! }
	const abilityBonus = abilityBonusDistributionToMap(abilityBonusDistribution, background.abilityChoices)
	data.backgroundChoice = { name: background.name, source: background.source, abilityBonus, abilityBonusDistribution }

	const classSaves = saveData.find((entry) => entry.className === className && entry.classSource === classSource)?.abilities ?? []
	const held: NpcHeld = {
		skills: new Set(background.skillProficiencies),
		expertise: new Set(),
		tools: new Set(),
		languages: new Set([nameKey(AUTOMATIC_LANGUAGE.name)]),
		spells: new Set(),
		magicInitiateLists: new Set(),
		abilityOrder,
		classSaves: ABILITIES.filter((ability) => classSaves.includes(ABILITY_ABBREVIATIONS[ability])),
	}
	const holdSpells = (spells: readonly { name: string }[]) => spells.forEach((spell) => held.spells.add(nameKey(spell.name)))
	/** Skills not held yet; one already held only when the list runs out, since the count is owed either way. */
	const pickSkills = (label: string, options: readonly string[], count: number): string[] => {
		const picked = picker.pick(label, options.filter((skill) => !held.skills.has(skill)), count)
		const rest = options.filter((skill) => !picked.includes(skill)).slice(0, count - picked.length)
		const all = [...picked, ...rest]
		all.forEach((skill) => held.skills.add(skill))
		return all
	}

	// Skills: the shortest lists first, so a class list never empties a subclass's.
	const heldGrants = subclassSkillGrantsFor([cls])
	heldGrants.forEach((grant) => grant.fixed?.forEach((skill) => held.skills.add(skill)))
	const speciesSkills = await loadSpeciesSkillProficiencies(species.name, species.source)
	if (speciesSkills?.kind === 'fixed') speciesSkills.skills.forEach((skill) => held.skills.add(skill))
	for (const grant of wizardSubclassSkillGrants(data, null)) {
		const label = `Skills from ${cls.subclass ?? className}`
		picker.had(label, previous?.subclassSkills?.filter((pick) => pick.grantedBy === grant.choice!.grantedBy).map((pick) => pick.name))
		const picks = pickSkills(label, grant.choice!.from, subclassSkillChoiceCount(grant))
		data.subclassSkills.push(...picks.map((name) => ({ grantedBy: grant.choice!.grantedBy, name })))
	}
	picker.had('Skills from the species', previous?.speciesSkills)
	data.speciesSkills = speciesSkills === null ? [] : speciesSkills.kind === 'fixed' ? speciesSkills.skills : pickSkills('Skills from the species', speciesSkills.options, speciesSkills.count)
	const classSkills = await loadClassSkillChoice(className, classSource)
	picker.had('Class skills', previous?.classSkills)
	data.classSkills = pickSkills('Class skills', classSkills.options, classSkills.count)
	if (isKhoravar(data.speciesChoice)) data.speciesExtraSkill = pickSkills('Skills from the species', classSkills.options, 1)[0] ?? null

	// Species
	const sizes = await loadSpeciesSizeOptions(species.name, species.source)
	if (sizes.length > 1) data.speciesSize = picker.pick('Size (S = Small, M = Medium)', sizes, 1, ['M'])[0]!
	const speciesAbilities = await loadSpeciesSpellcastingAbilityChoice(species.name, species.source)
	const keptAbility = plan.abilityScores && previous?.speciesSpellcastingAbility
	if (speciesAbilities) data.speciesSpellcastingAbility = [...(keptAbility ? [keptAbility] : []), ...abilityOrder].find((ability) => speciesAbilities.includes(ABILITY_ABBREVIATIONS[ability])) ?? null
	const speciesCantrips = await loadSpeciesCantripChoice(species.name, species.source)
	if (speciesCantrips) {
		picker.had('Cantrip from the species', previous && [previous.speciesCantrip?.name])
		const [cantrip] = picker.pick('Cantrip from the species', speciesCantrips.options, 1, CANTRIP_DEFAULTS)
		if (cantrip) data.speciesCantrip = { name: cantrip.name, source: cantrip.source }
	}

	// Tools and languages
	const holdTool = (name: string) => held.tools.add(nameKey(name))
	picker.had('Tool from the background', previous && [previous.background?.toolProficiency])
	data.backgroundToolProficiency =
		background.toolProficiency.kind === 'named'
			? background.toolProficiency.name
			: (picker.pick('Tool from the background', await loadToolCategoryOptions(background.toolProficiency.category), 1)[0] ?? null)
	if (data.backgroundToolProficiency) holdTool(data.backgroundToolProficiency)
	for (const grantedBy of [...wizardToolGrants(data, null), ...wizardSpeciesToolGrants(data, null)].map((grant) => grant.grantedBy)) {
		// Read again: an Artificer subclass's count follows the tools picked before it (D176).
		const grant = [...wizardToolGrants(data, null), ...wizardSpeciesToolGrants(data, null)].find((candidate) => candidate.grantedBy === grantedBy)
		if (!grant) continue
		grant.fixedTools?.forEach(holdTool)
		const options = grant.options ?? (await Promise.all(grant.categories.map(loadToolCategoryOptions))).flat()
		picker.had(`Tools from ${grant.owner}`, previous?.toolChoices?.filter((pick) => pick.grantedBy === grantedBy).map((pick) => pick.name))
		const tools = picker.pick(`Tools from ${grant.owner}`, withoutHeld(options, held.tools), grant.count)
		tools.forEach(holdTool)
		data.toolChoices.push(...tools.map((name) => ({ grantedBy: grant.grantedBy, name })))
	}
	const holdLanguages = (languages: readonly { name: string }[]) => languages.forEach((language) => held.languages.add(nameKey(language.name)))
	picker.had('Languages', previous?.languages?.filter((language) => language.grantedBy === 'creation').map((language) => language.name))
	data.languageChoice = picker.pick('Languages', await loadLanguages(), CHOSEN_LANGUAGE_COUNT, ['Elvish', 'Dwarvish'])
	holdLanguages(data.languageChoice)
	const allLanguages = await loadLanguages(FEATURE_LANGUAGE_TYPES)
	for (const grant of classFeatureLanguageGrantsFor([cls])) {
		if (grant.fixed) held.languages.add(nameKey(grant.fixed))
		if (!grant.choice) continue
		const { from, grantedBy } = grant.choice
		const known = [AUTOMATIC_LANGUAGE, ...data.languageChoice, ...data.featureLanguages].map((language) => language.name)
		const options = withoutHeld(featureLanguageOptions(allLanguages, new Set()), held.languages).filter((language) => !from || from.includes(language.name))
		picker.had(`Languages from ${grant.featureName}`, previous?.languages?.filter((language) => language.grantedBy === grantedBy).map((language) => language.name))
		const languages = picker.pick(`Languages from ${grant.featureName}`, options, featureLanguageSlotCount(grant, known))
		holdLanguages(languages)
		data.featureLanguages.push(...languages.map((language) => ({ name: language.name, source: language.source, grantedBy })))
	}

	// Class picks
	const featureChoices = await loadClassFeatureChoices(className, classSource, level)
	for (const choice of featureChoices) {
		picker.had(choice.featureName, previous?.classFeatureChoices?.filter((pick) => pick.featureName === choice.featureName).map((pick) => pick.optionName))
		const options = picker.pick(choice.featureName, choice.options.filter((option) => option.found), choice.count, ['Protector', 'Warden', 'Potent Spellcasting', ...SPELL_DEFAULTS])
		if (choice.spellLevel !== undefined) holdSpells(options)
		data.classFeatureChoices.push(
			...options.map((option) => ({
				className,
				classSource,
				featureName: choice.featureName,
				grantedAtLevel: choice.grantedAtLevel,
				optionName: option.name,
				...(option.source ? { optionSource: option.source } : {}),
			})),
		)
	}
	const styleLevel = await loadFightingStyleGrantLevel(className, classSource)
	const wantsStyle = styleLevel !== null && level >= styleLevel
	if (wantsStyle) {
		const before = fightingStyleFor(previous?.fightingStyles, cls)
		picker.had('Fighting Style', previous && [before?.name])
		const [style] = picker.pick('Fighting Style', await fightingStyleOptions(className, classSource), 1, STYLE_DEFAULTS)
		data.fightingStyle = style?.name ?? null
		const counts = style ? filterChoiceRequiredCountsByName(style.name, 1) : null
		if (style && counts) {
			const { cantripSlot } = await loadFilterChoiceFeatShape(style.name, style.source)
			if (before?.name === style.name) picker.had(`Cantrips from ${style.name}`, before.filterChoiceSpells?.cantrips.map((spell) => spell.name))
			const cantrips = cantripSlot ? picker.pick(`Cantrips from ${style.name}`, await loadSlotCandidates(cantripSlot), counts.cantrips, CANTRIP_DEFAULTS) : []
			holdSpells(cantrips)
			data.fightingStyleSpells = { cantrips: cantrips.map(({ name, source }) => ({ name, source })), spells: [] }
		}
	}
	const subclassOptions = data.subclass ? await loadOptionalFeatureChoicesFor(className, classSource, data.subclass.name, data.subclass.source, level) : null
	const ineligible = subclassOptions && data.subclass ? subclassOptions.options.filter((option) => !subclassOptionPrerequisites(option, className, level, data.subclass!.name).eligible).map((option) => option.name) : []
	if (subclassOptions) {
		const legal = subclassOptions.options.filter((option) => !ineligible.includes(option.name) && option.name !== data.fightingStyle)
		picker.had(`Options of ${data.subclass!.name}`, previous?.optionalFeatureChoices?.filter((entry) => entry.featureType === data.subclass!.featureType).flatMap((entry) => choiceNames(entry.choices)))
		data.optionalFeatureChoices = picker.pick(`Options of ${data.subclass!.name}`, legal, subclassOptions.count, [...STYLE_DEFAULTS, ...OPTION_DEFAULTS]).map((option) => option.name)
	}
	if (isGenieClass(cls)) data.genieKind = picker.pick('Genie kind', GENIE_KINDS, 1)[0]!
	if (isDivineSoulClass(cls)) data.divineSoulAffinity = picker.pick('Divine Soul affinity', DIVINE_SOUL_AFFINITIES, 1)[0]!

	const land = isLandClass(cls) ? picker.pick('Land', CIRCLE_LANDS, 1)[0]! : null
	const armorModel = isArmorerClass(cls) ? picker.pick('Armor model', ARMOR_MODELS, 1)[0]! : null

	// Spells the character has without choosing them
	const [slotData, countData] = await Promise.all([loadSpellSlotsClassData(), loadSpellCountClassData()])
	holdSpells(await loadClassAlwaysPreparedSpells(className, classSource, level))
	if (data.subclass) {
		const pactSlots = slotData.find((entry) => entry.className === className && entry.classSource === classSource)?.pactSlotsByLevel ?? undefined
		const chosenEntry = genieEntryFor(cls, data.genieKind) ?? landEntryFor(cls, land) ?? affinityEntryFor(cls, data.divineSoulAffinity)
		holdSpells(preparedSubclassGrants(await loadSubclassAlwaysPreparedSpells(data.subclass.name, data.subclass.source, className, classSource, level, pactSlots, chosenEntry), data.subclass.name))
		if (data.divineSoulAffinity) holdSpells([{ name: AFFINITY_SPELLS[data.divineSoulAffinity] }])
	}
	if (data.speciesCantrip) holdSpells([data.speciesCantrip])
	const speciesDraft: Character = { id: '', name: '', classes: [cls], species: data.speciesChoice! }
	holdSpells((await loadRaceSpells(speciesDraft)).spells)

	// Feats
	for (const feat of [...(previous?.grantedFeats ?? []), ...(previous?.featAsiChoices ?? [])]) if (!('kind' in feat) || feat.kind === 'feat') hadByFeat(picker, feat)
	let backgroundFeat = backgroundOriginFeatFrom(originLinks, background)
	if (background.originFeat === null) {
		if (previous?.background?.name === background.name) picker.had(`Dark Gift from ${background.name}`, [previous.background.originFeatOverride?.name])
		const [gift] = picker.pick(`Dark Gift from ${background.name}`, feats.filter((feat) => feat.category === 'DG'), 1)
		if (gift) backgroundFeat = data.backgroundOriginFeatOverride = { name: gift.name, source: gift.source }
	}
	const entryOf = (feat: FeatRef) => feats.find((entry) => entry.name === feat.name && entry.source === feat.source)
	const grantFeat = async (origin: 'background' | 'species', feat: FeatRef) => {
		const details = await npcFeatDetails(feat, entryOf(feat), level, picker, held, previousAbility(feat, previous?.grantedFeats))
		const granted: CharacterGrantedFeat = { origin, name: feat.name, source: feat.source, ...details }
		data.grantedFeats.push(granted)
	}
	if (backgroundFeat) await grantFeat('background', backgroundFeat)
	const speciesFeats = (await loadSpeciesGrantsOriginFeat(data.speciesChoice)) ? originFeatsOf(feats).filter((feat) => feat.repeatable || feat.name !== backgroundFeat?.name) : []
	picker.had('Origin feat from the species', previous?.grantedFeats?.filter((feat) => feat.origin === 'species').map((feat) => feat.name))
	const [speciesFeat] = picker.pick('Origin feat from the species', speciesFeats, 1, ['Alert', 'Tough'])
	if (speciesFeat) await grantFeat('species', speciesFeat)

	const draft = (): Character => ({
		id: '',
		name: data.name,
		classes: [cls],
		species: data.speciesChoice!,
		abilityScores: data.abilityScores!,
		abilityBonus,
		background: {
			name: background.name,
			source: background.source,
			skillProficiencies: background.skillProficiencies,
			toolProficiency: data.backgroundToolProficiency ?? '',
			...(data.backgroundOriginFeatOverride ? { originFeatOverride: data.backgroundOriginFeatOverride } : {}),
		},
		classFeatureChoices: data.classFeatureChoices,
		...(data.grantedFeats.length > 0 ? { grantedFeats: data.grantedFeats } : {}),
		...(data.featAsiChoices.length > 0 ? { featAsiChoices: data.featAsiChoices } : {}),
	})
	const featAsiData = await loadFeatAsiStepData(className, classSource, level, species.name, species.source, data.speciesSize, undefined, cls.subclass)
	const granted = grantedFeatsOf(backgroundFeat, [], [], speciesFeat ?? null)
	// A Fighting Style is a feat too: the one the class already gave is not a legal feat pick.
	const styleNames = [data.fightingStyle, ...data.optionalFeatureChoices].flatMap((name) => (name ? [name.toLowerCase()] : []))
	const featPool = { ...featAsiData, feats: featAsiData.feats.filter((feat) => !styleNames.includes(feat.name.toLowerCase())) }
	data.featAsiChoices = await npcFeatAsiChoices({ data: featPool, granted, draft: draft(), level, picker, held, ...(previous ? { previous: { choices: previous.featAsiChoices ?? [], sameAbilities: plan.abilityScores !== undefined } } : {}) })
	const featAsiChoicesValid = invalidFeatAsiLevels(featAsiLevels(featAsiData, data.featAsiChoices, granted, draft())).length === 0
	holdSpells(await loadFeatGrantedSpells(draft()))
	const instances = featInstances(draft(), backgroundFeat)

	if (hasElegantCourtier([cls]) && instances.some((feat) => feat.name === 'Resilient' && feat.chosenAbility === 'wisdom')) {
		data.elegantCourtierSave = previous?.elegantCourtierSave ?? (abilityOrder.find((ability) => ability === 'intelligence' || ability === 'charisma') as 'intelligence' | 'charisma')
	}
	const kenseiOptions = cls.subclass && wizardKenseiSlots(data, null).length > 0 ? await loadKenseiWeaponOptions() : []
	for (const slot of kenseiOptions.length > 0 ? wizardKenseiSlots(data, null) : []) {
		const options = kenseiOptions.filter((weapon) => (slot.kind === 'any' || weapon.ranged === (slot.kind === 'ranged')) && !data.kenseiWeapons.some((pick) => pick.name === weapon.name))
		const [weapon] = picker.pick('Kensei weapons', options, 1, ['Longsword', 'Longbow'])
		if (weapon) data.kenseiWeapons.push({ name: weapon.name, level: slot.level })
	}

	// Starting equipment, before the masteries so they go to the weapons actually carried
	const [classOffer, backgroundOffer, categoryItems] = await Promise.all([
		loadClassStartingEquipment(className, classSource),
		loadBackgroundStartingEquipment(background.name, background.source),
		loadEquipmentCategoryItems(),
	])
	const pickEquipment = (origin: 'class' | 'background', offer: StartingEquipmentOffer): string => {
		const useful = offer.options.filter((option) => option.elements.some((element) => element.kind !== 'coins'))
		const named = (useful.length > 0 ? useful : offer.options).map((option) => ({ option, name: optionText(option) }))
		// The background's one package is not a choice worth asking about.
		const chosen = (origin === 'class' ? picker.pick('Starting equipment', named, 1)[0] : named[0])!.option
		chosen.elements.forEach((element, index) => {
			if (element.kind !== 'category') return
			const items = element.categories.flatMap((category) => categoryItems[category])
			// The tool the character can use, when the package leaves the kind open.
			const usable = (candidate: { name: string }) => held.tools.has(nameKey(candidate.name))
			const ranked = picker.ranked(items)
			const carried = items.filter((candidate) => previous?.inventory?.some((row) => row.name === candidate.name && row.source === candidate.source))
			const item = carried.find(usable) ?? carried[0] ?? ranked.find(usable) ?? ranked[0]
			if (item) data.startingEquipment.categoryPicks[categoryPickKey(origin, chosen.key, index)] = item
		})
		return chosen.key
	}
	data.startingEquipment.classOptionKey = pickEquipment('class', classOffer)
	data.startingEquipment.backgroundOptionKey = pickEquipment('background', backgroundOffer)
	const starting = buildStartingInventory(classOffer, backgroundOffer, data.startingEquipment)

	const masteryCount = (await loadMasteryCountFor(className, classSource, level)) ?? 0
	if (masteryCount > 0) {
		const weapons = await loadMasteryWeaponsFor(className, classSource, instances)
		picker.had('Weapon masteries', previous && choiceNames(previous.masteries))
		data.masteries = picker.pick('Weapon masteries', weapons, masteryCount, starting.inventory.map((item) => item.name)).map((weapon) => weapon.name)
	}
	// D495: after the class picks, so Weapon Master adds a weapon instead of repeating one.
	for (const feat of [...data.featAsiChoices, ...data.grantedFeats]) {
		if (('kind' in feat && feat.kind === 'asi') || !isWeaponMasterFeat(feat)) continue
		const weapons = (await loadWeaponMasterPool())(draft()).filter((weapon) => !data.masteries.includes(weapon.name))
		const [weapon] = picker.pick(WEAPON_MASTER_LABEL, weapons, 1, starting.inventory.map((item) => item.name))
		if (weapon) feat.masteryWeapon = weapon.name
	}

	// Expertise
	const outsideFeats = [...data.classSkills, ...background.skillProficiencies, ...data.speciesSkills, ...(data.speciesExtraSkill ? [data.speciesExtraSkill] : []), ...data.subclassSkills.map((pick) => pick.name), ...heldGrants.flatMap((grant) => grant.fixed ?? [])].map((skill) => ({ skill, source: '' }))
	const fixedExpertise = [...subclassExpertiseSkills([cls], data.subclassSkills), ...instances.flatMap((feat) => featEffects.filter((entry) => entry.name === feat.name && entry.source === feat.source).flatMap(featFixedExpertiseSkills))]
	const eligibility = await loadExpertiseEligibility(className, classSource, level)
	const fixedFeatSkills = Object.fromEntries(
		featEffects.map((entry) => [`${entry.name}|${entry.source}`, (entry.skillProficiencies ?? []).flatMap((row) => Object.entries(row).flatMap(([skill, value]) => (value === true ? [skill] : [])))]),
	)
	fixedExpertise.push(...upgradedExpertise(instances, outsideFeats, fixedFeatSkills))
	const sourceSkills = outsideFeats
		.concat(featSkillSources(instances, fixedFeatSkills))
		.filter((entry, index, all) => all.findIndex((other) => other.skill === entry.skill) === index)
	const { pool: expertisePool } = expertisePoolOf({ sourceSkills, fixedExpertise, feats: instances, restrictedTo: eligibility?.restrictedTo, picked: [] })
	const expertiseRequiredCount = eligibility ? Math.min(eligibility.count, expertisePool.length) : null
	picker.had('Expertise', previous && choiceNames(previous.expertiseSkills))
	data.expertiseSkills = picker.pick('Expertise', expertisePool.map((entry) => entry.skill), expertiseRequiredCount ?? 0, EXPERTISE_DEFAULTS)

	// Spells
	const slots = computeSpellSlots(draft(), slotData)
	const counts = computeSpellCounts(draft(), countData)
	const slotsEntry = slots.status === 'known' ? slots.value[0] : undefined
	const countEntry = counts.status === 'known' ? counts.value[0] : undefined
	const savant = data.subclass !== null && isSavantSubclass(data.subclass.name, data.subclass.source)
	let savantSpells: { name: string; source: string; level: number }[] = []
	const spellDetails = await loadSpellDetails()
	const bookPicks: BookPicks = { mastery: [], signature: [] }
	const levelOf = (spell: { name: string; source: string }) => spellDetails.find((entry) => entry.name === spell.name && entry.source === spell.source)?.level ?? 1
	const subclassSpells = `Spells from ${data.subclass?.name}`
	picker.had(subclassSpells, previous?.subclassSpellChoices?.filter((choice) => choice.subclassName === data.subclass?.name).flatMap((choice) => choice.picks.map((pick) => pick.name)))
	const subclassSpellOffers = data.subclass && isSubclassSpellChoice(data.subclass) ? await loadSubclassSpellChoiceOffers(data.subclass.name, data.subclass.source, className, classSource, level) : []
	for (const { slot, candidates } of subclassSpellOffers) {
		// D479: a spell the stored book already holds stays the book's.
		const free = withoutHeld(candidates, held.spells)
			.map((spell) => ({ ...spell, level: levelOf(spell) }))
			.filter((spell) => !savant || !plan.bookSpells?.includes(spell.name))
		const [spell] = picker.pick(subclassSpells, free.sort((a, b) => b.level - a.level), 1, SPELL_DEFAULTS)
		if (!spell) continue
		holdSpells([spell])
		data.subclassSpellChoices.push({ grantedAtLevel: slot.grantedAtLevel, slotIndex: slot.slotIndex, name: spell.name, source: spell.source })
		if (savant) savantSpells = [...savantSpells, spell]
	}
	if (countEntry) {
		const list = spellListClassFor(className, classSource, cls.subclass)
		const expanded = expandedSpellListClassFor(cls.subclass)
		const pool = filterSpellsByLevel(
			await loadClassSpellPool({
				...list,
				...(expanded ? { expandedClassName: expanded.className, expandedClassSource: expanded.classSource } : {}),
				featChoices: instances.map(({ name, source }) => ({ name, source })),
				classLevel: level,
			}),
			slotsEntry,
		)
		const free = withoutHeld(pool, held.spells)
		const freeCantrips = free.filter((spell) => spell.level === 0)
		// Feats can use up a short list; the class still owes its count, so the rest repeats one the character has.
		const repeated = pool.filter((spell) => spell.level === 0 && !freeCantrips.includes(spell)).slice(0, Math.max(0, countEntry.cantripCount - freeCantrips.length))
		const spellsBefore = previous?.spellChoices?.flatMap((choice) => choice.spells.map((spell) => spell.name))
		picker.had('Cantrips', spellsBefore)
		const cantrips = picker.pick('Cantrips', spreadByLevel([...freeCantrips, ...repeated]), countEntry.cantripCount, CANTRIP_DEFAULTS)
		const leveled = spreadByLevel(free.filter((spell) => spell.level > 0))
		let prepared: { name: string; source: string; level: number }[]
		if (hasSpellbook(className, classSource)) {
			const writable = leveled.filter((spell) => spell.level <= wizardMaxSpellLevel(level))
			const label = 'Spellbook spells, the ones to prepare first'
			if (previous) picker.had(label, [...new Set([...(spellsBefore ?? []), ...(previous.spellbooks ?? []).flatMap((book) => book.spells.map((spell) => spell.name))])])
			picker.had(PREPARED, picker.reordered(label, writable))
			picker.offer(label, writable, bookRoom(1, level))
			const book = pickSpellbook(picker.ranked(writable, level >= SPELL_MASTERY_LEVEL ? [...SPELL_DEFAULTS, ...MASTERY_DEFAULTS] : SPELL_DEFAULTS, label), level)
			book.forEach((spell) => picker.use(spell))
			data.spellbook = book.map((spell) => ({ name: spell.name, source: spell.source, level: spell.level, origin: null }))
			// D425: both features take book spells and keep them prepared, so they leave the prepared count to others.
			const inBook = [...book, ...savantSpells]
			const bookPick = (kind: BookPickKind, label: string, spellLevel: number, count: number, defaults: readonly string[]) => {
				const options = inBook.filter((spell) => spell.level === spellLevel && bookPickKindFor(spellLevel, findSpellDetail(spellDetails, spell.name, spell.source)?.time ?? [], level) === kind)
				bookPicks[kind].push(...picker.pick(label, options, count, defaults).map(({ name, source }) => ({ name, source })))
			}
			bookPick('mastery', 'Spell Mastery, a level 1 spell to cast at will', 1, 1, MASTERY_DEFAULTS)
			bookPick('mastery', 'Spell Mastery, a level 2 spell to cast at will', 2, 1, MASTERY_DEFAULTS)
			bookPick('signature', 'Signature Spells', 3, 2, SPELL_DEFAULTS)
			const free = inBook.filter((spell) => !isBookPick(bookPicks, 'mastery', spell) && !isBookPick(bookPicks, 'signature', spell))
			prepared = picker.ranked(free, SPELL_DEFAULTS, previous ? PREPARED : '').slice(0, countEntry.leveledSpellCount)
		} else {
			const label = `Spells (level 1 to ${Math.max(1, ...leveled.map((spell) => spell.level))})`
			picker.had(label, spellsBefore)
			prepared = picker.pick(label, leveled, countEntry.leveledSpellCount, SPELL_DEFAULTS)
		}
		data.spellChoices = [...cantrips, ...prepared].map((spell) => ({ name: spell.name, source: spell.source, level: spell.level }))
		holdSpells(data.spellChoices)
	}

	// Invocations, Metamagic and the like: one at a time, since a pick can open another (Pact of the Blade → Thirsting Blade).
	const groups = await loadClassOptionalFeatureGroups(className, classSource, level)
	const optionContext = {
		classLevels: [{ className, level, subclassName: cls.subclass }],
		knownSpellNames: data.spellChoices.map((spell) => spell.name),
		hasFightingStyleFeature: data.fightingStyle !== null,
		damagingCantripsByClass: { [className]: damagingCantripsAmong(spellDetails, data.spellChoices) },
		damagingAttackCantripsByClass: { [className]: damagingAttackCantripsAmong(spellDetails, data.spellChoices) },
	}
	const evaluateGroups = () => evaluateClassOptionalFeatureGroups(groups, data.classOptionalFeatureChoices, optionContext)
	for (const group of groups) {
		// Lessons of the First Ones brings a feat of its own, which this build has no slot for.
		const pickable = group.options.filter((option) => option.name !== 'Lessons of the First Ones')
		picker.offer(group.name ?? 'Class options', pickable, group.count)
		const entry: CharacterOptionalFeatureChoice = { featureType: group.featureType, choices: [] }
		data.classOptionalFeatureChoices.push(entry)
		for (let index = 0; index < group.count; index++) {
			const evaluated = evaluateGroups().find((candidate) => candidate.featureType === group.featureType)!.evaluated
			const legal = evaluated.filter((option) => option.eligible && pickable.includes(option.option) && !entry.choices.some((choice) => choice.name === option.option.name)).map((option) => option.option)
			const [option] = picker.ranked(legal, OPTION_DEFAULTS)
			if (!option) break
			picker.use(option)
			entry.choices.push({ name: option.name })
			const shape = await loadOptionalFeatureSpellChoiceShape(option.name, group.featureType)
			const fill = async (kind: 'Cantrips' | 'Spells', slot: typeof shape.cantripSlot) => {
				if (!slot) return []
				const spells = picker.pick(`${kind} from ${option.name}`, withoutHeld(await loadOptionalFeatureSlotCandidates(slot), held.spells), slot.count, kind === 'Cantrips' ? CANTRIP_DEFAULTS : SPELL_DEFAULTS)
				holdSpells(spells)
				return spells.map(({ name, source }) => ({ name, source }))
			}
			if (shape.cantripSlot || shape.spellSlot) {
				entry.spellChoices = [...(entry.spellChoices ?? []), { optionName: option.name, cantrips: await fill('Cantrips', shape.cantripSlot), spells: await fill('Spells', shape.spellSlot) }]
			}
			holdSpells(await loadOptionalFeatureGrantedSpells({ optionalFeatureChoices: [entry] }))
		}
	}

	// D502: last, so a Warlock's own invocations and styles are known.
	for (const feat of [...data.featAsiChoices, ...data.grantedFeats]) {
		if ('kind' in feat && feat.kind === 'asi') continue
		if (isElementalAdept(feat)) {
			const taken = data.featAsiChoices.flatMap((choice) => (choice.kind === 'feat' ? (choice.damageType ?? []) : []))
			const [type] = picker.pick(`Damage type from ${feat.name}`, ELEMENTAL_ADEPT_TYPES.filter((candidate) => !taken.includes(candidate)), 1, ['Fire'])
			if (type) feat.damageType = type
		}
		const optionChoice = featOptionChoice(feat)
		if (!optionChoice) continue
		const taken = [data.fightingStyle, ...data.optionalFeatureChoices, ...data.classOptionalFeatureChoices.flatMap((entry) => choiceNames(entry.choices)), ...data.featAsiChoices.flatMap((choice) => (choice.kind === 'feat' ? [choice.name, ...(choice.options ?? []).map((option) => option.name)] : []))]
		const legal = (await loadFeatOptionPool(optionChoice, draft(), data.spellChoices)).flatMap(({ option, reason }) => (reason === null && !taken.includes(option.name) && option.name !== 'Lessons of the First Ones' ? [option] : []))
		const picked = picker.pick(`${optionChoice.label} from ${feat.name}`, legal, optionChoice.count, [...STYLE_DEFAULTS, ...OPTION_DEFAULTS])
		if (picked.length > 0) feat.options = picked.map(({ name, source }) => ({ name, source }))
		holdSpells(await loadOptionalFeatureGrantedSpells({ featAsiChoices: data.featAsiChoices, grantedFeats: data.grantedFeats }))
	}

	const formLimits = wildShapeLimits(className, level, cls.subclass)
	if (formLimits) {
		const forms = wildShapeForms(await loadBeasts(), formLimits).sort((a, b) => b.crNumber - a.crNumber)
		data.wildShapeForms = picker.pick('Wild Shape forms', forms, formLimits.knownForms).map(({ name, source }) => ({ name, source }))
	}
	data.hitPointLevels = Array.from({ length: level - 1 }, (_, index) => {
		const own = plan.hitPointLevels?.find((entry) => entry.level === index + 2)
		return own && isValidHitPointEntry(own, hitDie) ? own : { level: index + 2, kind: 'average' as const, dieResult: fixedAverage(hitDie) }
	})

	const conditions: WizardStepConditions = {
		expertiseRequiredCount,
		featAsiEligibleLevelCount: featAsiData.grants.length,
		featsRequiringAbilityChoice: featAsiData.featsRequiringAbilityChoice,
		featAsiChoicesValid,
		spellRequirement: countEntry ? { cantripCount: countEntry.cantripCount, leveledSpellCount: countEntry.leveledSpellCount, label: countEntry.label } : null,
		subclassSpellChoiceSlotCount: subclassSpellOffers.length,
		classOptionalFeaturesComplete: areClassOptionalFeaturesComplete(evaluateGroups()),
		classOptionalFeatureGroupCount: groups.length,
		classFeatureChoicesComplete: areClassFeatureChoicesComplete(featureChoices, data.classFeatureChoices),
		speciesSkillsComplete: data.speciesSkills.length === (speciesSkills === null ? 0 : speciesSkills.kind === 'fixed' ? speciesSkills.skills.length : speciesSkills.count),
		speciesSizeComplete: sizes.length < 2 || data.speciesSize !== null,
		speciesSpellcastingAbilityComplete: speciesAbilities === null || data.speciesSpellcastingAbility !== null,
		speciesCantripComplete: speciesCantrips === null || data.speciesCantrip !== null,
		wildShapeFormCount: formLimits?.knownForms ?? 0,
		classPickRequirements: {
			subclass: hasSubclass,
			fightingStyle: wantsStyle,
			masteryCount,
			optionalFeatureCount: subclassOptions?.count ?? 0,
			ineligibleOptionalFeatures: ineligible,
			skillCount: classSkills.count,
			classFeatureNames: featureChoices.map((choice) => choice.featureName),
		},
		startingEquipmentCategoryPicksComplete:
			missingCategoryPicks(classOffer, 'class', data.startingEquipment).length === 0 && missingCategoryPicks(backgroundOffer, 'background', data.startingEquipment).length === 0,
		backgroundOriginFeatComplete: background.originFeat !== null || data.backgroundOriginFeatOverride !== null,
		speciesOriginFeatComplete: speciesFeats.length === 0 || speciesFeat !== undefined,
		characterLevel: level,
		hitDieFaces: hitDie,
		kenseiRangedWeapons: new Set(kenseiOptions.filter((weapon) => weapon.ranged).map((weapon) => weapon.name)),
		spellbookMode: hasSpellbook(className, classSource) ? 'create' : null,
	}
	const unfinished = visibleSteps(conditions).filter((step) => !isStepComplete(step, data, conditions))
	if (unfinished.length > 0) throw new Error(`The character could not be finished: ${unfinished.join(', ')}.`)

	// The store checks and shapes the record; this one lives in memory so nothing is written before the whole NPC is ready.
	const memory = new Map<string, string>()
	const store = new CharacterStore({ getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value), removeItem: (key) => void memory.delete(key) })
	const saved = saveCharacter(store, data, background.skillProficiencies, conditions, starting, undefined, undefined, undefined, await loadPickSourceLookup())
	const { items: keptItems = [], feats: keptFeats = [], bonuses = [] } = plan.kept ?? {}
	const starter = withHandBonuses(saved.inventory ?? [], bonuses)
	const magic = await pickNpcMagicItems({ ...saved, inventory: starter.rows }, backgroundFeat, picker, plan.forPlayer ? playerItemCounts(level) : npcItemCounts(level))
	// D455, D473: play state the wizard has no step for.
	const damageTypeChoices = Object.fromEntries(
		damageTypeChoicesFor([cls]).map(({ feature, options }) => [feature, picker.pick(`${feature} (resistance)`, Object.keys(options), 1, ['Fire'])[0]!]),
	)
	// A type its subclass already resists would waste a pick.
	const resisted = Object.keys(damageTypeChoices).map((feature) => chosenDamageType(feature, damageTypeChoices))
	const energyResistances = [...featInstances(saved, backgroundFeat), ...keptFeats].some(isEnergyBoon)
		? picker.pick(ENERGY_BOON, ENERGY_BOON_TYPES.filter((type) => !resisted.includes(type)), ENERGY_BOON_COUNT, ['fire', 'cold'])
		: []
	const play = { ...saved.play, ...(land ? { circleLand: land } : {}), ...(armorModel ? { armorModel } : {}), ...(Object.keys(damageTypeChoices).length > 0 ? { damageTypeChoices } : {}), ...(energyResistances.length > 0 ? { energyResistances } : {}) }
	const found = withHandBonuses(magic.items.map(({ name, source }) => ({ name, source, quantity: 1 })), starter.left)
	const carried: Character = {
		...saved,
		...(Object.keys(play).length > 0 ? { play } : {}),
		...(plan.forPlayer ? { currencyCopper: (saved.currencyCopper ?? 0) + startingCopperAtLevel(level) } : {}),
		...(bookPicks.mastery.length > 0 ? { spellbooks: withClassBookPicks(saved.spellbooks ?? [], className, classSource, bookPicks) } : {}),
		inventory: [...starter.rows, ...found.rows, ...found.left, ...keptItems],
		...(keptFeats.length > 0 ? { grantedFeats: [...(saved.grantedFeats ?? []), ...keptFeats] } : {}),
	}
	const scores = computeAbilityScores(saved, featEffects)
	const modifiers = Object.fromEntries(ABILITIES.map((ability) => [ability, scores[ability].status === 'known' ? abilityModifier(scores[ability].value.score) : 0])) as Record<Ability, number>
	const equipped: Character = { ...carried, inventory: await enchantGear(await equipNpc(carried, backgroundFeat, modifiers), magic.enchantments) }
	const maxHp = await loadCharacterMaxHp(equipped)
	const { id: _id, ...input } = maxHp.status === 'known' ? { ...equipped, currentHp: maxHp.value } : equipped
	return { input, offers: picker.offers, unused: picker.unused, magicItems: [...magic.items, ...magic.enchantments].map((item) => item.name) }
}

/** The equipment package's own words, so a change can ask for the same one again. */
export async function heldEquipmentText(character: Character): Promise<string[]> {
	const cls = character.classes[0]
	if (!cls) return []
	const offer = await loadClassStartingEquipment(cls.className, cls.classSource)
	const names = new Set((character.inventory ?? []).map((item) => item.name))
	const matching = offer.options.find((option) => {
		const items = findOption(offer, option.key)?.elements.flatMap((element) => (element.kind === 'items' ? element.items : [])) ?? []
		return items.length > 0 && items.every((item) => names.has(item.name))
	})
	return matching ? [optionText(matching)] : []
}
