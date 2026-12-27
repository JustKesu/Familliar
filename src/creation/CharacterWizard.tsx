import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import { ClassPicker } from '../classes/ClassPicker'
import { WizardPortrait } from '../portrait/WizardPortrait'
import { ReviewStep, type ReviewProficiencies, type ReviewSpellClass } from './review/ReviewStep'
import { SpeciesPicker } from '../species/SpeciesPicker'
import { findSpeciesSelection, formatSpeciesName, loadSpeciesOptions, type SpeciesOption } from '../species/speciesData'
import { BackgroundPicker } from '../backgrounds/BackgroundPicker'
import { AbilityScorePicker, type AbilityScoreDraft } from '../abilities/AbilityScorePicker'
import { LanguagePicker } from '../languages/LanguagePicker'
import { FeatureLanguageSlots } from '../languages/FeatureLanguageSlots'
import { classFeatureLanguageGrantsFor } from '../languages/classFeatureLanguages'
import { AUTOMATIC_LANGUAGE } from '../languages/languageData'
import { ClassSkillPicker, type DisabledSkill } from '../classSkills/ClassSkillPicker'
import { loadClassSkillChoice } from '../classSkills/classSkillData'
import { SpeciesSkillPicker } from '../speciesSkills/SpeciesSkillPicker'
import { loadSpeciesSkillProficiencies, type SpeciesSkillProficiencies } from '../speciesSkills/speciesSkillData'
import { preparedSubclassGrants } from '../spells/alsoCastableWithSlot'
import { SpeciesSpellcastingAbilityPicker } from '../spells/SpeciesSpellcastingAbilityPicker'
import { loadSpeciesSpellcastingAbilityChoice } from '../spells/speciesSpellcastingAbilityData'
import { SpeciesCantripPicker } from '../spells/SpeciesCantripPicker'
import { loadSpeciesCantripChoice, type SpeciesCantripOption } from '../spells/speciesCantripData'
import type { AbilityAbbreviation } from '../calculation/abilityAbbreviations'
import { ToolProficiencyPicker } from '../toolProficiencies/ToolProficiencyPicker'
import { ClassToolSlots } from '../toolProficiencies/ClassToolSlots'
import { isKhoravar } from '../toolProficiencies/speciesToolChoices'
import { SpeciesSkillOrToolSlot, SubclassSkillSlots } from '../classSkills/SkillChoiceSlots'
import { subclassExpertiseSkills, subclassSkillGrantOwner, subclassSkillGrantsFor } from '../classSkills/subclassSkillGrants'
import { SpeciesSizePicker } from '../species/SpeciesSizePicker'
import { loadSpeciesSizeOptions } from '../species/speciesSizeData'
import { MasteryPicker } from '../masteries/MasteryPicker'
import { FightingStylePicker } from '../fightingStyle/FightingStylePicker'
import { SubclassPicker } from '../subclass/SubclassPicker'
import { OptionalFeaturePicker } from '../optionalFeatures/OptionalFeaturePicker'
import { ClassOptionalFeaturePicker } from '../optionalFeatures/ClassOptionalFeaturePicker'
import { SWAPPABLE_SUBCLASS_OPTION_TYPES } from '../optionalFeatures/optionSwap'
import {
	areClassOptionalFeaturesComplete,
	evaluateClassOptionalFeatureGroups,
	loadClassOptionalFeatureGroups,
	type ClassOptionalFeatureGroup,
} from '../optionalFeatures/optionalFeatureData'
import { MysticArcanumPicker } from '../classFeatureChoices/MysticArcanumPicker'
import { ClassFeatureChoicePicker } from '../classFeatureChoices/ClassFeatureChoicePicker'
import { areClassFeatureChoicesComplete, loadClassFeatureChoices, type ClassFeatureChoice } from '../classFeatureChoices/classFeatureChoiceData'
import { WildShapeFormPicker } from '../beasts/WildShapeFormPicker'
import { loadBeasts, type Beast } from '../beasts/beastData'
import { isLegalWildShapeForm, wildShapeLimits } from '../beasts/wildShapeData'
import { highestSlotLevel } from '../spells/spellLevelFilter'
import { damagingAttackCantripsAmong, damagingCantripsAmong, findSpellDetail, loadSpellDetails, type SpellDetail } from '../spells/spellDetailData'
import { hasSpellbook } from '../sheet/manageSpellsData'
import { spellIdentityKey } from '../spells/subclassPreparedSpells'
import { spellbookRunStatus, type SpellbookRunMode, type WizardSpellbookEntry } from './wizardSpellbook'
import { loadOptionalFeatureSpellChoiceShape, offersSpellChoice, requiredSpellChoiceCounts } from '../spells/optionalFeatureSpellChoiceData'
import { ExpertisePicker } from '../expertise/ExpertisePicker'
import { expertisePoolOf, featSkillSources, upgradedExpertise } from './expertisePool'
import { loadExpertiseEligibility, type ExpertiseEligibility } from '../expertise/expertiseData'
import { loadBackgrounds, type BackgroundEntry } from '../backgrounds/backgroundData'
import { CUSTOM_BACKGROUND_EQUIPMENT, resolveBackgroundEntry } from '../backgrounds/customBackground'
import { loadSubclassLevelFor, loadSubclassesFor } from '../subclass/subclassData'
import { loadMasteryCountFor } from '../masteries/masteryData'
import { loadFightingStyleGrantLevel } from '../fightingStyle/fightingStyleData'
import { loadOptionalFeatureChoicesFor, subclassOptionPrerequisites } from '../optionalFeatures/optionalFeatureData'
import { loadPickSourceLookup, type PickSourceLookup } from '../optionalFeatures/pickSources'
import { SpeciesCard } from '../species/SpeciesCard'
import { StartingEquipmentPicker } from '../inventory/StartingEquipmentPicker'
import {
	buildStartingInventory,
	loadBackgroundStartingEquipment,
	loadClassStartingEquipment,
	loadEquipmentCategoryItems,
	missingCategoryPicks,
	type EquipmentCategory,
	type StartingEquipmentOffer,
} from '../inventory/startingEquipmentData'
import type { ItemRef } from '../inventory/inventoryData'
import { FeatAsiPicker } from '../featAsi/FeatAsiPicker'
import { featMasteryWeapons } from '../masteries/weaponMaster'
import { FeatSubChoicePicker, magicInitiateListsOf, type FeatChoiceHeld } from '../featAsi/FeatSubChoicePicker'
import { featsRequiringAbilityChoice, loadFeatAsiGrants, loadFeats } from '../featAsi/featAsiData'
import { featAsiStepValid, grantedFeatsOf, pickedFeats, useFeatAsiStepData } from '../featAsi/featAsiLevels'
import { featFixedExpertiseSkills, featProficiencyChoiceShape, upgradesHeldSkill, type FeatEffectEntry } from '../calculation/featEffects'
import { OriginFeatSwapPicker } from '../featAsi/OriginFeatSwapPicker'
import { SpeciesOriginFeatPicker } from '../featAsi/SpeciesOriginFeatPicker'
import { speciesOriginFeatComplete, useSpeciesOriginFeat } from '../featAsi/speciesOriginFeat'
import { backgroundOriginFeatFrom, featInstances, featOriginLabel, loadBackgroundOriginFeatLinks, type BackgroundOriginFeatLink, type FeatInstanceKey, type FeatRef } from '../featAsi/featInstances'
import { computeProficiencies, extractFeatProficiencyEntries, toolsFromFeats, toolsHeldElsewhere, type FeatProficiencyEntry } from '../calculation/proficiencies'
import { loadDataFile } from '../dataLoader/dataLoader'
import { HitPointsPicker } from '../hitPoints/HitPointsPicker'
import { computeHitDicePool } from '../calculation/hitDice'
import { firstClass, isMulticlass, levelOrderAfterLevelUp, totalCharacterLevel } from '../calculation/characterLevel'
import { loadHitDiceClassData } from '../sheet/sheetData'
import { currentHpAfterMaxHpChange, currentHpFollowingMaxHp, hitDiePerLevel, maxHitPointsDelta } from '../calculation/maxHitPoints'
import type { Calculated } from '../calculation/types'
import { loadCharacterMaxHp } from '../hitPoints/hpDefault'
import { ClassSpellsManager } from '../sheet/ManageSpellsPanel'
import { DroppedAlwaysPreparedNote } from './DroppedAlwaysPreparedNote'
import { loadResolverData, type ResolverData } from '../featureResolver'
import { loadClassAlwaysPreparedSpells, loadSubclassAlwaysPreparedSpells, type AlwaysPreparedSpell } from '../spells/subclassPreparedSpells'
import { loadHeldClassPrepared, preparedByOtherClass, type ClassPreparedSpells } from '../spells/heldPreparedSpells'
import { loadFeatGrantedSpells, type FeatGrantedSpell } from '../spells/featSpells'
import { loadRaceSpells, type RaceGrantedSpell } from '../spells/raceSpells'
import { loadOptionalFeatureGrantedSpells, type OptionalFeatureGrantedSpell } from '../spells/optionalFeatureSpells'
import { collectKnownSpells, SUBCLASS_SPELL_CHOICE_PICKER_KEY } from '../spells/knownSpells'
import { SubclassSpellChoicePicker } from '../spells/SubclassSpellChoicePicker'
import { isSavantSubclass, isSubclassSpellChoice, loadSubclassSpellChoiceShape, unlockedSubclassSpellChoiceSlots } from '../spells/subclassSpellChoiceData'
import { loadSpellCountClassData } from '../spells/spellCountClassData'
import { loadSpellSlotsClassData } from '../spells/spellSlotsClassData'
import { computeSpellCounts } from '../calculation/spellCounts'
import { computeSpellSlots } from '../calculation/spellSlots'
import type { ClassSpellCountData } from '../calculation/spellCounts'
import { hasOwnSpellcasting, type ClassSpellSlotsData } from '../calculation/spellSlots'
import { choiceNames, CUSTOM_BACKGROUND_SOURCE, type Character, type CharacterBackground, type CharacterClass, type CharacterFightingStyle, type CharacterOptionalFeatureChoice } from '../storage/character'
import type { CharacterStore } from '../storage/characterStore'
import { loadLevelGainsFor, type LevelGains } from '../levelUp/levelGains'
import { levelUpStepConditions, MAX_CHARACTER_LEVEL, unknownLevelUpSteps } from '../levelUp/levelUpSteps'
import { heldPicksFrom } from '../levelUp/heldPicks'
import { classesAfterLevelUp, isClass, levelOrderBeforeLevelUp, resourceUsesAfterLevelUp } from '../levelUp/multiclassLevelUp'
import { classKey, ownedPicks } from './heldClassPicks'
import { loadClassGrantSlots, type ClassGrantSlots } from './grantSlots'
import { loadMulticlassPickShape, multiclassSkillSources, type MulticlassPickShape } from '../multiclass/multiclassPicks'
import { MulticlassPickSlots } from '../multiclass/MulticlassPickSlots'
import { HeldClassPrerequisiteNotes } from '../multiclass/HeldClassPrerequisiteNotes'
import { ClassSwitcher } from './ClassSwitcher'
import { ELEGANT_COURTIER_LEVEL, hasElegantCourtier, heldKenseiWeapons, loadKenseiWeaponOptions } from '../kensei/kensei'
import { KenseiWeaponSlots } from '../kensei/KenseiWeaponSlots'
import { ElegantCourtierChoice } from '../kensei/ElegantCourtierChoice'
import { GenieKindChoice } from '../genie/GenieKindChoice'
import { genieEntryFor, isGenieClass } from '../genie/genie'
import { landEntryFor } from '../land/land'
import { DivineSoulAffinityChoice } from '../divineSoul/DivineSoulAffinityChoice'
import { AFFINITY_SWAP_LEVEL, affinityEntryFor, affinitySwapFor, isDivineSoulClass } from '../divineSoul/divineSoul'
import { useWisdomSaveHeld } from '../kensei/useWisdomSaveHeld'
import { ConfirmDialog } from '../app/ConfirmDialog'
import { buildText, withCarriedFrom } from './changedElsewhere'
import { WizardMobileStepBar, WizardNavButtons, WizardStepList } from './WizardShell'
import { useMobileLayout } from '../sheet/useMobileLayout'
import {
	emptyWizardData,
	initialControllerState,
	isReadyToSave,
	isStepComplete,
	reachableSteps,
	sameWizardData,
	saveCharacter,
	unfinishedHeldClasses,
	unfinishedSteps,
	classesNeedingGrantSlots,
	activeClassPicks,
	type ClassPickRequirements,
	type HeldClassConditions,
	stepIndex,
	visibleSteps,
	wizardDataFromCharacter,
	wizardReducer,
	wizardClass,
	wizardKenseiSlots,
	wizardSpeciesToolGrants,
	wizardSubclassSkillGrants,
	wizardToolGrants,
	type SpellRequirement,
	type WizardData,
	type WizardStep,
	type WizardStepConditions,
	isSpeciesCantripComplete,
} from './wizardState'

/*
 * The wizard shell (PHASE1.md build order step 3, section D — "Character
 * creation is a multi-step wizard, organised by category"). Walks the
 * player through the four categories built so far, in the order that
 * decision records: class and level, species, background, ability scores.
 * Reuses the existing pickers unchanged; each already reports its
 * selection upward via onChange rather than saving directly.
 *
 * Nothing reaches CharacterStore until the review step's save button runs.
 * Every other step only dispatches to the in-memory reducer in
 * wizardState.ts.
 */

/** One chosen option's required spell-pick counts, resolved from optional-features.json (step 6a). */
interface OptionalFeatureSpellRequirement {
	featureType: string
	optionName: string
	cantrips: number
	spells: number
}

const STEP_LABELS: Record<WizardStep, string> = {
	class: 'Class and level',
	species: 'Species',
	background: 'Background',
	expertise: 'Expertise',
	languages: 'Proficiencies',
	abilities: 'Ability scores',
	spells: 'Spells',
	classOptionalFeatures: 'Class options',
	featAsi: 'ASI / Feat',
	hitPoints: 'Hit points',
	equipment: 'Starting equipment',
	review: 'Review and save',
}

/**
 * The classOptionalFeatures step is named after what the class actually
 * grants — the progression's own `name` from classes.json, already carried on
 * ClassOptionalFeatureGrant ("Eldritch Invocations", "Metamagic"). Never a
 * featureType-code-to-label map. A class granting more than one progression
 * joins them; a future one whose progression omits the name falls back to the
 * generic STEP_LABELS entry.
 */
function stepLabel(step: WizardStep, classOptionalFeatureGroups: ClassOptionalFeatureGroup[]): string {
	if (step !== 'classOptionalFeatures') return STEP_LABELS[step]
	const names = classOptionalFeatureGroups.map((group) => group.name).filter((name): name is string => name !== null)
	return names.length > 0 ? names.join(' / ') : STEP_LABELS.classOptionalFeatures
}

/** A subclass (or its stored picks) whose options are Fighting Style feats: College of Swords, Champion (D463). */
function isStyleOption(entry: { featureType: string | null } | null): boolean {
	return entry?.featureType?.startsWith('FS:') ?? false
}

export function CharacterWizard({
	store,
	character,
	levelUp,
	onSaved,
	onCancel,
}: {
	store: CharacterStore
	/**
	 * The character being EDITED (build order step 8, slice 8d1). Absent means
	 * the ordinary creation run. Saving updates this character rather than
	 * creating a second one, and nothing is written until that save — cancelling
	 * leaves it exactly as it was.
	 */
	character?: Character
	/**
	 * Slice 8d3: this run raises `character` by one level, to `levelUp.level`,
	 * and walks only the steps that level offers. Requires `character`.
	 */
	levelUp?: LevelGains
	onSaved: (character: Character) => void
	onCancel: () => void
}): ReactNode {
	const [state, dispatch] = useReducer(wizardReducer, undefined, initialControllerState)
	// D411: a subclass first chosen at this level changes what the level adds; the stored character cannot show it yet.
	const newSubclass =
		levelUp && character && !character.classes.some((entry) => isClass(entry, levelUp) && entry.subclass !== null) ? (state.data.subclass?.name ?? null) : null
	const [subclassGains, setSubclassGains] = useState<{ subclass: string; gains: LevelGains } | null>(null)
	useEffect(() => {
		if (!levelUp || !character || newSubclass === null) return
		let cancelled = false
		loadLevelGainsFor(character, { className: levelUp.className, classSource: levelUp.classSource }, newSubclass)
			.then((gains) => {
				if (!cancelled) setSubclassGains({ subclass: newSubclass, gains })
			})
			.catch(() => {
				// D43: the gains without the subclass stay in force; their 'unknown' steps are still walked.
				if (!cancelled) setSubclassGains({ subclass: newSubclass, gains: levelUp })
			})
		return () => {
			cancelled = true
		}
	}, [levelUp, character, newSubclass])
	const subclassGainsPending = newSubclass !== null && subclassGains?.subclass !== newSubclass
	const gains = newSubclass !== null && subclassGains?.subclass === newSubclass ? subclassGains.gains : levelUp
	const levelUpConditions = gains ? levelUpStepConditions(gains, state.data.subclass?.name ?? null) : {}
	const unknownStepReasons = gains ? unknownLevelUpSteps(gains, state.data.subclass?.name ?? null) : {}
	// D329: a level up of one class of a multiclass character — per-class picks belong to that class, character-wide ones to all.
	// D330: entering a new class is a multiclass level up of that class from class level 0.
	const enteringClass = levelUp !== undefined && character !== undefined && !character.classes.some((entry) => isClass(entry, levelUp))
	const multiclassLevelUp = levelUp !== undefined && character !== undefined && (isMulticlass(character.classes) || enteringClass)
	const activeClassScope = multiclassLevelUp ? { className: levelUp.className, classSource: levelUp.classSource, featureTypes: state.data.activeClassFeatureTypes ?? [] } : undefined
	const held = levelUp && character ? heldPicksFrom(character, state.data.subclass?.featureType ?? null, activeClassScope) : null
	const heldClassFeatureChoices = levelUp ? character?.classFeatureChoices?.filter((choice) => state.data.classChoice !== null && isClass(choice, state.data.classChoice)) : undefined
	const wizardClassChoice = wizardClass(state.data)
	const ownDraftClass: CharacterClass | null = wizardClassChoice
		? { className: wizardClassChoice.className, classSource: wizardClassChoice.classSource, subclass: wizardClassChoice.subclass, level: wizardClassChoice.level }
		: null
	// D333: a multiclass Edit holds every class at its stored level; the route has already refused one without a level history.
	const multiclassEdit = levelUp === undefined && character !== undefined && isMulticlass(character.classes)
	const draftClasses: CharacterClass[] =
		multiclassLevelUp && ownDraftClass
			? classesAfterLevelUp(character.classes, ownDraftClass)
			: multiclassEdit
				? heldDraftClasses(character.classes, state.data)
				: ownDraftClass
					? [ownDraftClass]
					: []
	const multiclassDraft = multiclassLevelUp
		? { classes: draftClasses, levelOrder: levelOrderAfterLevelUp(levelOrderBeforeLevelUp(character, draftClasses), draftClasses), multiclassPicks: state.data.multiclassPicks }
		: multiclassEdit
			? { classes: draftClasses, levelOrder: character.levelOrder, multiclassPicks: state.data.multiclassPicks }
			: undefined
	/** The character level this run ends at; in a level up classChoice.level is the raised class's own level. */
	const draftCharacterLevel = levelUp?.level ?? (multiclassEdit ? totalCharacterLevel(character.classes) : (state.data.classChoice?.level ?? null))
	const heldClassesCondition = multiclassEdit ? draftClasses : null
	const featureLanguageGrants = wizardClassChoice ? classFeatureLanguageGrantsFor(heldClassesCondition ?? [wizardClassChoice]) : []
	/** D102: a level up fills a missing language pick but does not trade a finished one. */
	const shownLanguageGrants = levelUp
		? featureLanguageGrants.filter((grant) => !grant.choice || (character?.languages ?? []).filter((language) => language.grantedBy === grant.choice?.grantedBy).length < grant.choice.count)
		: featureLanguageGrants
	const toolGrants = [...wizardToolGrants(state.data, levelUp?.level ?? null, heldClassesCondition), ...wizardSpeciesToolGrants(state.data, levelUp?.level ?? null)]
	const subclassSkillGrants = wizardSubclassSkillGrants(state.data, levelUp?.level ?? null, heldClassesCondition)
	const heldSubclassGrants = wizardClassChoice ? subclassSkillGrantsFor(multiclassLevelUp || multiclassEdit ? draftClasses : [wizardClassChoice]) : []
	/** D175: the chosen species' sizes, tagged like speciesSkillShape — the completion check needs them before the picker's panel would mount. */
	const [speciesSizeShape, setSpeciesSizeShape] = useState<{ key: string; sizes: string[] } | null>(null)
	const [saveError, setSaveError] = useState<string | null>(null)
	const [replacedBuild, setReplacedBuild] = useState<string | null>(null)
	/** D337: held classes of a multiclass Edit whose Expertise or mastery grant failed to load; any blocks the save. */
	const [failedGrantClasses, setFailedGrantClasses] = useState<{ className: string; classSource: string }[]>([])
	const grantLoadMessages = failedGrantClasses.map((cls) => `${cls.className} data failed to load. Reload the page and try again.`)
	const grantLoadError = grantLoadMessages.length > 0 ? grantLoadMessages.join(' ') : null
	const [hitDie, setHitDie] = useState<{ key: string; faces: number } | null>(null)
	const [hitDieAttempt, setHitDieAttempt] = useState(0)
	/** W23: what Cancel compares against — the empty draft, or the seed once it is dispatched. */
	const [baseline, setBaseline] = useState<WizardData>(emptyWizardData)
	const [confirmingCancel, setConfirmingCancel] = useState(false)
	/** Editing only: false until the seed's own data (subclass sources/featureTypes, spell levels) has loaded and been dispatched. */
	const [seeded, setSeeded] = useState(character === undefined)
	const [seedError, setSeedError] = useState<string | null>(null)
	/** D461: the ability step's input per method, kept outside WizardData because it is never saved. */
	const [abilityDraft, setAbilityDraft] = useState<AbilityScoreDraft | null>(null)
	const [backgrounds, setBackgrounds] = useState<BackgroundEntry[]>([])
	const [originFeatLinks, setOriginFeatLinks] = useState<BackgroundOriginFeatLink[] | null>(null)
	const [originFeatLinksError, setOriginFeatLinksError] = useState<string | null>(null)
	const [classPickShape, setClassPickShape] = useState<{ key: string; requirements: ClassPickRequirements } | null>(null)
	const [expertiseEligibility, setExpertiseEligibility] = useState<ExpertiseEligibility | null>(null)
	/** The species list, grouped into species + their own choice (D81) — loaded here as well as in the picker, since the species step's completion check needs to know whether a choice is outstanding before that panel would ever mount. */
	const [speciesOptions, setSpeciesOptions] = useState<SpeciesOption[]>([])
	/** The chosen species' skill proficiencies, tagged with the species they were loaded for, so a step is never judged complete against a previous species' count. */
	const [speciesSkillShape, setSpeciesSkillShape] = useState<{ key: string; shape: SpeciesSkillProficiencies | null } | null>(null)
	/**
	 * D89 follow-up: the chosen species' spellcasting-ability choices (or null
	 * for a species with nothing to choose), tagged the same way as
	 * speciesSkillShape — SpeciesSpellcastingAbilityPicker's own panel loads
	 * this data too, but the species step's completion check needs to know
	 * whether a choice is outstanding before that panel would ever mount.
	 */
	const [speciesSpellcastingAbilityChoices, setSpeciesSpellcastingAbilityChoices] = useState<{ key: string; choices: AbilityAbbreviation[] | null } | null>(null)
	/** S2: the chosen species' cantrip options (null = no cantrip grant), tagged like the ability choices above for the same reason. */
	const [speciesCantripChoice, setSpeciesCantripChoice] = useState<{ key: string; options: SpeciesCantripOption[] | null; error?: string } | null>(null)
	const [featAsiGrantCount, setFeatAsiGrantCount] = useState(0)
	const [featsNeedingAbilityChoice, setFeatsNeedingAbilityChoice] = useState<ReadonlySet<string>>(new Set())
	const [spellSlotsClassData, setSpellSlotsClassData] = useState<ClassSpellSlotsData[]>([])
	const [spellCountClassData, setSpellCountClassData] = useState<ClassSpellCountData[]>([])
	const [subclassSpellChoiceSlotCount, setSubclassSpellChoiceSlotCount] = useState(0)
	const [classOptionalFeatureGroups, setClassOptionalFeatureGroups] = useState<ClassOptionalFeatureGroup[]>([])
	const [classFeatureChoices, setClassFeatureChoices] = useState<ClassFeatureChoice[]>([])
	/** D318: what saveCharacter records as a pick's source; a failed load only leaves picks sourceless, read by name as before. */
	const [pickSources, setPickSources] = useState<PickSourceLookup | undefined>(undefined)
	/** The two starting-equipment offers (step 7 slice a2) and the items every category element could be filled with. Reloaded when the class or background changes; a failure is shown on the step and blocks it, rather than saving a character with no equipment. */
	const [classEquipmentOffer, setClassEquipmentOffer] = useState<StartingEquipmentOffer | null>(null)
	const [classEquipmentError, setClassEquipmentError] = useState<string | null>(null)
	const [backgroundEquipmentOffer, setBackgroundEquipmentOffer] = useState<StartingEquipmentOffer | null>(null)
	const [backgroundEquipmentError, setBackgroundEquipmentError] = useState<string | null>(null)
	const [equipmentCategoryItems, setEquipmentCategoryItems] = useState<Record<EquipmentCategory, ItemRef[]> | null>(null)
	const [equipmentCategoryItemsFailed, setEquipmentCategoryItemsFailed] = useState(false)
	/** How many spells each chosen option still needs picked (step 6a — Pact of the Tome). Read from the data by the effect below, never a hardcoded table. */
	const [optionalFeatureSpellRequirements, setOptionalFeatureSpellRequirements] = useState<OptionalFeatureSpellRequirement[]>([])
	const [spellDetails, setSpellDetails] = useState<SpellDetail[]>([])
	/** Only read when a spell row's text is opened in the class section (D210); empty until loaded. */
	const [resolverData, setResolverData] = useState<ResolverData>({ classFeatures: null, subclassFeatures: null, optionalFeatures: null, feats: null })
	/** The three grant sources the shared "already has it" set needs (knownSpells.ts); the other two (class picks, subclass filter-choice picks) are wizard state already. */
	const [subclassAlwaysPrepared, setSubclassAlwaysPrepared] = useState<AlwaysPreparedSpell[]>([])
	const [classAlwaysPrepared, setClassAlwaysPrepared] = useState<AlwaysPreparedSpell[]>([])
	const [heldPrepared, setHeldPrepared] = useState<ClassPreparedSpells[]>([])
	const [featGrantedSpells, setFeatGrantedSpells] = useState<FeatGrantedSpell[]>([])
	const [optionalFeatureGrantedSpells, setOptionalFeatureGrantedSpells] = useState<OptionalFeatureGrantedSpell[]>([])
	/**
	 * D43: these three loads are best-effort, but a failure must not read as
	 * "the character has no such spells". `subclassAlwaysPreparedError` is
	 * shown by AlwaysPreparedSpellsList itself; any of the three failing also
	 * raises the spells-step note that the "already have it" set (D71) is
	 * incomplete.
	 */
	const [subclassAlwaysPreparedError, setSubclassAlwaysPreparedError] = useState<string | null>(null)
	const [featGrantedSpellsError, setFeatGrantedSpellsError] = useState<string | null>(null)
	const [optionalFeatureGrantedSpellsError, setOptionalFeatureGrantedSpellsError] = useState<string | null>(null)
	const [speciesGrantedSpells, setSpeciesGrantedSpells] = useState<RaceGrantedSpell[]>([])
	const [speciesGrantedSpellsError, setSpeciesGrantedSpellsError] = useState<string | null>(null)
	/**
	 * D107: the running max HP this save would end with, and — only when
	 * `character` (the level-up/edit seed) is given — what it was before this
	 * run. `handleSave` reads both, already resolved, to set `currentHp`'s new
	 * default without making the save itself async: create defaults `currentHp`
	 * to the current value, a level up raises `currentHp` by exactly the
	 * increase between the two.
	 */
	const [maxHpLoaded, setMaxHpLoaded] = useState<{ key: string; character: Character | undefined; current: Calculated<number>; previous: Calculated<number> | null } | null>(null)

	/**
	 * Slice 8d1: the seed needs two things storage deliberately doesn't hold —
	 * the subclass's source and featureType, and each stored spell's level — so
	 * it is built after those loads rather than at reducer-init time. A failed
	 * load stops the flow instead of seeding a half-character that would then be
	 * saved over the real one (D43). Runs once: a later re-render with an equal
	 * but not identical `character` must not throw away what has been edited.
	 */
	useEffect(() => {
		if (character === undefined || seeded) return
		let cancelled = false
		// D329: a multiclass level up seeds from the class it raises. D330: a class entered has no stored record yet.
		const entering = levelUp !== undefined && !character.classes.some((entry) => isClass(entry, levelUp))
		const multiclassLevelUp = levelUp !== undefined && (isMulticlass(character.classes) || entering)
		// D333: a multiclass Edit seeds every held class, so each needs its subclasses and its own progression codes.
		const multiclassEdit = levelUp === undefined && isMulticlass(character.classes)
		const characterClass = multiclassLevelUp
			? (character.classes.find((entry) => isClass(entry, levelUp)) ?? (entering ? { className: levelUp.className, classSource: levelUp.classSource, subclass: null, level: 0 } : undefined))
			: character.classes[0]
		Promise.all([
			characterClass ? loadSubclassesFor(characterClass.className, characterClass.classSource) : Promise.resolve([]),
			loadSpellDetails(),
			multiclassLevelUp && characterClass ? loadClassOptionalFeatureGroups(characterClass.className, characterClass.classSource, MAX_CHARACTER_LEVEL) : Promise.resolve([]),
			multiclassEdit
				? Promise.all(
						character.classes.map(async (entry) => {
							const classLevels = Array.from({ length: entry.level }, (_, index) => index + 1)
							const [subclasses, groups, fightingStyleLevel, expertise, masteries] = await Promise.all([
								loadSubclassesFor(entry.className, entry.classSource),
								loadClassOptionalFeatureGroups(entry.className, entry.classSource, MAX_CHARACTER_LEVEL),
								loadFightingStyleGrantLevel(entry.className, entry.classSource),
								// D335: a failed grant load leaves the class owning no pick, rather than blocking the Edit.
								Promise.all(classLevels.map((level) => loadExpertiseEligibility(entry.className, entry.classSource, level))).catch(() => null),
								Promise.all(classLevels.map((level) => loadMasteryCountFor(entry.className, entry.classSource, level))).catch(() => null),
							])
							return {
								className: entry.className,
								classSource: entry.classSource,
								subclasses,
								featureTypes: groups.map((group) => group.featureType),
								fightingStyleLevel,
								...(expertise ? { expertiseGrant: { countsByLevel: expertise.map((eligibility) => eligibility?.count ?? null), allowed: expertise[expertise.length - 1]?.restrictedTo ?? null } } : {}),
								// D329: a multiclass character's mastery pool is every class's proficiencies, so no class narrows the names.
								...(masteries ? { masteryGrant: { countsByLevel: masteries, allowed: null } } : {}),
								...(expertise && masteries ? {} : { grantLoadFailed: true }),
							}
						}),
					)
				: Promise.resolve(undefined),
		])
			.then(([subclassOptions, details, classGroups, heldClasses]) => {
				if (cancelled) return
				const activeClass = multiclassLevelUp && characterClass ? { className: characterClass.className, classSource: characterClass.classSource, featureTypes: classGroups.map((group) => group.featureType) } : undefined
				const seed = wizardDataFromCharacter(character, { subclasses: subclassOptions, spellLevels: details, activeClass, ...(heldClasses ? { heldClasses } : {}) })
				// Nothing is stored until the save at the end, so the raised level lives only in this run's state.
				const data = levelUp && seed.classChoice ? { ...seed, classChoice: { ...seed.classChoice, level: levelUp.classLevel } } : seed
				dispatch({ type: 'seed', data, conditions: levelUp ? levelUpStepConditions(levelUp) : {} })
				setFailedGrantClasses((heldClasses ?? []).filter((cls) => cls.grantLoadFailed).map(({ className, classSource }) => ({ className, classSource })))
				setBaseline(data)
				setSeeded(true)
			})
			.catch((error: unknown) => {
				if (!cancelled) setSeedError(error instanceof Error ? error.message : String(error))
			})
		return () => {
			cancelled = true
		}
	}, [character, seeded, levelUp])

	// D461: this and the two loads below run again on each step while they have failed, as the pickers do when their step opens.
	const backgroundsMissing = backgrounds.length === 0
	useEffect(() => {
		if (!backgroundsMissing) return
		let cancelled = false
		loadBackgrounds()
			.then((loaded) => {
				if (!cancelled) setBackgrounds(loaded)
			})
			.catch(() => {
				/* The background step's own picker already surfaces load errors; this lookup is best-effort. */
			})
		return () => {
			cancelled = true
		}
	}, [backgroundsMissing, state.step])

	/** What computeProficiencies reads, for the tools and languages a feat's picker must not offer again (D160). */
	const [proficiencyData, setProficiencyData] = useState<{ classes: unknown; feats: FeatProficiencyEntry[]; fixedExpertise: Record<string, string[]>; fixedSkills: Record<string, string[]> }>({ classes: [], feats: [], fixedExpertise: {}, fixedSkills: {} })
	useEffect(() => {
		let cancelled = false
		Promise.all([loadDataFile('data/classes.json'), loadDataFile('data/feats.json')])
			.then(([classes, feats]) => {
				// D202: feats with a FIXED expertise grant, so no picker offers that skill again.
				const fixedExpertise = Object.fromEntries(
					(Array.isArray(feats) ? (feats as FeatEffectEntry[]) : []).map((feat) => [`${feat.name}|${feat.source}`, featFixedExpertiseSkills(feat)] as const).filter(([, skills]) => skills.length > 0),
				)
				// E-1: a feat's FIXED skill grant (Boon of Skill) joins the Expertise pool.
				const fixedSkills = Object.fromEntries(
					(Array.isArray(feats) ? (feats as FeatEffectEntry[]) : []).map((feat) => [`${feat.name}|${feat.source}`, featProficiencyChoiceShape(feat).fixedSkills] as const).filter(([, skills]) => skills.length > 0),
				)
				if (!cancelled) setProficiencyData({ classes, feats: extractFeatProficiencyEntries(feats), fixedExpertise, fixedSkills })
			})
			.catch(() => {
				/* Best-effort: without it a feat picker still hides what the wizard state itself holds. */
			})
		return () => {
			cancelled = true
		}
	}, [])

	const originFeatLinksMissing = originFeatLinks === null
	useEffect(() => {
		if (!originFeatLinksMissing) return
		let cancelled = false
		loadBackgroundOriginFeatLinks()
			.then((links) => {
				if (cancelled) return
				setOriginFeatLinks(links)
				setOriginFeatLinksError(null)
			})
			.catch((error: unknown) => {
				// The sheet shows the background feat's own failure once saved; here it only blocks the species feat's clash check (finding 5).
				if (!cancelled) setOriginFeatLinksError(error instanceof Error ? error.message : String(error))
			})
		return () => {
			cancelled = true
		}
	}, [originFeatLinksMissing, state.step])

	/** D156: the feat the chosen background grants (D205: or the Dark Gift taken instead), and the background as the draft Characters below need it. */
	const derivedBackgroundFeat = backgroundOriginFeatFrom(originFeatLinks ?? [], state.data.backgroundChoice)
	const backgroundFeatOverride = state.data.backgroundOriginFeatOverride
	const backgroundOriginFeat = backgroundFeatOverride ?? derivedBackgroundFeat
	const draftBackgroundEntry = resolveBackgroundEntry(state.data.backgroundChoice, backgrounds)
	const draftBackground: CharacterBackground | undefined = draftBackgroundEntry
		? {
				name: draftBackgroundEntry.name,
				source: draftBackgroundEntry.source,
				skillProficiencies: draftBackgroundEntry.skillProficiencies,
				toolProficiency: state.data.backgroundToolProficiency ?? '',
				...(backgroundFeatOverride ? { originFeatOverride: backgroundFeatOverride } : {}),
			}
		: undefined
	const draftGrantedFeats = state.data.grantedFeats.length > 0 ? state.data.grantedFeats : undefined
	// D379: the Lessons of the First Ones feats wake only with the invocation held, so the draft carries the options of the active class and the stashed classes. A level up seeds only the raised class, so there the stored ones of other types count too.
	const draftOptionalFeatureChoices = useMemo(() => {
		const drafted = [...state.data.classOptionalFeatureChoices, ...(state.data.otherClasses ?? []).flatMap((stash) => stash.classOptionalFeatureChoices)]
		const stored = (levelUp ? (character?.optionalFeatureChoices ?? []) : []).filter((entry) => !drafted.some((entry2) => entry2.featureType === entry.featureType))
		return [...drafted, ...stored]
	}, [state.data.classOptionalFeatureChoices, state.data.otherClasses, character?.optionalFeatureChoices, levelUp])
	const draftFeatInstances = useMemo(
		() =>
			featInstances(
				{
					id: '',
					name: '',
					classes: [],
					featAsiChoices: state.data.featAsiChoices,
					...(draftGrantedFeats ? { grantedFeats: draftGrantedFeats } : {}),
					...(draftOptionalFeatureChoices.length > 0 ? { optionalFeatureChoices: draftOptionalFeatureChoices } : {}),
					...(character?.inventory !== undefined ? { inventory: character.inventory } : {}),
				},
				backgroundOriginFeat,
			),
		// eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the origin feat's identity, not the object rebuilt each render.
		[state.data.featAsiChoices, draftGrantedFeats, draftOptionalFeatureChoices, character?.inventory, backgroundOriginFeat?.name, backgroundOriginFeat?.source],
	)

	/**
	 * The full spell-slots/spell-count class data (all classes, every
	 * level) — loaded once, independent of the chosen class, same reasoning
	 * as `backgrounds` above. Feeds computeSpellSlots/computeSpellCounts
	 * (already-built calculation layer, slice b and d2) against a draft
	 * Character below, rather than duplicating either function's own logic.
	 */
	useEffect(() => {
		let cancelled = false
		loadSpellSlotsClassData()
			.then((loaded) => {
				if (!cancelled) setSpellSlotsClassData(loaded)
			})
			.catch(() => {
				/* Best-effort, same as the other class-data lookups above; the spell step surfaces its own load errors. */
			})
		loadSpellCountClassData()
			.then((loaded) => {
				if (!cancelled) setSpellCountClassData(loaded)
			})
			.catch(() => {
				/* Best-effort, same as the other class-data lookups above; the spell step surfaces its own load errors. */
			})
		return () => {
			cancelled = true
		}
	}, [])

	const speciesOptionsMissing = speciesOptions.length === 0
	useEffect(() => {
		if (!speciesOptionsMissing) return
		let cancelled = false
		loadSpeciesOptions()
			.then((loaded) => {
				if (!cancelled) setSpeciesOptions(loaded)
			})
			.catch(() => {
				/* SpeciesPicker surfaces the same load's failure; with no list here an outstanding species choice cannot be judged, so the step waits for it. */
			})
		return () => {
			cancelled = true
		}
	}, [speciesOptionsMissing, state.step])

	const speciesName = state.data.speciesChoice?.name ?? null
	const speciesSource = state.data.speciesChoice?.source ?? null
	const speciesKey = speciesName === null ? null : `${speciesName}|${speciesSource}`
	const speciesSizes = speciesSizeShape?.key === speciesKey ? speciesSizeShape.sizes : []
	useEffect(() => {
		let cancelled = false
		setSpeciesSizeShape(null)
		if (speciesName === null || speciesSource === null) return
		loadSpeciesSizeOptions(speciesName, speciesSource)
			.then((sizes) => {
				if (!cancelled) setSpeciesSizeShape({ key: `${speciesName}|${speciesSource}`, sizes })
			})
			.catch(() => {
				/* Left unset, the species step stays incomplete rather than passing with no size chosen. */
			})
		return () => {
			cancelled = true
		}
	}, [speciesName, speciesSource])

	useEffect(() => {
		let cancelled = false
		setSpeciesSkillShape(null)
		if (speciesName === null || speciesSource === null) return
		loadSpeciesSkillProficiencies(speciesName, speciesSource)
			.then((shape) => {
				if (!cancelled) setSpeciesSkillShape({ key: `${speciesName}|${speciesSource}`, shape })
			})
			.catch(() => {
				/* SpeciesSkillPicker shows the error; left unset, the step stays incomplete rather than passing with no skill chosen. */
			})
		return () => {
			cancelled = true
		}
	}, [speciesName, speciesSource])

	useEffect(() => {
		let cancelled = false
		setSpeciesSpellcastingAbilityChoices(null)
		if (speciesName === null || speciesSource === null) return
		loadSpeciesSpellcastingAbilityChoice(speciesName, speciesSource)
			.then((choices) => {
				if (!cancelled) setSpeciesSpellcastingAbilityChoices({ key: `${speciesName}|${speciesSource}`, choices })
			})
			.catch(() => {
				/* SpeciesSpellcastingAbilityPicker shows the error; left unset, the step stays incomplete rather than passing with no ability chosen. */
			})
		return () => {
			cancelled = true
		}
	}, [speciesName, speciesSource])

	useEffect(() => {
		let cancelled = false
		setSpeciesCantripChoice(null)
		if (speciesName === null || speciesSource === null) return
		const key = `${speciesName}|${speciesSource}`
		loadSpeciesCantripChoice(speciesName, speciesSource)
			.then((choice) => {
				if (!cancelled) setSpeciesCantripChoice({ key, options: choice ? choice.options : null })
			})
			.catch((error: unknown) => {
				// An empty option list with the error keeps the step incomplete rather than passing with no cantrip.
				if (!cancelled) setSpeciesCantripChoice({ key, options: [], error: error instanceof Error ? error.message : String(error) })
			})
		return () => {
			cancelled = true
		}
	}, [speciesName, speciesSource])

	useEffect(() => {
		let cancelled = false
		loadEquipmentCategoryItems()
			.then((loaded) => {
				if (!cancelled) setEquipmentCategoryItems(loaded)
			})
			.catch(() => {
				/* Left null; the equipment step says so where the category pick would be, and the step cannot complete without the pick. */
				if (!cancelled) setEquipmentCategoryItemsFailed(true)
			})
		return () => {
			cancelled = true
		}
	}, [])

	const equipmentClassName = state.data.classChoice?.className ?? null
	const equipmentClassSource = state.data.classChoice?.classSource ?? null
	useEffect(() => {
		let cancelled = false
		setClassEquipmentOffer(null)
		setClassEquipmentError(null)
		if (equipmentClassName === null || equipmentClassSource === null) return
		loadClassStartingEquipment(equipmentClassName, equipmentClassSource)
			.then((offer) => {
				if (!cancelled) setClassEquipmentOffer(offer)
			})
			.catch((error: unknown) => {
				if (!cancelled) setClassEquipmentError(error instanceof Error ? error.message : String(error))
			})
		return () => {
			cancelled = true
		}
	}, [equipmentClassName, equipmentClassSource])

	// D383: a custom background's name is typed letter by letter; its offer does not depend on it.
	const equipmentBackgroundName = state.data.backgroundChoice?.source === CUSTOM_BACKGROUND_SOURCE ? '' : (state.data.backgroundChoice?.name ?? null)
	const equipmentBackgroundSource = state.data.backgroundChoice?.source ?? null
	useEffect(() => {
		let cancelled = false
		setBackgroundEquipmentOffer(null)
		setBackgroundEquipmentError(null)
		if (equipmentBackgroundName === null || equipmentBackgroundSource === null) return
		if (equipmentBackgroundSource === CUSTOM_BACKGROUND_SOURCE) {
			setBackgroundEquipmentOffer(CUSTOM_BACKGROUND_EQUIPMENT)
			return
		}
		loadBackgroundStartingEquipment(equipmentBackgroundName, equipmentBackgroundSource)
			.then((offer) => {
				if (!cancelled) setBackgroundEquipmentOffer(offer)
			})
			.catch((error: unknown) => {
				if (!cancelled) setBackgroundEquipmentError(error instanceof Error ? error.message : String(error))
			})
		return () => {
			cancelled = true
		}
	}, [equipmentBackgroundName, equipmentBackgroundSource])

	/** What the class step's pickers require here, read through the pickers' own loaders so the gate and the UI cannot disagree. A failed load means the pickers show their own error, so it asks for nothing rather than locking the step for good. */
	const pickClassName = state.data.classChoice?.className ?? null
	const pickClassSource = state.data.classChoice?.classSource ?? null
	const pickLevel = state.data.classChoice?.level ?? null
	const pickSubclass = state.data.subclass
	const classPickKey = pickClassName === null ? null : `${pickClassName}|${pickClassSource}|${pickLevel}|${pickSubclass?.name ?? ''}|${pickSubclass?.source ?? ''}`
	useEffect(() => {
		let cancelled = false
		setClassPickShape(null)
		if (pickClassName === null || pickClassSource === null || pickLevel === null || classPickKey === null) return
		void Promise.allSettled([
			loadSubclassLevelFor(pickClassName, pickClassSource),
			loadFightingStyleGrantLevel(pickClassName, pickClassSource),
			loadMasteryCountFor(pickClassName, pickClassSource, pickLevel),
			pickSubclass ? loadOptionalFeatureChoicesFor(pickClassName, pickClassSource, pickSubclass.name, pickSubclass.source, pickLevel) : Promise.resolve(null),
			loadClassSkillChoice(pickClassName, pickClassSource),
			loadClassFeatureChoices(pickClassName, pickClassSource, pickLevel),
			loadExpertiseEligibility(pickClassName, pickClassSource, pickLevel),
		]).then(([subclassLevel, styleLevel, masteryCount, optional, skills, featureChoices, expertise]) => {
			if (cancelled) return
			// F-1: a failed loader relaxes only its own pick (null); its picker shows the error.
			const requirements: ClassPickRequirements = {
				subclass: subclassLevel.status === 'fulfilled' ? subclassLevel.value !== null && pickLevel >= subclassLevel.value : null,
				fightingStyle: styleLevel.status === 'fulfilled' ? styleLevel.value !== null && pickLevel >= styleLevel.value : null,
				masteryCount: masteryCount.status === 'fulfilled' ? (masteryCount.value ?? 0) : null,
				optionalFeatureCount: optional.status === 'fulfilled' ? (optional.value?.count ?? 0) : null,
				...(optional.status === 'fulfilled' && optional.value && pickSubclass
					? {
							ineligibleOptionalFeatures: optional.value.options
								.filter((option) => !subclassOptionPrerequisites(option, pickClassName, pickLevel, pickSubclass.name).eligible && !held?.subclassOptionalFeatures.includes(option.name))
								.map((option) => option.name),
						}
					: {}),
				skillCount: skills.status === 'fulfilled' ? skills.value.count : null,
				classFeatureNames: featureChoices.status === 'fulfilled' ? featureChoices.value.map((choice) => choice.featureName) : null,
				expertiseCount: expertise.status === 'fulfilled' ? (expertise.value?.count ?? 0) : null,
			}
			setClassPickShape({ key: classPickKey, requirements })
			// D251: only a new character's level can change; Edit Character and level up keep theirs.
			if (character === undefined) dispatch({ type: 'pruneClassPicks', requirements })
		})
		return () => {
			cancelled = true
		}
		// pickSubclass is read through classPickKey; the object itself changes identity on unrelated edits.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [classPickKey])

	/** D329: the raised class's own mastery and Expertise counts one level lower — the held picks above them came from the other classes. */
	const [previousClassCounts, setPreviousClassCounts] = useState<{ key: string; mastery: number | null; expertise: number | null } | null>(null)
	const previousCountsKey = multiclassLevelUp ? `${levelUp.className}|${levelUp.classSource}|${levelUp.classLevel - 1}` : null
	useEffect(() => {
		if (previousCountsKey === null || !levelUp) return
		let cancelled = false
		void Promise.allSettled([
			loadMasteryCountFor(levelUp.className, levelUp.classSource, levelUp.classLevel - 1),
			loadExpertiseEligibility(levelUp.className, levelUp.classSource, levelUp.classLevel - 1),
		]).then(([mastery, expertise]) => {
			if (cancelled) return
			setPreviousClassCounts({
				key: previousCountsKey,
				mastery: mastery.status === 'fulfilled' ? (mastery.value ?? 0) : null,
				expertise: expertise.status === 'fulfilled' ? (expertise.value?.count ?? 0) : null,
			})
		})
		return () => {
			cancelled = true
		}
		// levelUp is read through previousCountsKey.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [previousCountsKey])
	const previousCounts = previousClassCounts?.key === previousCountsKey ? previousClassCounts : null
	/** D330: the multiclass skill/tool pick the entered class owes on the Languages step. */
	const [multiclassShape, setMulticlassShape] = useState<{ key: string; shape: MulticlassPickShape | null; error: string | null } | null>(null)
	const multiclassShapeKey = levelUp && enteringClass ? `${levelUp.className}|${levelUp.classSource}` : null
	useEffect(() => {
		if (multiclassShapeKey === null || !levelUp) return
		let cancelled = false
		loadMulticlassPickShape(levelUp.className, levelUp.classSource)
			.then((shape) => {
				if (!cancelled) setMulticlassShape({ key: multiclassShapeKey, shape, error: null })
			})
			.catch((error: unknown) => {
				if (!cancelled) setMulticlassShape({ key: multiclassShapeKey, shape: null, error: error instanceof Error ? error.message : String(error) })
			})
		return () => {
			cancelled = true
		}
		// levelUp is read through multiclassShapeKey.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [multiclassShapeKey])
	const enteredShape = multiclassShape?.key === multiclassShapeKey ? multiclassShape : null
	const multiclassPickCount = multiclassShapeKey === null ? 0 : enteredShape?.shape ? (enteredShape.shape.skills?.count ?? 0) + (enteredShape.shape.tools?.count ?? 0) : null

	/** D333: a multiclass Edit's character-wide counts — every held class at its locked level, the first class's skills, the later classes' multiclass picks. */
	const [heldClassData, setHeldClassData] = useState<{ key: string; data: HeldClassData } | null>(null)
	const heldDataKey = multiclassEdit ? JSON.stringify([character.classes.map(({ className, classSource, level }) => [className, classSource, level]), character.levelOrder?.[0] ?? null]) : null
	useEffect(() => {
		if (heldDataKey === null || !character) return
		let cancelled = false
		const first = firstClass(character)
		const later = character.classes.filter((entry) => first === undefined || !isClass(entry, first))
		void Promise.all([
			Promise.allSettled(character.classes.map((entry) => loadMasteryCountFor(entry.className, entry.classSource, entry.level))),
			Promise.allSettled(character.classes.map((entry) => loadExpertiseEligibility(entry.className, entry.classSource, entry.level))),
			first ? loadClassSkillChoice(first.className, first.classSource).then((choice) => choice.count, () => null) : Promise.resolve(null),
			Promise.allSettled(later.map((entry) => loadMulticlassPickShape(entry.className, entry.classSource))),
		]).then(([masteries, expertise, firstSkillCount, shapes]) => {
			if (cancelled) return
			setHeldClassData({
				key: heldDataKey,
				data: {
					classes: character.classes.map((entry, index) => ({ entry, mastery: settledValue(masteries[index]!), expertise: settledValue(expertise[index]!) })),
					firstSkillCount,
					pickShapes: later.map((entry, index) => {
						const shape = shapes[index]!
						return { entry, shape: shape.status === 'fulfilled' ? shape.value : null, error: shape.status === 'rejected' ? (shape.reason instanceof Error ? shape.reason.message : String(shape.reason)) : null }
					}),
				},
			})
		})
		return () => {
			cancelled = true
		}
		// character is read through heldDataKey.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [heldDataKey])
	const heldData = heldClassData?.key === heldDataKey ? heldClassData.data : null
	const isActiveClass = (entry: { className: string; classSource: string }): boolean => state.data.classChoice !== null && isClass(entry, state.data.classChoice)
	/** D335: the active class's own grants in a multiclass Edit, and every pick split into its own and the other classes'. */
	const activeHeldCounts = heldData?.classes.find((cls) => isActiveClass(cls.entry))
	const ownExpertise = activeClassPicks(state.data, 'expertiseSkills')
	const otherExpertise = state.data.expertiseSkills.filter((skill) => !ownExpertise.includes(skill))
	const ownMasteries = activeClassPicks(state.data, 'masteries')
	const otherMasteries = state.data.masteries.filter((weapon) => !ownMasteries.includes(weapon))
	/** D333: each later class's multiclass slots filled; a shape still loading keeps the step incomplete, a failed one asks for nothing (its slots show the error). */
	const editMulticlassPicksComplete =
		!multiclassEdit ||
		(heldData !== null &&
			heldData.pickShapes.every(({ entry, shape, error }) => {
				if (error !== null || shape === null) return error !== null
				const own = (state.data.multiclassPicks ?? []).filter((pick) => isClass(pick, entry))
				return own.filter((pick) => pick.kind === 'skill').length === (shape.skills?.count ?? 0) && own.filter((pick) => pick.kind === 'tool').length === (shape.tools?.count ?? 0)
			}))

	const masteryOffset = held && previousCounts?.mastery != null ? held.masteries.length - previousCounts.mastery : 0
	const expertiseOffset = held && previousCounts?.expertise != null ? held.expertiseSkills.length - previousCounts.expertise : 0

	/**
	 * The number of subclass spell-choice slots unlocked at the chosen class
	 * level (build order step 6, slice d6b) — needed synchronously for the
	 * 'spells' step's own completion check (isStepComplete/isReadyToSave in
	 * wizardState.ts), same reasoning as featAsiGrantCount/expertiseEligibility
	 * above: the picker's own panel loads this data too, but the wizard needs
	 * to know the required count before that panel would ever mount.
	 */
	useEffect(() => {
		let cancelled = false
		if (!state.data.classChoice || !state.data.subclass || !isSubclassSpellChoice(state.data.subclass)) {
			setSubclassSpellChoiceSlotCount(0)
			return
		}
		loadSubclassSpellChoiceShape(state.data.subclass.name, state.data.subclass.source, state.data.classChoice.className, state.data.classChoice.classSource)
			.then((shape) => {
				if (cancelled) return
				setSubclassSpellChoiceSlotCount(unlockedSubclassSpellChoiceSlots(shape, state.data.classChoice!.level).length)
			})
			.catch(() => {
				/* SubclassSpellChoicePicker itself surfaces load errors; this lookup (for step completion) is best-effort. */
			})
		return () => {
			cancelled = true
		}
	}, [state.data.classChoice, state.data.subclass])

	/**
	 * The class's OWN optionalfeatureProgression groups (build order step 6a,
	 * slice 2) — loaded separately from ClassOptionalFeaturePicker's own fetch,
	 * same duplication the expertise/featAsi lookups below already accept: the
	 * class step's completion check needs the granted counts, and the picker's
	 * panel is not the thing that gates the step. Keyed to class and level
	 * only; a class-level grant does not wait for a subclass (D13).
	 */
	useEffect(() => {
		let cancelled = false
		if (!state.data.classChoice) {
			setClassOptionalFeatureGroups([])
			return
		}
		loadClassOptionalFeatureGroups(state.data.classChoice.className, state.data.classChoice.classSource, state.data.classChoice.level)
			.then((groups) => {
				if (cancelled) return
				setClassOptionalFeatureGroups(groups)
				// D256: as D251, only a new character's level can change.
				if (character === undefined) dispatch({ type: 'pruneClassOptionalFeatures', featureTypes: groups.map((group) => group.featureType) })
			})
			.catch(() => {
				/* ClassOptionalFeaturePicker itself surfaces load errors; this lookup (for step completion) is best-effort. */
			})
		return () => {
			cancelled = true
		}
	}, [state.data.classChoice])

	/**
	 * The D21 class-feature choices granted by this level (Divine Order, Primal
	 * Order, Elemental Fury) — loaded here as well as in the picker for the same
	 * reason the class-optional-feature groups above are: the class step's
	 * completion gate needs them, and the picker's panel is not what gates the
	 * step. Class and level only; these never wait for a subclass.
	 */
	useEffect(() => {
		let cancelled = false
		if (!state.data.classChoice) {
			setClassFeatureChoices([])
			return
		}
		loadClassFeatureChoices(state.data.classChoice.className, state.data.classChoice.classSource, state.data.classChoice.level)
			.then((choices) => {
				if (!cancelled) setClassFeatureChoices(choices)
			})
			.catch(() => {
				/* ClassFeatureChoicePicker itself surfaces load errors; this lookup (for step completion) is best-effort. */
			})
		return () => {
			cancelled = true
		}
	}, [state.data.classChoice])

	/** The pick counts each CHOSEN option requires, for the step-completion gate below. Empty for every option that grants literal spells or none. */
	useEffect(() => {
		let cancelled = false
		const chosen = state.data.classOptionalFeatureChoices.flatMap((entry) =>
			choiceNames(entry.choices).map((optionName) => ({ featureType: entry.featureType, optionName })),
		)
		if (chosen.length === 0) {
			setOptionalFeatureSpellRequirements([])
			return
		}
		Promise.all(
			chosen.map(async (option) => {
				const shape = await loadOptionalFeatureSpellChoiceShape(option.optionName, option.featureType)
				return offersSpellChoice(shape) ? { ...option, ...requiredSpellChoiceCounts(shape) } : null
			}),
		)
			.then((requirements) => {
				if (!cancelled) setOptionalFeatureSpellRequirements(requirements.filter((r): r is OptionalFeatureSpellRequirement => r !== null))
			})
			.catch(() => {
				/* Best-effort, same as the groups lookup above — the picker itself still renders. */
			})
		return () => {
			cancelled = true
		}
	}, [state.data.classOptionalFeatureChoices])

	/** spells.json details, for the one thing the class step needs from them: which of the character's cantrips deal damage (D21, Agonizing Blast). Loaded once, independent of class/level. */
	useEffect(() => {
		let cancelled = false
		loadSpellDetails()
			.then((details) => {
				if (!cancelled) setSpellDetails(details)
			})
			.catch(() => {
				/* Leaves damagingCantripNames/damagingAttackCantripNames null below, which keeps the `choose` prerequisites reporting unmet with their own text rather than guessing. */
			})
		return () => {
			cancelled = true
		}
	}, [])

	useEffect(() => {
		let cancelled = false
		loadResolverData()
			.then((data) => {
				if (!cancelled) setResolverData(data)
			})
			.catch(() => {
				/* Spell text still renders; only ref* links inside it stay unresolved. */
			})
		return () => {
			cancelled = true
		}
	}, [])

	useEffect(() => {
		let cancelled = false
		loadPickSourceLookup()
			.then((lookup) => {
				// Wrapped: a bare function would be taken as a state updater.
				if (!cancelled) setPickSources(() => lookup)
			})
			.catch(() => {
				/* Picks then save without a source and keep reading by name (D318). */
			})
		return () => {
			cancelled = true
		}
	}, [])

	/**
	 * The subclass's always-prepared grants — the single computation behind
	 * both AlwaysPreparedSpellsList (rendered from this state) and the D71
	 * "already has it" set, so the two can never disagree. The Warlock's own
	 * Pact Magic slot table is read straight off `spellSlotsClassData` (already
	 * loaded for this step — never a second slot computation) and passed
	 * through, so a pact-slot-RANK-keyed grant (Hexblade/Fathomless, D62) is
	 * resolved here exactly as the sheet resolves it.
	 */
	useEffect(() => {
		let cancelled = false
		const classChoice = state.data.classChoice
		const subclass = state.data.subclass
		if (!classChoice || !subclass) {
			setSubclassAlwaysPrepared([])
			setSubclassAlwaysPreparedError(null)
			return
		}
		const pactSlotsByLevel =
			spellSlotsClassData.find((entry) => entry.className === classChoice.className && entry.classSource === classChoice.classSource)?.pactSlotsByLevel ??
			undefined
		const chosenClass = { className: classChoice.className, classSource: classChoice.classSource, subclass: subclass.name }
		const chosenEntry =
			genieEntryFor(chosenClass, state.data.genieKind) ?? landEntryFor(chosenClass, character?.play?.circleLand) ?? affinityEntryFor(chosenClass, state.data.divineSoulAffinity)
		loadSubclassAlwaysPreparedSpells(subclass.name, subclass.source, classChoice.className, classChoice.classSource, classChoice.level, pactSlotsByLevel, chosenEntry, affinitySwapFor({ ...chosenClass, level: classChoice.level }, state.data.divineSoulAffinity, state.data.divineSoulSpell))
			.then((granted) => {
				if (cancelled) return
				const spells = preparedSubclassGrants(granted, subclass.name)
				setSubclassAlwaysPrepared(spells)
				setSubclassAlwaysPreparedError(null)
				dispatch({ type: 'dropAlwaysPreparedPicks', className: classChoice.className, classSource: classChoice.classSource, subclassName: subclass.name, alwaysPrepared: spells })
			})
			.catch((error: unknown) => {
				// D43: keep the failure visible — AlwaysPreparedSpellsList shows this instead of an empty list.
				if (!cancelled) setSubclassAlwaysPreparedError(error instanceof Error ? error.message : String(error))
			})
		return () => {
			cancelled = true
		}
	}, [state.data.classChoice, state.data.subclass, state.data.genieKind, state.data.divineSoulAffinity, state.data.divineSoulSpell, spellSlotsClassData, character?.play?.circleLand])

	/** D192: the class record's own always-prepared grants; a failed load leaves the list empty, like the other best-effort grant loads. */
	useEffect(() => {
		let cancelled = false
		const classChoice = state.data.classChoice
		if (!classChoice) {
			setClassAlwaysPrepared([])
			return
		}
		loadClassAlwaysPreparedSpells(classChoice.className, classChoice.classSource, classChoice.level)
			.then((spells) => {
				if (cancelled) return
				setClassAlwaysPrepared(spells)
				// D340: a class grant arriving at a later level (Divine Smite at Paladin 2) drops the same pick, as D339 does for a subclass.
				dispatch({ type: 'dropAlwaysPreparedPicks', className: classChoice.className, classSource: classChoice.classSource, subclassName: null, alwaysPrepared: spells })
			})
			.catch(() => {
				if (!cancelled) setClassAlwaysPrepared([])
			})
		return () => {
			cancelled = true
		}
	}, [state.data.classChoice])

	/** D331: what the character's other held classes already have always prepared, for the notice on a spell pick. D333: in a multiclass Edit too. */
	const preparedOthers =
		character && levelUp
			? character.classes.filter((entry) => !isClass(entry, levelUp))
			: multiclassEdit && state.data.classChoice
				? draftClasses.filter((entry) => !isClass(entry, state.data.classChoice!))
				: []
	const preparedOthersKey = JSON.stringify(preparedOthers)
	useEffect(() => {
		let cancelled = false
		if (preparedOthers.length === 0) {
			setHeldPrepared([])
			return
		}
		loadHeldClassPrepared(preparedOthers, spellSlotsClassData, character?.genieKind ?? state.data.genieKind, character?.play?.circleLand, state.data.divineSoulAffinity, state.data.divineSoulSpell).then((groups) => {
			if (!cancelled) setHeldPrepared(groups)
		})
		return () => {
			cancelled = true
		}
		// preparedOthers is read through preparedOthersKey.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [preparedOthersKey, spellSlotsClassData, character?.genieKind, state.data.genieKind, state.data.divineSoulAffinity, state.data.divineSoulSpell, character?.play?.circleLand])

	/** D419: the cantrips a class Fighting Style teaches (Blessed / Druidic Warrior), of every class this draft holds. The wizard keeps a style by name, its source is looked up as saveCharacter does. */
	const draftStyleSpells: CharacterFightingStyle[] = [
		...[state.data, ...(state.data.otherClasses ?? [])].flatMap(({ classChoice, fightingStyle, fightingStyleSpells }) => {
			const source = fightingStyle === null ? undefined : pickSources?.('FS', fightingStyle)
			return classChoice && fightingStyle !== null && fightingStyleSpells !== null && source !== undefined
				? [{ className: classChoice.className, classSource: classChoice.classSource, name: fightingStyle, source, filterChoiceSpells: fightingStyleSpells }]
				: []
		}),
		...(multiclassLevelUp ? (character.fightingStyles ?? []).filter((style) => style.filterChoiceSpells && (style.className !== levelUp.className || style.classSource !== levelUp.classSource)) : []),
	]
	const draftStyleSpellsKey = JSON.stringify(draftStyleSpells)

	/** Feat-granted spells — fixed grants AND the player's own Magic Initiate / filter-choice picks, both keyed to the granting feat by featSpells.ts. */
	useEffect(() => {
		let cancelled = false
		if (draftFeatInstances.length === 0 && draftStyleSpells.length === 0) {
			setFeatGrantedSpells([])
			setFeatGrantedSpellsError(null)
			return
		}
		loadFeatGrantedSpells({
			id: '',
			name: state.data.name,
			classes: draftClasses,
			featAsiChoices: state.data.featAsiChoices,
			...(draftBackground ? { background: draftBackground } : {}),
			...(draftGrantedFeats ? { grantedFeats: draftGrantedFeats } : {}),
			...(draftOptionalFeatureChoices.length > 0 ? { optionalFeatureChoices: draftOptionalFeatureChoices } : {}),
			...(character?.inventory !== undefined ? { inventory: character.inventory } : {}),
			fightingStyles: draftStyleSpells,
		})
			.then((spells) => {
				if (cancelled) return
				setFeatGrantedSpells(spells)
				setFeatGrantedSpellsError(null)
			})
			.catch((error: unknown) => {
				// D43: a failed load must not silently shrink the D71 "already have it" set — raise the spells-step note.
				if (!cancelled) setFeatGrantedSpellsError(error instanceof Error ? error.message : String(error))
			})
		return () => {
			cancelled = true
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `name` only rides along on the draft Character; refetching when the player types would be pure waste.
	}, [state.data.featAsiChoices, state.data.classChoice, state.data.subclass, draftBackground?.name, draftBackground?.source, backgroundFeatOverride, draftGrantedFeats, draftOptionalFeatureChoices, character?.inventory, draftFeatInstances.length, draftStyleSpellsKey])

	/**
	 * Optional-feature-granted spells, from BOTH progressions at once: the
	 * subclass's picks (class step) and the class's own (classOptionalFeatures
	 * step), joined into the storage shape the same way saveCharacter does.
	 */
	useEffect(() => {
		let cancelled = false
		const subclassEntries: CharacterOptionalFeatureChoice[] =
			state.data.optionalFeatureChoices.length > 0 && state.data.subclass?.featureType
				? [{ featureType: state.data.subclass.featureType, choices: state.data.optionalFeatureChoices.map((name) => ({ name })) }]
				: []
		const selection = [...subclassEntries, ...state.data.classOptionalFeatureChoices]
		if (selection.length === 0) {
			setOptionalFeatureGrantedSpells([])
			setOptionalFeatureGrantedSpellsError(null)
			return
		}
		loadOptionalFeatureGrantedSpells({ optionalFeatureChoices: selection })
			.then((spells) => {
				if (cancelled) return
				setOptionalFeatureGrantedSpells(spells)
				setOptionalFeatureGrantedSpellsError(null)
			})
			.catch((error: unknown) => {
				// D43: same as the feat-granted load above — the D71 set must not silently lose entries.
				if (!cancelled) setOptionalFeatureGrantedSpellsError(error instanceof Error ? error.message : String(error))
			})
		return () => {
			cancelled = true
		}
	}, [state.data.optionalFeatureChoices, state.data.classOptionalFeatureChoices, state.data.subclass])

	/** D454: the species' fixed spells, so a spell picker shows them as already had (D280). */
	const draftClassesKey = JSON.stringify(draftClasses)
	useEffect(() => {
		let cancelled = false
		const species = state.data.speciesChoice
		if (!species) {
			setSpeciesGrantedSpells([])
			setSpeciesGrantedSpellsError(null)
			return
		}
		loadRaceSpells({ id: '', name: '', classes: draftClasses, species })
			.then((grants) => {
				if (cancelled) return
				setSpeciesGrantedSpells(grants.spells)
				setSpeciesGrantedSpellsError(null)
			})
			.catch((error: unknown) => {
				if (!cancelled) setSpeciesGrantedSpellsError(error instanceof Error ? error.message : String(error))
			})
		return () => {
			cancelled = true
		}
		// draftClasses is read through draftClassesKey.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [state.data.speciesChoice, draftClassesKey])

	/**
	 * Loaded separately from ExpertisePicker's own fetch (same duplication
	 * SubclassPicker already accepts above) — the wizard needs to know
	 * whether the 'expertise' step exists at all, before that step's own
	 * panel would ever mount.
	 */
	useEffect(() => {
		let cancelled = false
		if (!state.data.classChoice) {
			setExpertiseEligibility(null)
			return
		}
		loadExpertiseEligibility(
			state.data.classChoice.className,
			state.data.classChoice.classSource,
			state.data.classChoice.level,
		)
			.then((eligibility) => {
				if (!cancelled) setExpertiseEligibility(eligibility)
			})
			.catch(() => {
				/* ExpertisePicker itself surfaces load errors; this lookup (for step visibility) is best-effort. */
			})
		return () => {
			cancelled = true
		}
	}, [state.data.classChoice])

	/** Same reasoning as the expertise effect above — the wizard needs the grant count for step visibility before FeatAsiPicker's own panel would mount. */
	useEffect(() => {
		let cancelled = false
		if (!state.data.classChoice) {
			setFeatAsiGrantCount(0)
			return
		}
		loadFeatAsiGrants(state.data.classChoice.className, state.data.classChoice.classSource, state.data.classChoice.level)
			.then((grants) => {
				if (!cancelled) setFeatAsiGrantCount(grants.length)
			})
			.catch(() => {
				/* FeatAsiPicker itself surfaces load errors; this lookup (for step visibility) is best-effort. */
			})
		return () => {
			cancelled = true
		}
	}, [state.data.classChoice])

	/**
	 * The feats needing an ability choice (half-feat ability-choice slice) —
	 * loaded once, independent of class/level like the feat list itself.
	 * Duplicates FeatAsiPicker's own `loadFeats` fetch, same as the other
	 * best-effort lookups above — the wizard needs this for the 'featAsi'
	 * step's completion check before that step's own panel would mount.
	 */
	useEffect(() => {
		let cancelled = false
		loadFeats()
			.then((feats) => {
				if (!cancelled) setFeatsNeedingAbilityChoice(featsRequiringAbilityChoice(feats))
			})
			.catch(() => {
				/* FeatAsiPicker itself surfaces load errors; this lookup (for step completion) is best-effort. */
			})
		return () => {
			cancelled = true
		}
	}, [])

	const selectedBackground = draftBackgroundEntry

	/** D18: the background's two fixed skills are shown to the class skill picker as already granted, not offered again. */
	const backgroundSkillsAsDisabled: DisabledSkill[] = selectedBackground
		? selectedBackground.skillProficiencies.map((skill) => ({ skill, source: selectedBackground.name }))
		: []

	/** D18/D44: what the class step has already granted, shown to the species and background steps. */
	// D321: class skills are the first class's, whichever class this level up raises or enters.
	const classSkillsClass = (levelUp || multiclassEdit) && character ? firstClass(character) : undefined
	/** D321: a level up of a later class never asks for class skills — a save without them gets the first class's in Edit Character. */
	const asksClassSkills =
		held === null || (held.classSkills.length === 0 && (!classSkillsClass || !state.data.classChoice || isClass(classSkillsClass, state.data.classChoice)))
	const classSkillsSource = classSkillsClass ? classSkillsClass.className : state.data.classChoice?.className
	const classSkillsAsDisabled: DisabledSkill[] = classSkillsSource ? state.data.classSkills.map((skill) => ({ skill, source: classSkillsSource })) : []

	/**
	 * D44: species is chosen before background, so by the time the player
	 * reaches the background step its skills are already known and must be
	 * flagged there — the same way the class step already flags collisions
	 * with the background's fixed skills.
	 */
	const speciesSkillsAsDisabled: DisabledSkill[] = state.data.speciesChoice
		? state.data.speciesSkills.map((skill) => ({ skill, source: state.data.speciesChoice!.name }))
		: []

	// A pick's own grant names its subclass; state.data.subclass is empty while a multiclass edit holds the subclass in the drafted classes.
	const subclassPickSource = (pick: { grantedBy: string }): string => {
		const grant = heldSubclassGrants.find((candidate) => candidate.choice?.grantedBy === pick.grantedBy)
		return grant ? subclassSkillGrantOwner(grant) : (state.data.subclass?.name ?? '')
	}
	const subclassSkillSources: DisabledSkill[] = [
		...state.data.subclassSkills.map((pick) => ({ skill: pick.name, source: subclassPickSource(pick) })),
		...heldSubclassGrants.flatMap((grant) => (grant.fixed ?? []).map((skill) => ({ skill, source: subclassSkillGrantOwner(grant) }))),
	]

	/** D330/D177: what the later steps already gave, so Edit cannot take the same skill twice. Keen Mind and Observant stay out: on a held skill they give Expertise (D501). */
	const otherSkillsAsDisabled: DisabledSkill[] = [
		...(state.data.speciesExtraSkill && state.data.speciesChoice ? [{ skill: state.data.speciesExtraSkill, source: state.data.speciesChoice.name }] : []),
		...multiclassSkillSources(state.data.multiclassPicks),
		...subclassSkillSources,
		...featSkillSources(draftFeatInstances.filter((instance) => !upgradesHeldSkill(instance)), proficiencyData.fixedSkills),
	]

	/**
	 * Every skill the character is already proficient in, from all three
	 * sources the expertise step may draw from (task instructions, point 3) —
	 * the same three lists already assembled above for D18/D44's disabled-
	 * skill wiring. First source wins if a skill somehow appears in more than
	 * one (the earlier pickers already prevent picking the same skill twice
	 * across sources, so this is a defensive dedupe, not an expected case).
	 */
	const proficientSkills: DisabledSkill[] = [
		...classSkillsAsDisabled,
		...backgroundSkillsAsDisabled,
		...speciesSkillsAsDisabled,
		// D330: a multiclass skill pick is a held skill proficiency like the others.
		...multiclassSkillSources(state.data.multiclassPicks),
	].filter((entry, index, all) => all.findIndex((other) => other.skill === entry.skill) === index)

	/**
	 * The expertise pool narrowed by the class's own restriction (Scholar),
	 * and the count clamped to what that pool can actually supply (task
	 * instructions, point 3) — never asks for more skills than the character
	 * has, and this is the exact number the 'expertise' step and the final
	 * save both require.
	 */
	// D177: a skill a subclass already gives expertise in (Scout) is never offered again.
	const featFixedExpertise = (instances: readonly FeatRef[]): string[] => instances.flatMap((instance) => proficiencyData.fixedExpertise[`${instance.name}|${instance.source}`] ?? [])
	const classFixedExpertise = [...(wizardClassChoice ? subclassExpertiseSkills(multiclassLevelUp || multiclassEdit ? draftClasses : [wizardClassChoice], state.data.subclassSkills) : []), ...featFixedExpertise(draftFeatInstances)]
	/** E-1: Expertise draws on every skill proficiency, not only class/background/species; kept apart from proficientSkills, which heldForFeat reads as "held outside the feat being edited". */
	const skillsOutsideFeats: DisabledSkill[] = [
		...proficientSkills,
		...(state.data.speciesExtraSkill && state.data.speciesChoice ? [{ skill: state.data.speciesExtraSkill, source: state.data.speciesChoice.name }] : []),
		...subclassSkillSources,
	]
	const fixedExpertise = [...classFixedExpertise, ...upgradedExpertise(draftFeatInstances, skillsOutsideFeats, proficiencyData.fixedSkills)]
	const expertiseSourceSkills = [...skillsOutsideFeats, ...featSkillSources(draftFeatInstances, proficiencyData.fixedSkills)].filter((entry, index, all) => all.findIndex((other) => other.skill === entry.skill) === index)
	/** Skills the feats already give: never offered in a class, subclass or species slot, like the feat tools beside them. */
	const heldFeatSkills = featSkillSources(draftFeatInstances, proficiencyData.fixedSkills).map((entry) => entry.skill)
	const skillsHeldForSubclass = [
		...state.data.classSkills,
		...backgroundSkillsAsDisabled.map((entry) => entry.skill),
		...state.data.speciesSkills,
		...(state.data.speciesExtraSkill ? [state.data.speciesExtraSkill] : []),
		...heldSubclassGrants.flatMap((grant) => grant.fixed ?? []),
		...heldFeatSkills,
		...(state.data.multiclassPicks ?? []).flatMap((pick) => (pick.kind === 'skill' ? [pick.name] : [])),
	]
	/** D502: every class's own style, for the styles Fighting Initiate may still teach. */
	const heldFightingStyleNames = [
		...(state.data.fightingStyle !== null ? [state.data.fightingStyle] : []),
		...(state.data.otherClasses ?? []).flatMap((stash) => (stash.fightingStyle ? [stash.fightingStyle] : [])),
		...(multiclassLevelUp ? (character.fightingStyles ?? []).map((style) => style.name) : []),
	]
	/** A Fighting Style is a feat without "repeatable": the other classes' styles and the ones taken as feats are not offered again. */
	const takenFightingStyles = [
		...(multiclassEdit
			? (state.data.otherClasses ?? []).flatMap((stash) => [
					...(stash.fightingStyle ? [{ name: stash.fightingStyle, from: stash.classChoice.className }] : []),
					...(isStyleOption(stash.subclass) ? stash.optionalFeatureChoices.map((name) => ({ name, from: stash.subclass!.name })) : []),
				])
			: levelUp && character
				? [
						...(character.fightingStyles ?? []).flatMap((style) =>
							style.className !== undefined && style.className !== state.data.classChoice?.className ? [{ name: style.name, from: style.className }] : [],
						),
						...(character.optionalFeatureChoices ?? [])
							.filter((entry) => isStyleOption(entry) && entry.featureType !== state.data.subclass?.featureType)
							.flatMap((entry) => choiceNames(entry.choices).map((name) => ({ name, from: 'another class' }))),
					]
				: []),
		...draftFeatInstances.flatMap((instance) => [instance, ...(instance.options ?? [])].map(({ name }) => ({ name, from: 'a feat' }))),
	]
	/** D335: one class's Expertise pool leaves out the skills another held class already took. */
	const classExpertisePool = (restrictedTo: readonly string[] | null | undefined, own: readonly string[], others: readonly string[]) =>
		expertisePoolOf({ sourceSkills: expertiseSourceSkills.filter((entry) => !others.includes(entry.skill)), fixedExpertise, feats: draftFeatInstances, restrictedTo, picked: own })
	const {
		taken: expertiseTaken,
		pool: expertisePool,
		stale: staleExpertise,
	} = classExpertisePool(
		multiclassEdit
			? activeHeldCounts?.expertise?.restrictedTo
			: // D329: the raised class's restriction (Scholar) does not reach picks another class granted.
				multiclassLevelUp && held && expertiseEligibility?.restrictedTo
				? [...expertiseEligibility.restrictedTo, ...held.expertiseSkills]
				: expertiseEligibility?.restrictedTo,
		ownExpertise,
		otherExpertise,
	)
	const expertiseRequiredCount = multiclassEdit
		? activeHeldCounts?.expertise
			? Math.min(activeHeldCounts.expertise.count, expertisePool.length)
			: null
		: expertiseEligibility
			? Math.min(expertiseEligibility.count + expertiseOffset, expertisePool.length)
			: null
	const replaceableExpertise = held?.expertiseSkills.filter((skill) => !expertisePool.some((entry) => entry.skill === skill))
	const expertiseSkillsAvailable = ownExpertise.every((skill) => expertisePool.some((entry) => entry.skill === skill))

	/**
	 * Slots (slice b) and counts (slice d2) via the calculation layer,
	 * reused unchanged — this only builds the draft Character they need
	 * (real classes.json data loaded once above) and reads off the single
	 * class's entry, phase-1 D11. Eldritch Knight/Arcane Trickster (D46)
	 * flow through for free: their subclass name is already on the draft,
	 * and both compute functions already fall back to the subclass's own
	 * table when the base class has none.
	 */
	const draftCharacterForSpells: Character = {
		id: '',
		name: state.data.name,
		classes: state.data.classChoice
			? [
					{
						className: state.data.classChoice.className,
						classSource: state.data.classChoice.classSource,
						subclass: state.data.subclass?.name ?? null,
						level: state.data.classChoice.level,
					},
				]
			: [],
		// The class step (D13) runs before 'spells', so a Thaumaturge/Magician pick is already stored here.
		classFeatureChoices: state.data.classFeatureChoices,
	}
	/**
	 * Slice 8b: the same shape computeMaxHitPoints and its bonus-feature
	 * lookups need (classes, species, ability scores, feats) — built from
	 * current wizard state rather than a saved Character, same reasoning as
	 * the two drafts above. Ability scores/bonus are needed for the
	 * Constitution modifier in the running total (D91); this step runs after
	 * both are set (D96), so they are always available by the time it shows.
	 * `hitPointLevels` itself is added by HitPointsPicker, not here, since
	 * it's what the picker's onChange writes.
	 */
	const draftCharacterForHitPoints: Character = {
		id: '',
		name: state.data.name,
		// D329: every class and the history with the new level, so hitDiePerLevel knows each level's die.
		classes: draftClasses,
		...(multiclassDraft?.levelOrder ? { levelOrder: multiclassDraft.levelOrder } : {}),
		...(state.data.speciesChoice ? { species: state.data.speciesChoice } : {}),
		...(state.data.abilityScores ? { abilityScores: state.data.abilityScores } : {}),
		...(state.data.backgroundChoice && Object.keys(state.data.backgroundChoice.abilityBonus).length > 0
			? { abilityBonus: state.data.backgroundChoice.abilityBonus }
			: {}),
		...(state.data.featAsiChoices.length > 0 ? { featAsiChoices: state.data.featAsiChoices } : {}),
		...(draftBackground ? { background: draftBackground } : {}),
		...(draftGrantedFeats ? { grantedFeats: draftGrantedFeats } : {}),
		// D376: a feat from Lessons of the First Ones counts only while the draft holds the invocation.
		...(draftOptionalFeatureChoices.length > 0 ? { optionalFeatureChoices: draftOptionalFeatureChoices } : {}),
		/* R14b: HitPointsPicker adds the carried items' max-HP bonuses to the maximum it shows, as the sheet does. */
		...(character?.inventory !== undefined ? { inventory: character.inventory } : {}),
	}

	/** W16: the ASI / Feat step's table counts ASI and feats only, as the Ability scores step's does — no item bonuses. D253: also the base of each card's prerequisite scores; memoised so the step's evaluation is too (D116). */
	// Divine Order, Primal Order and the Kensei weapons grant proficiencies; the wizard holds one class's choices at a time.
	const draftClassFeatureChoices = [
		...state.data.classFeatureChoices,
		...(state.data.otherClasses ?? []).flatMap((stash) => stash.classFeatureChoices),
		...(multiclassLevelUp ? (character.classFeatureChoices ?? []).filter((choice) => !isClass(choice, levelUp)) : []),
	]
	const abilityTableDraft = useMemo<Character>(
		() => {
			const { inventory: _inventory, ...draft } = draftCharacterForHitPoints
			return { ...draft, classFeatureChoices: draftClassFeatureChoices }
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps -- draftCharacterForHitPoints is rebuilt every render; only these parts of it reach a score (the name and hit points do not; the classes do through the level 20 capstones, D449).
		[state.data.abilityScores, state.data.backgroundChoice, state.data.grantedFeats, state.data.featAsiChoices, draftBackground?.name, draftBackground?.source, backgroundFeatOverride, draftOptionalFeatureChoices, JSON.stringify(draftClasses), JSON.stringify(draftClassFeatureChoices)],
	)
	// D379: a Lessons of the First Ones feat that is awake blocks a repeat like a manual one, under its own label.
	const featAsiManualFeats = useMemo(
		() => [
			...state.data.grantedFeats.filter((feat) => feat.origin === 'manual'),
			...draftFeatInstances.filter((instance) => instance.origin === 'invocation').map((instance) => ({ name: instance.name, source: instance.source, label: featOriginLabel(instance) })),
		],
		[state.data.grantedFeats, draftFeatInstances],
	)
	const featAsiItemFeats = useMemo(() => draftFeatInstances.filter((instance) => instance.origin === 'item'), [draftFeatInstances])
	const speciesFeatEntry = state.data.grantedFeats.find((feat) => feat.origin === 'species')
	const speciesFeat = useMemo(
		() => (speciesFeatEntry ? { name: speciesFeatEntry.name, source: speciesFeatEntry.source } : null),
		// eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the feat's identity, not the entry rebuilt with each sub-choice.
		[speciesFeatEntry?.name, speciesFeatEntry?.source],
	)
	const speciesFeatLoad = useSpeciesOriginFeat(state.data.speciesChoice)
	const speciesFeatTaken = useMemo(
		() => [...grantedFeatsOf(backgroundOriginFeat, featAsiManualFeats, featAsiItemFeats), ...pickedFeats(state.data.featAsiChoices, () => true)],
		[backgroundOriginFeat, featAsiManualFeats, featAsiItemFeats, state.data.featAsiChoices],
	)
	const featAsiLoad = useFeatAsiStepData(
		state.data.classChoice?.className ?? null,
		state.data.classChoice?.classSource ?? null,
		state.data.classChoice?.level ?? 0,
		state.data.speciesChoice?.name ?? null,
		state.data.speciesChoice?.source ?? null,
		state.data.speciesSize,
		multiclassDraft,
		wizardClassChoice?.subclass ?? null,
	)
	const featAsiEligibleLevelCount = multiclassLevelUp || multiclassEdit ? (featAsiLoad.status === 'ready' ? featAsiLoad.data.grants.length : 0) : featAsiGrantCount
	const heldFeatAsiLevels = useMemo(() => (levelUp && character ? (character.featAsiChoices ?? []).map((choice) => choice.level) : undefined), [levelUp, character])
	/** D254: an invalid feat choice locks the step's Next, except at a level a level up cannot change. Still loading keeps the step incomplete; a failed load relaxes it (the picker shows the error). */
	const featAsiChoicesValid = useMemo(
		() => featAsiStepValid(featAsiLoad, state.data.featAsiChoices, grantedFeatsOf(backgroundOriginFeat, featAsiManualFeats, featAsiItemFeats, speciesFeat), abilityTableDraft, heldFeatAsiLevels),
		[featAsiLoad, state.data.featAsiChoices, backgroundOriginFeat, speciesFeat, featAsiManualFeats, featAsiItemFeats, abilityTableDraft, heldFeatAsiLevels],
	)

	/** As draftCharacterForHitPoints, plus the picks the hit points step itself owns (D107 needs the running total, not just its inputs) and the manual override (D9), so a character with one keeps it. */
	const draftCharacterForMaxHp: Character = {
		...draftCharacterForHitPoints,
		...(state.data.hitPointLevels.length > 0 ? { hitPointLevels: state.data.hitPointLevels } : {}),
		...(character?.maxHpOverride !== undefined ? { maxHpOverride: character.maxHpOverride } : {}),
	}

	const draftCharacterForProficiencies: Character = {
		...draftCharacterForHitPoints,
		toolChoices: state.data.toolChoices,
		classFeatureChoices: draftClassFeatureChoices,
		kenseiWeapons: heldKenseiWeapons(draftClasses, state.data.kenseiWeapons),
		...(state.data.multiclassPicks ? { multiclassPicks: state.data.multiclassPicks } : {}),
		languages: [
			{ ...AUTOMATIC_LANGUAGE, grantedBy: 'automatic' },
			...state.data.languageChoice.map((language) => ({ ...language, grantedBy: 'creation' as const })),
			...state.data.featureLanguages,
		],
	}

	const kenseiSlots = wizardKenseiSlots(state.data, levelUp?.level ?? null, heldClassesCondition)
	const kenseiWanted = kenseiSlots.length > 0
	const [kenseiRangedWeapons, setKenseiRangedWeapons] = useState<ReadonlySet<string> | null>(null)
	useEffect(() => {
		if (!kenseiWanted || kenseiRangedWeapons !== null) return
		let cancelled = false
		// A failed load keeps the set null, so the step stays blocked; KenseiWeaponSlots shows the error itself.
		loadKenseiWeaponOptions()
			.then((options) => {
				if (!cancelled) setKenseiRangedWeapons(new Set(options.filter((option) => option.ranged).map((option) => option.name)))
			})
			.catch(() => {})
		return () => {
			cancelled = true
		}
	}, [kenseiWanted, kenseiRangedWeapons])
	const courtierClass = wizardClass(state.data)
	// D344: a level up asks only on the level that brings Elegant Courtier.
	// D461: a multiclass Edit reads every held class, or a choice left empty could be reached from one class only.
	const choiceClasses = heldClassesCondition ?? (courtierClass ? [courtierClass] : [])
	const courtierOffered = courtierClass !== null && hasElegantCourtier(choiceClasses) && (!levelUp || courtierClass.level === ELEGANT_COURTIER_LEVEL)
	const wisdomSaveHeld = useWisdomSaveHeld(draftCharacterForProficiencies, courtierOffered)
	useEffect(() => {
		if (wisdomSaveHeld === false && state.data.elegantCourtierSave !== null) dispatch({ type: 'setElegantCourtierSave', save: null })
	}, [wisdomSaveHeld, state.data.elegantCourtierSave])
	// D407: a level up asks only when it brings the subclass; creation and Edit always ask. D408: or when the stored Genie has no kind yet.
	const genieOffered = choiceClasses.some(isGenieClass) && (held === null || held.subclass === null || character?.genieKind === undefined)
	// D460: the affinity is asked for in the same places.
	const affinityOffered = choiceClasses.some(isDivineSoulClass) && (held === null || held.subclass === null || character?.divineSoulAffinity === undefined)
	const ownClass = wizardClass(state.data)
	const affinityClass = ownClass && isDivineSoulClass(ownClass) ? ownClass : null

	/** Every tool held apart from the class, subclass and species picks themselves; feats are left out (D174). */
	const toolsHeldApartFromPicks = (): string[] =>
		toolsHeldElsewhere(computeProficiencies({ ...draftCharacterForProficiencies, toolChoices: [] }, proficiencyData.classes, [], proficiencyData.feats).tools, null)

	/** D160: everything the character has apart from the feat at `key` — the other feats' picks included. */
	function heldForFeat(key: FeatInstanceKey): FeatChoiceHeld {
		const others = draftFeatInstances.filter((instance) => instance.key !== key)
		const proficiencies = computeProficiencies(draftCharacterForProficiencies, proficiencyData.classes, others, proficiencyData.feats)
		return {
			heldSkills: [
				...proficientSkills,
				...(state.data.speciesExtraSkill && state.data.speciesChoice ? [{ skill: state.data.speciesExtraSkill, source: state.data.speciesChoice.name }] : []),
				...state.data.subclassSkills.map((pick) => ({ skill: pick.name, source: subclassPickSource(pick) })),
				...heldSubclassGrants.flatMap((grant) => (grant.fixed ?? []).map((skill) => ({ skill, source: subclassSkillGrantOwner(grant) }))),
				...others.flatMap((instance) => (instance.proficiencies?.skills ?? []).map((skill) => ({ skill, source: instance.name }))),
			],
			heldExpertise: [...state.data.expertiseSkills, ...fixedExpertise, ...featFixedExpertise(others), ...others.flatMap((instance) => instance.proficiencies?.expertise ?? [])],
			heldTools: toolsHeldElsewhere(proficiencies.tools, null),
			knownLanguages: proficiencies.languages.filter((item) => !item.pending).map((item) => item.label),
			magicInitiateLists: magicInitiateListsOf(others),
			mastery: { character: draftCharacterForProficiencies, chosen: [...state.data.masteries, ...featMasteryWeapons(others)] },
			options: [
				...draftOptionalFeatureChoices.flatMap((entry) => choiceNames(entry.choices)),
				...heldFightingStyleNames,
				...others.flatMap((instance) => [instance.name, ...(instance.options ?? []).map((option) => option.name)]),
			],
			damageTypes: others.flatMap((instance) => instance.damageType ?? []),
		}
	}
	/** D179: creation and level-up say a feat's own picks can wait; Edit Character is where they are made. */
	const laterNote = character === undefined || levelUp !== undefined

	/**
	 * D107: loads the maximum this save would end with, and — while
	 * editing/levelling up — what `character` had before it. Not gated on the
	 * hit points step being visited: a level-1 creation never shows that step
	 * (D92) but still needs a maximum to default `currentHp` to.
	 */
	// W-9: Constitution reaches the maximum, hence the scores and bonus in the key. F-6: a result is only used while its key still matches, so a Save or Review never reads the previous inputs' maximum.
	const maxHpKey = JSON.stringify([
		draftCharacterForMaxHp.classes.map(({ className, classSource, subclass, level }) => [className, classSource, subclass, level]),
		draftCharacterForMaxHp.levelOrder,
		draftCharacterForMaxHp.species?.name,
		draftCharacterForMaxHp.background?.source === CUSTOM_BACKGROUND_SOURCE ? '' : draftCharacterForMaxHp.background?.name, // D384: a typed custom name never reaches max HP
		draftCharacterForMaxHp.background?.source,
		draftCharacterForMaxHp.featAsiChoices,
		draftCharacterForMaxHp.abilityScores,
		draftCharacterForMaxHp.abilityBonus,
		draftCharacterForMaxHp.hitPointLevels,
		draftCharacterForMaxHp.maxHpOverride,
		draftGrantedFeats,
		draftOptionalFeatureChoices,
		backgroundFeatOverride,
	])
	useEffect(() => {
		let cancelled = false
		Promise.all([loadCharacterMaxHp(draftCharacterForMaxHp), character ? loadCharacterMaxHp(character) : Promise.resolve(null)])
			.then(([current, previous]) => {
				if (!cancelled) setMaxHpLoaded({ key: maxHpKey, character, current, previous })
			})
			.catch(() => {
				if (!cancelled) setMaxHpLoaded(null)
			})
		return () => {
			cancelled = true
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- maxHpKey stands for every input of draftCharacterForMaxHp; `character` is the "before" side.
	}, [maxHpKey, character])
	const maxHp = maxHpLoaded?.key === maxHpKey && maxHpLoaded.character === character ? maxHpLoaded : null

	/** W20: the hit die size the 'hitPoints' gate checks rolls and manual values against. */
	const hitDieKey = state.data.classChoice ? `${state.data.classChoice.className}|${state.data.classChoice.classSource}` : null
	useEffect(() => {
		if (hitDieKey === null) return
		let cancelled = false
		const [className, classSource] = hitDieKey.split('|')
		loadHitDiceClassData()
			.then((classData) => {
				const pool = computeHitDicePool([{ className: className!, classSource: classSource!, subclass: null, level: 1 }], classData)
				// A failed lookup leaves hitDie null: the gate (D258) keeps the step incomplete and the picker shows its own load error.
				if (!cancelled && pool.status === 'known') setHitDie({ key: hitDieKey, faces: pool.value[0]!.faces })
			})
			.catch(() => {
				if (!cancelled) setHitDie(null)
			})
		return () => {
			cancelled = true
		}
	}, [hitDieKey, hitDieAttempt])

	/** D329: the Review's hit dice line for a multiclass level up — every class's own dice. D333: also a multiclass Edit, whose hit points step checks each level against its own die. */
	const [multiclassHitDice, setMulticlassHitDice] = useState<{ key: string; text: string; facesByLevel: number[] | null } | null>(null)
	const multiclassHitDiceKey =
		multiclassLevelUp || multiclassEdit ? JSON.stringify([draftClasses.map(({ className, classSource, level }) => [className, classSource, level]), multiclassDraft?.levelOrder ?? null]) : null
	useEffect(() => {
		if (multiclassHitDiceKey === null) return
		let cancelled = false
		const draft: Character = { id: '', name: '', classes: draftClasses, ...(multiclassDraft?.levelOrder ? { levelOrder: multiclassDraft.levelOrder } : {}) }
		loadHitDiceClassData()
			.then((classData) => {
				const pool = computeHitDicePool(draft.classes, classData)
				const perLevel = hitDiePerLevel(draft, classData)
				if (!cancelled && pool.status === 'known') {
					setMulticlassHitDice({
						key: multiclassHitDiceKey,
						text: pool.value.map((entry) => `${entry.count}d${entry.faces}`).join(' + '),
						facesByLevel: perLevel.status === 'known' ? perLevel.value.map((entry) => entry.faces) : null,
					})
				}
			})
			.catch(() => {
				/* The Review shows "—" for the dice, as for a single class whose data failed. */
			})
		return () => {
			cancelled = true
		}
		// draftClasses and the history are read through multiclassHitDiceKey.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [multiclassHitDiceKey])

	const spellSlotsResult = computeSpellSlots(draftCharacterForSpells, spellSlotsClassData)
	const spellCountsResult = computeSpellCounts(draftCharacterForSpells, spellCountClassData)
	const spellSlotsEntry = spellSlotsResult.status === 'known' ? spellSlotsResult.value[0] : undefined
	const spellCountEntry = spellCountsResult.status === 'known' ? spellCountsResult.value[0] : undefined
	// D461: the class table may be unknown (no slots entry), which prunes nothing. Edit keeps what the player sees marked instead (D106).
	const maxOwnSpellLevel = character === undefined && spellSlotsEntry ? highestSlotLevel(spellSlotsEntry) : null
	useEffect(() => {
		if (maxOwnSpellLevel !== null) dispatch({ type: 'pruneSpellsAboveLevel', maxSpellLevel: maxOwnSpellLevel })
	}, [maxOwnSpellLevel])
	const spellRequirement: SpellRequirement | null = spellCountEntry
		? { cantripCount: spellCountEntry.cantripCount, leveledSpellCount: spellCountEntry.leveledSpellCount, label: spellCountEntry.label }
		: null
	/**
	 * D46 (the 12 marks): every feat taken so far (featInstances, D156) —
	 * ClassSpellsManager fetches each one's `expanded` pool-widening spells itself
	 * (classSpellListData.ts's loadFeatExpandedSpellList) and unions in
	 * whatever isn't empty. Reading current wizard state here (not a saved
	 * Character) means stepping back to 'spells' after picking a mark on the
	 * later 'featAsi' step shows the widened pool immediately — the wizard's
	 * steps are revisitable (the Back button), so step ORDER doesn't gate
	 * this the way it would a one-way form.
	 */
	const markFeatChoices = draftFeatInstances.map((choice) => ({ name: choice.name, source: choice.source }))

	/**
	 * The inputs the class-level optional-feature prerequisites read
	 * (optionalFeatureData.ts). All come from CURRENT wizard state, not from a
	 * saved character, so a later edit to the spell picks re-evaluates the
	 * invocations immediately. Since D64 the picker's own step runs AFTER
	 * 'spells', so these are already populated on a first forward pass — no
	 * back-navigation needed to unlock Agonizing Blast.
	 * `damagingCantripNames`/`damagingAttackCantripNames` stay null until
	 * spells.json is in, so a `choose` prerequisite reports unmet with its
	 * own text instead of a premature "none of your cantrips qualifies".
	 */
	const knownSpellNames = state.data.spellChoices.map((pick) => pick.name)

	/**
	 * D18/D44 for spells: every spell the character already has and where from,
	 * computed ONCE from current wizard state and handed to every spell picker
	 * in the wizard. Each picker excludes its own key so unselecting stays
	 * possible. Read from live state rather than step order, like the mark-feat
	 * pool widening above — every step is reachable again via Back, so no
	 * disabled option here names a pick the player cannot go and undo.
	 */
	const alreadyKnownSpells = collectKnownSpells({
		classSpellPicks: state.data.spellChoices,
		classAlwaysPrepared: state.data.classChoice ? { className: state.data.classChoice.className, spells: classAlwaysPrepared } : undefined,
		subclassName: state.data.subclass?.name ?? null,
		subclassAlwaysPrepared,
		subclassSpellChoicePicks: state.data.subclassSpellChoices,
		featGrantedSpells,
		optionalFeatureGrantedSpells,
		speciesCantrip: state.data.speciesCantrip,
		speciesGrantedSpells,
	})
	/** D43: if any of the grant loads failed, `alreadyKnownSpells` is missing entries — say so on every step whose picker consumes it, rather than letting an already-had option quietly look pickable. */
	const knownSpellsLoadFailed = subclassAlwaysPreparedError !== null || featGrantedSpellsError !== null || optionalFeatureGrantedSpellsError !== null || speciesGrantedSpellsError !== null
	const knownSpellsIncompleteNotice = knownSpellsLoadFailed ? (
		<p className="error">Couldn&rsquo;t load everything you already have from your other choices — a spell you already have may still look selectable here.</p>
	) : null
	const damagingCantripNames = spellDetails.length > 0 ? damagingCantripsAmong(spellDetails, state.data.spellChoices) : null
	const damagingAttackCantripNames = spellDetails.length > 0 ? damagingAttackCantripsAmong(spellDetails, state.data.spellChoices) : null

	/**
	 * An option that lets the player pick spells (step 6a — Pact of the Tome)
	 * must have those picks filled before the step completes, mirroring how
	 * `isCompleteFeatAsiChoice` gates a spell-granting feat. The required
	 * counts come from the data itself rather than a second hardcoded table:
	 * `loadOptionalFeatureSpellChoiceShape` goes through the shared cache, so
	 * re-running this as the player toggles options costs nothing.
	 */
	const classOptionalFeatureSpellsComplete = optionalFeatureSpellRequirements.every((requirement) => {
		const pick = state.data.classOptionalFeatureChoices
			.find((entry) => entry.featureType === requirement.featureType)
			?.spellChoices?.find((candidate) => candidate.optionName === requirement.optionName)
		return (pick?.cantrips.length ?? 0) === requirement.cantrips && (pick?.spells.length ?? 0) === requirement.spells
	})

	/** D19 + the removal case: every granted count filled and no chosen option left unqualified. Evaluated with the same pure function the picker renders from, so the gate and the UI can never disagree. */
	const classOptionalFeaturesComplete =
		classOptionalFeatureSpellsComplete &&
		(state.data.classChoice === null ||
			areClassOptionalFeaturesComplete(
				evaluateClassOptionalFeatureGroups(classOptionalFeatureGroups, state.data.classOptionalFeatureChoices, {
					classLevels: [
						{
							className: state.data.classChoice.className,
							level: state.data.classChoice.level,
							subclassName: state.data.subclass?.name ?? null,
						},
					],
					knownSpellNames,
					hasFightingStyleFeature: state.data.fightingStyle !== null,
					...(damagingCantripNames === null ? {} : { damagingCantripsByClass: { [state.data.classChoice.className]: damagingCantripNames } }),
					...(damagingAttackCantripNames === null
						? {}
						: { damagingAttackCantripsByClass: { [state.data.classChoice.className]: damagingAttackCantripNames } }),
				}),
			))

	/** Evaluated with the same pure function the picker renders from, so the gate and the UI can never disagree. */
	const classFeatureChoicesComplete = areClassFeatureChoicesComplete(classFeatureChoices, state.data.classFeatureChoices)

	/**
	 * D81/D82: a species that heads a family of variants is not a finished
	 * choice — "Elf" still owes an Elven Lineage. Read from the same grouped
	 * list the picker renders, so the gate and the UI cannot disagree. A stored
	 * species that isn't in the list at all is not blocked on here: the picker
	 * says so itself, and there is no choice to enforce against data we don't have.
	 */
	const speciesSelection = findSpeciesSelection(speciesOptions, state.data.speciesChoice)
	const speciesVariantChoiceComplete =
		(state.data.speciesChoice === null || !speciesOptionsMissing) &&
		(speciesSelection === null || speciesSelection.option.variants.length === 0 || speciesSelection.variant !== null)

	/**
	 * The species' skill proficiencies, which the panel has always offered but
	 * nothing ever gated on. An exact-count check like the expertise step's: a
	 * fixed grant is reported upward by the picker itself, so both shapes come
	 * out as "this many skills". Until the load lands for the CURRENT species
	 * the step stays incomplete, rather than passing against a count of zero.
	 */
	const speciesSkillRequiredCount =
		speciesSkillShape?.shape == null ? 0 : speciesSkillShape.shape.kind === 'fixed' ? speciesSkillShape.shape.skills.length : speciesSkillShape.shape.count
	const speciesSkillsComplete =
		state.data.speciesChoice === null ||
		(speciesSkillShape?.key === `${state.data.speciesChoice.name}|${state.data.speciesChoice.source}` &&
			state.data.speciesSkills.length === speciesSkillRequiredCount)

	/** D175: until the sizes have loaded for the CURRENT species the step stays incomplete, like the skills above; a species with one size needs nothing. */
	const speciesSizeComplete =
		state.data.speciesChoice === null ||
		(speciesSizeShape?.key === speciesKey && (speciesSizes.length < 2 || (state.data.speciesSize !== null && speciesSizes.includes(state.data.speciesSize))))

	/**
	 * D89 follow-up: same shape as speciesSkillsComplete above. A species with
	 * no choice (`choices === null` once loaded) is complete with nothing
	 * picked; one that offers a choice needs `speciesSpellcastingAbility` set.
	 */
	const speciesSpellcastingAbilityComplete =
		state.data.speciesChoice === null ||
		(speciesSpellcastingAbilityChoices?.key === `${state.data.speciesChoice.name}|${state.data.speciesChoice.source}` &&
			(speciesSpellcastingAbilityChoices.choices === null || state.data.speciesSpellcastingAbility !== null))

	const speciesCantripComplete = isSpeciesCantripComplete(state.data.speciesChoice, speciesCantripChoice, state.data.speciesCantrip)

	/** Read from the same rules table the picker offers from, for the same reason. 0 for anyone without Wild Shape. */
	const wildShapeFormCount = state.data.classChoice
		? (wildShapeLimits(state.data.classChoice.className, state.data.classChoice.level, state.data.subclass?.name ?? null)
				?.knownForms ?? 0)
		: 0
	const [wildShapeBeasts, setWildShapeBeasts] = useState<Beast[] | 'error' | null>(null)
	const needsWildShapeBeasts = wildShapeFormCount > 0
	useEffect(() => {
		if (!needsWildShapeBeasts) return
		let cancelled = false
		loadBeasts()
			.then((beasts) => {
				if (!cancelled) setWildShapeBeasts(beasts)
			})
			.catch(() => {
				if (!cancelled) setWildShapeBeasts('error')
			})
		return () => {
			cancelled = true
		}
	}, [needsWildShapeBeasts])
	/** A failed load asks for nothing (F-1); the picker shows its own error. */
	const wildShapeFormsLegalFor = (cls: Pick<WizardData, 'classChoice' | 'subclass' | 'wildShapeForms'>): boolean => {
		const limits = cls.classChoice ? wildShapeLimits(cls.classChoice.className, cls.classChoice.level, cls.subclass?.name ?? null) : null
		if (!limits || cls.wildShapeForms.length === 0 || wildShapeBeasts === 'error') return true
		return wildShapeBeasts !== null && cls.wildShapeForms.every((form) => isLegalWildShapeForm(wildShapeBeasts, limits, form))
	}
	const wildShapeFormsLegal = wildShapeFormsLegalFor(state.data)

	/** Read from the loaded offers, the same ones the picker renders from, so the gate and the UI can never disagree. */
	const startingEquipmentCategoryPicksComplete =
		missingCategoryPicks(classEquipmentOffer, 'class', state.data.startingEquipment).length === 0 &&
		missingCategoryPicks(backgroundEquipmentOffer, 'background', state.data.startingEquipment).length === 0

	// null while loading for the CURRENT class/level/subclass, which keeps the step incomplete.
	const classPickRequirements: ClassPickRequirements | null | undefined =
		state.data.classChoice === null
			? undefined
			: classPickShape?.key === classPickKey && (!multiclassLevelUp || previousCounts !== null) && (!multiclassEdit || heldData !== null)
				? {
						...classPickShape.requirements,
						// D333 (D321): a multiclass Edit's class skills are the first class's.
						skillCount: multiclassEdit ? (heldData?.firstSkillCount ?? null) : !asksClassSkills ? null : classPickShape.requirements.skillCount,
						// D329: the other classes' masteries are held on top of the raised class's own count. D335: a multiclass Edit asks the active class's own count.
						...(multiclassLevelUp
							? { masteryCount: classPickShape.requirements.masteryCount === null || previousCounts?.mastery == null ? null : classPickShape.requirements.masteryCount + masteryOffset }
							: {}),
					}
				: null

	/** M9 place 28/D333: what the active class's own picks ask, kept per class and subclass once loaded, so a stashed class is judged by what it asked when it was last active. */
	const activeHeldConditions: HeldClassConditions = {
		classPickRequirements,
		classFeatureChoicesComplete,
		wildShapeFormCount,
		spellRequirement,
		subclassSpellChoiceSlotCount,
		classOptionalFeaturesComplete,
	}
	const [recordedHeldConditions, setRecordedHeldConditions] = useState<Readonly<Record<string, string>>>({})
	const activeHeldKey = state.data.classChoice ? heldConditionsKey(state.data.classChoice, state.data.subclass) : null
	const activeHeldJson = JSON.stringify(activeHeldConditions)
	useEffect(() => {
		if (!multiclassEdit || activeHeldKey === null || classPickRequirements === null) return
		setRecordedHeldConditions((recorded) => (recorded[activeHeldKey] === activeHeldJson ? recorded : { ...recorded, [activeHeldKey]: activeHeldJson }))
	}, [multiclassEdit, activeHeldKey, activeHeldJson, classPickRequirements])
	/** D335: a stashed class's own Expertise and mastery asks; a grant still loading or failed asks nothing here. */
	const heldPickConditions = (entry: { className: string; classSource: string }): HeldClassConditions => {
		const counts = heldData?.classes.find((cls) => isClass(cls.entry, entry))
		// D337: a class whose grant failed asks for nothing; the save is blocked instead.
		if (!counts || failedGrantClasses.some((cls) => isClass(cls, entry))) return {}
		const own = ownedPicks(state.data.expertiseSkills, state.data.pickOwners?.expertiseSkills.owners ?? {}, entry)
		const eligibility = counts.expertise
		const pool = eligibility ? classExpertisePool(eligibility.restrictedTo, own, state.data.expertiseSkills.filter((skill) => !own.includes(skill))) : null
		return {
			...(counts.mastery === undefined ? {} : { masteryCount: counts.mastery ?? 0 }),
			...(eligibility === undefined ? {} : { expertise: eligibility && pool ? { count: Math.min(eligibility.count, pool.pool.length), stale: pool.stale.length } : { count: 0, stale: 0 } }),
		}
	}
	const unfinishedClasses = multiclassEdit
		? unfinishedHeldClasses(state.data, (cls) => {
				if (isActiveClass(cls.classChoice)) return { ...activeHeldConditions, wildShapeFormsLegal }
				const recorded = recordedHeldConditions[heldConditionsKey(cls.classChoice, cls.subclass)]
				if (recorded !== undefined) return { ...(JSON.parse(recorded) as HeldClassConditions), ...heldPickConditions(cls.classChoice), wildShapeFormsLegal: wildShapeFormsLegalFor(cls) }
				// Never active in this run: its picks are as stored, unless its subclass was changed and not yet loaded.
				return {
					...(heldDraftClasses([{ ...cls.classChoice, subclass: null }], baseline)[0]?.subclass === (cls.subclass?.name ?? null)
						? { wildShapeFormCount: cls.wildShapeForms.length, subclassSpellChoiceSlotCount: cls.subclassSpellChoices.length }
						: { classPickRequirements: null }),
					...heldPickConditions(cls.classChoice),
				}
			}, kenseiRangedWeapons)
		: []

	/** D423: how this run treats the Wizard's book; null while the active class keeps none. */
	const spellbookMode: SpellbookRunMode | null =
		state.data.classChoice && hasSpellbook(state.data.classChoice.className, state.data.classChoice.classSource)
			? levelUp !== undefined
				? 'levelUp'
				: character !== undefined
					? 'edit'
					: 'create'
			: null
	const spellbookEntries = state.data.spellbook ?? []
	const spellbookStatus = spellbookMode && state.data.classChoice ? spellbookRunStatus(spellbookEntries, spellbookMode, state.data.classChoice.level) : null
	const writtenBookKeys = new Set(spellbookEntries.filter((entry) => entry.origin === null).map((entry) => spellIdentityKey(entry.name, entry.source)))
	const savantRun = spellbookMode !== null && state.data.subclass !== null && isSavantSubclass(state.data.subclass.name, state.data.subclass.source)
	const heldSavantPicks = (character?.subclassSpellChoices ?? []).filter((choice) => isSavantSubclass(choice.subclassName, choice.subclassSource)).flatMap((choice) => choice.picks)

	/** D461: which level each pick slot of a class or subclass new in this Edit came at. */
	const [newGrantSlots, setNewGrantSlots] = useState<{ key: string; slots: Record<string, ClassGrantSlots> } | null>(null)
	const newGrantClasses = character !== undefined && levelUp === undefined && seeded ? classesNeedingGrantSlots(character, state.data) : []
	const newGrantKey = newGrantClasses.length === 0 ? null : JSON.stringify(newGrantClasses.map(({ classChoice, subclass }) => [classChoice, subclass]))
	const grantSlotsPending = newGrantKey !== null && newGrantSlots?.key !== newGrantKey
	useEffect(() => {
		if (newGrantKey === null || !character) return
		let cancelled = false
		void Promise.allSettled(
			newGrantClasses.map(async ({ classChoice, subclass }) => {
				const order = character.classes.length > 1 ? (character.levelOrder ?? []) : Array.from({ length: classChoice.level }, () => classChoice)
				return [classKey(classChoice), await loadClassGrantSlots(classChoice, subclass, order)] as const
			}),
		).then((loaded) => {
			// A failed load leaves that class's picks without a level, as before D461, rather than blocking the save.
			if (!cancelled) setNewGrantSlots({ key: newGrantKey, slots: Object.fromEntries(loaded.flatMap((entry) => (entry.status === 'fulfilled' ? [entry.value] : []))) })
		})
		return () => {
			cancelled = true
		}
		// newGrantClasses is read through newGrantKey.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [newGrantKey, character])

	/** Assembled once so navigation, the Next gate and the save gate cannot drift apart. */
	const stepConditions: WizardStepConditions = {
		expertiseRequiredCount,
		expertiseSkillsAvailable,
		featAsiEligibleLevelCount,
		featsRequiringAbilityChoice: featsNeedingAbilityChoice,
		featAsiChoicesValid,
		lockedFeatAsiLevels: heldFeatAsiLevels,
		replaceableExpertise,
		spellRequirement,
		subclassSpellChoiceSlotCount,
		classOptionalFeaturesComplete,
		classOptionalFeatureGroupCount: classOptionalFeatureGroups.length,
		classFeatureChoicesComplete,
		speciesVariantChoiceComplete,
		speciesSkillsComplete,
		speciesSizeComplete,
		speciesSpellcastingAbilityComplete,
		speciesCantripComplete,
		wildShapeFormCount,
		wildShapeFormsLegal,
		// D411: the Class step waits until the level's gains with the chosen subclass are known.
		classPickRequirements: subclassGainsPending ? null : classPickRequirements,
		startingEquipmentCategoryPicksComplete,
		// Stays incomplete until backgrounds.json has loaded, like speciesSkillsComplete.
		backgroundOriginFeatComplete: state.data.backgroundChoice === null || (selectedBackground !== undefined && (selectedBackground.originFeat !== null || backgroundFeatOverride !== null)),
		speciesOriginFeatComplete: speciesOriginFeatComplete(speciesFeatLoad, speciesFeatEntry, speciesFeatTaken, originFeatLinks !== null),
		characterLevel: draftCharacterLevel,
		hitDieFaces: hitDie?.key === hitDieKey ? hitDie.faces : null,
		editingExistingCharacter: character !== undefined,
		multiclassPickCount,
		elegantCourtierComplete: !courtierOffered || wisdomSaveHeld === false || (wisdomSaveHeld === true && state.data.elegantCourtierSave !== null),
		genieKindComplete: !genieOffered || state.data.genieKind !== null,
		skillsHeldForSubclass,
		divineSoulAffinityComplete: !affinityOffered || state.data.divineSoulAffinity !== null,
		kenseiRangedWeapons,
		spellbookMode,
		...(multiclassEdit
			? {
					heldClasses: draftClasses,
					heldClassesComplete: unfinishedClasses.length === 0,
					hitDieFacesByLevel: multiclassHitDice?.key === multiclassHitDiceKey ? multiclassHitDice.facesByLevel : null,
					multiclassPicksComplete: editMulticlassPicksComplete,
				}
			: {}),
		...levelUpConditions,
	}

	/**
	 * D107: the default `currentHp` this save should write, already resolved
	 * from `maxHp` state so the save itself stays synchronous. Creation (no
	 * `character`) defaults to the fresh maximum; a level up raises whatever
	 * `currentHp` already holds by the increase, a plain edit by the change
	 * (D381); `maxHp` not resolved yet changes nothing, matching what leaving
	 * this `undefined` already does in saveCharacter.
	 */
	function computedCurrentHp(character: Character | undefined): number | undefined {
		if (!maxHp) return undefined
		if (character === undefined) {
			return maxHp.current.status === 'known' ? maxHp.current.value : undefined
		}
		if (levelUp !== undefined && maxHp.previous) {
			return currentHpAfterMaxHpChange(character.currentHp, maxHp.previous, maxHp.current)
		}
		// D381: a plain edit (species, class, scores) moves current by the maximum's change too.
		return maxHp.previous ? currentHpFollowingMaxHp(character.currentHp, maxHitPointsDelta(maxHp.previous, maxHp.current)) : undefined
	}

	/** D493: null = the build changed elsewhere since the wizard opened, and the user has not yet confirmed replacing it. */
	function characterToSave(): Character | undefined | null {
		if (character === undefined) return undefined
		const stored = store.list().find((entry) => entry.id === character.id)
		if (!stored) throw new Error('This character was deleted in another tab, so the changes have nowhere to go.')
		const build = buildText(stored)
		if (build !== buildText(character) && build !== replacedBuild) {
			setReplacedBuild(build)
			return null
		}
		return withCarriedFrom(character, stored)
	}

	function handleSave(): void {
		try {
			const existing = characterToSave()
			if (existing === null) {
				setSaveError('This character was changed in another tab while you were here. Save again to replace that change with yours, or cancel to keep it.')
				return
			}
			const saved = saveCharacter(
				store,
				state.data,
				selectedBackground?.skillProficiencies,
				stepConditions,
				buildStartingInventory(classEquipmentOffer, backgroundEquipmentOffer, state.data.startingEquipment),
				existing,
				levelUp?.level,
				computedCurrentHp(existing),
				pickSources,
				levelUp && existing ? resourceUsesAfterLevelUp(existing, draftClasses, proficiencyData.classes) : undefined,
				newGrantSlots?.slots,
			)
			setSaveError(null)
			onSaved(saved)
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : String(error))
		}
	}

	const canGoNext = isStepComplete(state.step, state.data, stepConditions)
	const readyToSave = state.step === 'review' && grantLoadError === null && !grantSlotsPending && isReadyToSave(state.data, stepConditions)
	const reachable = reachableSteps(state.step, state.data, stepConditions)

	function handleCancel(): void {
		if (sameWizardData(state.data, baseline)) onCancel()
		else setConfirmingCancel(true)
	}

	const cancelDialog = levelUp
		? { title: 'Cancel level up?', body: 'Choices for this level will be lost.' }
		: character
			? { title: 'Discard your changes?', body: 'Changes you made will be lost.' }
			: { title: 'Cancel character creation?', body: 'Your choices will be lost.' }

	const onReview = state.step === 'review'
	const openSteps = onReview ? unfinishedSteps(state.data, stepConditions).map((step) => stepLabel(step, classOptionalFeatureGroups)) : []
	const reviewNote = grantLoadError ?? (openSteps.length > 0 ? `Unfinished: ${openSteps.join(', ')}. Go back to finish it.` : null)
	const navButtons = (label: string): ReactNode => (
		<WizardNavButtons
			label={label}
			onCancel={handleCancel}
			onBack={() => dispatch({ type: 'back', conditions: stepConditions })}
			backDisabled={stepIndex(state.step, stepConditions) === 0}
			primaryLabel={onReview ? (levelUp ? `Save level ${levelUp.level}` : character ? 'Save changes' : 'Create character') : 'Next'}
			onPrimary={onReview ? handleSave : () => dispatch({ type: 'next', conditions: stepConditions })}
			primaryDisabled={onReview ? !readyToSave : !canGoNext}
			isSave={onReview}
			note={onReview ? reviewNote : null}
		/>
	)

	const mobile = useMobileLayout()
	const stepItems = visibleSteps(stepConditions).map((step) => ({
		key: step,
		label: stepLabel(step, classOptionalFeatureGroups),
		current: step === state.step,
		reachable: reachable.includes(step),
	}))
	const goToStep = (step: string): void => dispatch({ type: 'goTo', step: step as WizardStep, conditions: stepConditions })

	// F-21: focus follows a step change to the heading; the first shown step keeps today's behaviour.
	const titleRef = useRef<HTMLHeadingElement>(null)
	const shownStep = useRef<WizardStep | null>(null)
	useEffect(() => {
		if (!seeded || seedError !== null) return
		// F-22: the browser scrolls the focused heading into view, so Next from the bottom of a long step lands on the new one.
		if (shownStep.current !== null && shownStep.current !== state.step) titleRef.current?.focus()
		shownStep.current = state.step
	}, [state.step, seeded, seedError])

	if (seedError !== null) {
		return (
			<div className="wizard">
				<p className="error">Could not open this character for editing: {seedError}</p>
				<div className="wizard__nav">
					<button type="button" onClick={onCancel}>
						Cancel
					</button>
				</div>
			</div>
		)
	}
	if (!seeded) return <p>Loading this character…</p>

	/** W-9: the Review step's Proficiencies card, from the same draft the feat pickers' held lists use (D160); only built on that step. */
	function reviewProficiencies(): ReviewProficiencies {
		if (state.step !== 'review') return { skills: [], expertise: [], armor: [], weapons: [], tools: [], languages: [] }
		const held = computeProficiencies(draftCharacterForProficiencies, proficiencyData.classes, draftFeatInstances, proficiencyData.feats)
		const labels = (items: readonly { label: string }[]) => items.map((item) => item.label)
		return {
			skills: [
				...new Set([
					...expertiseSourceSkills.map((entry) => entry.skill),
					...draftFeatInstances.filter((instance) => instance.origin === 'item').flatMap((instance) => [...(proficiencyData.fixedSkills[`${instance.name}|${instance.source}`] ?? []), ...(instance.proficiencies?.skills ?? [])]),
				]),
			],
			expertise: [...new Set([...state.data.expertiseSkills, ...fixedExpertise, ...draftFeatInstances.flatMap((instance) => instance.proficiencies?.expertise ?? [])])],
			armor: labels(held.armor),
			weapons: labels(held.weapons),
			tools: labels(held.tools),
			languages: labels(held.languages),
		}
	}

	/** The spells of every class but the active one, for the Review's Spells card; null for a single-class character. */
	function reviewOtherSpellClasses(): ReviewSpellClass[] | null {
		if (state.data.otherClasses) return state.data.otherClasses.map((stash) => ({ ...stash, className: stash.classChoice.className }))
		if (!multiclassLevelUp) return null
		const levelOf = (pick: { name: string; source: string }): number | undefined => spellDetails.find((spell) => spell.name === pick.name && spell.source === pick.source)?.level
		return character.classes
			.filter((entry) => !isClass(entry, levelUp))
			.map((entry) => ({
				className: entry.className,
				spellChoices: (character.spellChoices ?? []).filter((record) => isClass(record, entry)).flatMap((record) => record.spells.flatMap((spell) => {
					const level = levelOf(spell)
					return level === undefined ? [] : [{ ...spell, level }]
				})),
				subclassSpellChoices: (character.subclassSpellChoices ?? []).filter((record) => isClass(record, entry)).flatMap((record) => record.picks),
				// Only Warlock invocations carry spell picks (Pact of the Tome).
				classOptionalFeatureChoices: entry.className === 'Warlock' ? (character.optionalFeatureChoices ?? []).filter((choice) => choice.featureType === 'EI') : [],
				fightingStyleSpells: (character.fightingStyles ?? []).find((style) => style.className === entry.className && style.classSource === entry.classSource)?.filterChoiceSpells ?? null,
			}))
	}

	return (
		<div className="wizard">
			<div className="wizard__bar">
				{mobile ? (
					<WizardMobileStepBar steps={stepItems} onGoTo={goToStep} onCancel={handleCancel} />
				) : (
					<>
						<WizardStepList steps={stepItems} onGoTo={goToStep} />
						{navButtons('Quick navigation')}
					</>
				)}
			</div>

			<div className="wizard__content">
			<h2 className="wizard__title" ref={titleRef} tabIndex={-1}>{stepLabel(state.step, classOptionalFeatureGroups)}</h2>

			{levelUp && unknownStepReasons[state.step] !== undefined && (
				<p className="wizard__level-up-unknown">
					This app cannot tell whether level {levelUp.level} adds anything to this step, so check it by hand:{' '}
					{unknownStepReasons[state.step]}
				</p>
			)}

			{state.step === 'class' && (
				<div className="wizard__panel">
					{/* A level up never asks for a name or a class: it raises the class the character has by exactly one level. */}
					{levelUp && state.data.classChoice ? (
						<p className="wizard__level-up-class">
							{enteringClass
								? `Level up: new class ${state.data.classChoice.className} 1`
								: `Level up: ${state.data.classChoice.className} ${levelUp.classLevel - 1} → ${levelUp.classLevel}`}
						</p>
					) : (
						<>
							<WizardPortrait portrait={state.data.portrait} onChange={(portrait) => dispatch({ type: 'setPortrait', portrait })}>
								<label className="wizard__field">
									Character name
									<input
										type="text"
										value={state.data.name}
										onChange={(event) => dispatch({ type: 'setName', name: event.target.value })}
									/>
								</label>
							</WizardPortrait>
							{/* D333: a multiclass Edit keeps its classes and levels; the switcher picks whose own choices are shown. */}
							{multiclassEdit && state.data.classChoice ? (
								<ClassSwitcher classes={draftClasses} active={state.data.classChoice} onSwitch={(to) => dispatch({ type: 'switchClass', to })} />
							) : (
								<ClassPicker
									value={state.data.classChoice}
									onChange={(choice) => dispatch({ type: 'setClassChoice', choice })}
									fixedLevel={
										character
											? totalCharacterLevel(character.classes)
											: undefined
									}
								/>
							)}
						</>
					)}
					{state.data.classChoice && (
						<>
							{/* D108: a level up never reopens a single-value pick the character already has — it is hidden, not shown editable. */}
							{asksClassSkills && multiclassEdit && classSkillsClass && classSkillsClass.className !== state.data.classChoice.className && (
								<h3>{classSkillsClass.className} skills (first class)</h3>
							)}
							{asksClassSkills && (
								<ClassSkillPicker
									className={multiclassEdit && classSkillsClass ? classSkillsClass.className : state.data.classChoice.className}
									classSource={multiclassEdit && classSkillsClass ? classSkillsClass.classSource : state.data.classChoice.classSource}
									value={state.data.classSkills}
									onChange={(skills) => dispatch({ type: 'setClassSkills', skills })}
									disabledSkills={[...backgroundSkillsAsDisabled, ...speciesSkillsAsDisabled, ...otherSkillsAsDisabled]}
								/>
							)}
							{multiclassEdit ? (
								<MasteryPicker
									className={state.data.classChoice.className}
									classSource={state.data.classChoice.classSource}
									level={state.data.classChoice.level}
									value={ownMasteries}
									onChange={(weapons) => dispatch({ type: 'setActiveClassPicks', field: 'masteries', picks: weapons })}
									feats={draftFeatInstances}
									multiclass={multiclassDraft!}
									excluded={otherMasteries}
								/>
							) : (
								<MasteryPicker
									className={state.data.classChoice.className}
									classSource={state.data.classChoice.classSource}
									level={state.data.classChoice.level}
									value={state.data.masteries}
									onChange={(weapons) => dispatch({ type: 'setMasteries', weapons })}
									feats={draftFeatInstances}
									lockedValues={held?.masteries}
									{...(multiclassDraft ? { multiclass: multiclassDraft, countOffset: masteryOffset } : {})}
								/>
							)}
							{(held === null || held.fightingStyle === null || held.swappableFightingStyle !== null) && (
								<FightingStylePicker
									className={state.data.classChoice.className}
									classSource={state.data.classChoice.classSource}
									level={state.data.classChoice.level}
									value={state.data.fightingStyle}
									onChange={(style) => dispatch({ type: 'setFightingStyle', style })}
									heldStyle={held?.swappableFightingStyle ?? null}
									takenStyles={[...takenFightingStyles, ...(isStyleOption(state.data.subclass) ? state.data.optionalFeatureChoices.map((name) => ({ name, from: state.data.subclass!.name })) : [])]}
									spells={state.data.fightingStyleSpells}
									onSpellsChange={(spells) => dispatch({ type: 'setFightingStyleSpells', spells })}
									alreadyKnown={alreadyKnownSpells}
								/>
							)}
							{/* D13 — a class feature's own "pick one version" choice belongs to the class step; none of the three depends on spells, so D64's exception does not apply. */}
							<ClassFeatureChoicePicker
								className={state.data.classChoice.className}
								classSource={state.data.classChoice.classSource}
								level={state.data.classChoice.level}
								value={state.data.classFeatureChoices}
								onChange={(choices) => dispatch({ type: 'setClassFeatureChoices', choices })}
								lockedFeatureNames={held?.classFeatureChoices}
							/>
							<MysticArcanumPicker
								className={state.data.classChoice.className}
								classSource={state.data.classChoice.classSource}
								level={state.data.classChoice.level}
								value={state.data.classFeatureChoices}
								onChange={(choices) => dispatch({ type: 'setClassFeatureChoices', choices })}
								heldChoices={heldClassFeatureChoices}
							/>
							{(held === null || held.subclass === null) && (
								<SubclassPicker
									className={state.data.classChoice.className}
									classSource={state.data.classChoice.classSource}
									level={state.data.classChoice.level}
									value={state.data.subclass}
									onChange={(found) => {
										const entry = spellSlotsClassData.find((candidate) => candidate.className === state.data.classChoice?.className && candidate.classSource === state.data.classChoice.classSource)
										dispatch({
											type: 'setSubclass',
											subclass: found ? { name: found.name, source: found.source, featureType: found.featureType } : null,
											...(entry && !hasOwnSpellcasting(entry)
												? { subclassOnlyCaster: true, withoutSpellcasting: found !== null && !(entry.subclasses ?? []).some((own) => own.subclassName === found.name) }
												: {}),
										})
									}}
								/>
							)}
							{state.data.subclass && (
								<OptionalFeaturePicker
									className={state.data.classChoice.className}
									classSource={state.data.classChoice.classSource}
									subclassName={state.data.subclass.name}
									subclassSource={state.data.subclass.source}
									level={state.data.classChoice.level}
									value={state.data.optionalFeatureChoices}
									onChange={(choices) => dispatch({ type: 'setOptionalFeatureChoices', choices })}
									lockedValues={held?.subclassOptionalFeatures}
									replaceable={SWAPPABLE_SUBCLASS_OPTION_TYPES.includes(state.data.subclass.featureType ?? '')}
									takenOptions={
										isStyleOption(state.data.subclass)
											? [...takenFightingStyles, ...(state.data.fightingStyle !== null ? [{ name: state.data.fightingStyle, from: state.data.classChoice.className }] : [])]
											: undefined
									}
								/>
							)}
							{/* After the subclass picker on purpose: Circle of the Moon raises the CR cap, so the legal pool is not known until the subclass is. */}
							<WildShapeFormPicker
								className={state.data.classChoice.className}
								classSource={state.data.classChoice.classSource}
								level={state.data.classChoice.level}
								subclassName={state.data.subclass?.name ?? null}
								value={state.data.wildShapeForms}
								onChange={(forms) => dispatch({ type: 'setWildShapeForms', forms })}
							/>
						</>
					)}
				</div>
			)}

			{state.step === 'species' && (
				<div className="wizard__panel">
					<section className="wizard__card">
					<SpeciesPicker
						value={state.data.speciesChoice}
						onChange={(choice) => dispatch({ type: 'setSpeciesChoice', choice })}
					/>
					{/* Held back until the species' own choice is made (D81): the variant carries its own skillProficiencies, and picking a lineage afterwards would clear a skill already chosen against the parent. */}
					{state.data.speciesChoice && speciesVariantChoiceComplete && (
						<SpeciesSkillPicker
							speciesName={state.data.speciesChoice.name}
							speciesSource={state.data.speciesChoice.source}
							value={state.data.speciesSkills}
							onChange={(skills) => dispatch({ type: 'setSpeciesSkills', skills })}
							disabledSkills={[...classSkillsAsDisabled, ...backgroundSkillsAsDisabled, ...otherSkillsAsDisabled]}
						/>
					)}
					{state.data.speciesChoice && speciesVariantChoiceComplete && (
						<SpeciesSizePicker options={speciesSizes} value={state.data.speciesSize} onChange={(size) => dispatch({ type: 'setSpeciesSize', size })} />
					)}
					{/* D89 follow-up: held back the same way as SpeciesSkillPicker above — the choice (and whether there is one at all) is keyed to the resolved variant. */}
					{state.data.speciesChoice && speciesVariantChoiceComplete && (
						<SpeciesSpellcastingAbilityPicker
							speciesName={state.data.speciesChoice.name}
							speciesSource={state.data.speciesChoice.source}
							value={state.data.speciesSpellcastingAbility}
							onChange={(ability) => dispatch({ type: 'setSpeciesSpellcastingAbility', ability })}
						/>
					)}
					{state.data.speciesChoice && speciesVariantChoiceComplete && speciesCantripChoice?.error && (
						<p className="error">Could not load the species cantrips: {speciesCantripChoice.error}</p>
					)}
					{state.data.speciesChoice && speciesVariantChoiceComplete && speciesCantripChoice?.key === speciesKey && speciesCantripChoice.options && !speciesCantripChoice.error && (
						<SpeciesCantripPicker
							options={speciesCantripChoice.options}
							value={state.data.speciesCantrip}
							onChange={(cantrip) => dispatch({ type: 'setSpeciesCantrip', cantrip })}
							alreadyKnown={alreadyKnownSpells}
						/>
					)}
					{state.data.speciesChoice && speciesVariantChoiceComplete && <SpeciesCard species={state.data.speciesChoice} chosenSize={state.data.speciesSize} />}
					</section>
				</div>
			)}

			{state.step === 'background' && (
				<div className="wizard__panel">
					<section className="wizard__card">
						<BackgroundPicker
							value={state.data.backgroundChoice}
							onChange={(choice) => dispatch({ type: 'setBackgroundChoice', choice })}
							disabledSkills={[...classSkillsAsDisabled, ...speciesSkillsAsDisabled, ...otherSkillsAsDisabled]}
						/>
						{selectedBackground && (
							<ToolProficiencyPicker
								toolProficiency={selectedBackground.toolProficiency}
								value={state.data.backgroundToolProficiency}
								onChange={(tool) => dispatch({ type: 'setBackgroundToolProficiency', tool })}
							/>
						)}
					</section>
					{selectedBackground && (
						<OriginFeatSwapPicker
							key={selectedBackground.source === CUSTOM_BACKGROUND_SOURCE ? CUSTOM_BACKGROUND_SOURCE : `${selectedBackground.name}|${selectedBackground.source}`}
							custom={selectedBackground.source === CUSTOM_BACKGROUND_SOURCE}
							namedFeat={selectedBackground.originFeat ? (derivedBackgroundFeat ?? selectedBackground.originFeat) : null}
							value={backgroundFeatOverride}
							onChange={(feat) => dispatch({ type: 'setBackgroundOriginFeatOverride', feat })}
						/>
					)}
					{backgroundOriginFeat && (
						<FeatSubChoicePicker
							key={`${backgroundOriginFeat.name}|${backgroundOriginFeat.source}`}
							feat={backgroundOriginFeat}
							value={state.data.grantedFeats.find((feat) => feat.origin === 'background' && feat.name === backgroundOriginFeat.name && feat.source === backgroundOriginFeat.source) ?? {}}
							onChange={(details) => dispatch({ type: 'setGrantedFeat', feat: { ...details, origin: 'background', name: backgroundOriginFeat.name, source: backgroundOriginFeat.source } })}
							held={heldForFeat('background')}
							alreadyKnown={alreadyKnownSpells}
							laterNote={laterNote}
							legend={`Origin feat: ${backgroundOriginFeat.name}`}
							idPrefix="background"
						/>
					)}
					{state.data.speciesChoice && (
						<SpeciesOriginFeatPicker
							load={speciesFeatLoad}
							speciesName={state.data.speciesChoice.name}
							value={speciesFeatEntry}
							takenFeats={speciesFeatTaken}
							backgroundFeatError={originFeatLinksError}
							onChange={(feat) => dispatch({ type: 'setGrantedFeat', feat: { ...feat, origin: 'species' } })}
							held={() => heldForFeat('species')}
							alreadyKnown={alreadyKnownSpells}
							laterNote={laterNote}
							resolverData={resolverData}
						/>
					)}
				</div>
			)}

			{state.step === 'expertise' && state.data.classChoice && (
				<div className="wizard__panel">
					<section className="wizard__card">
						<h3>Expertise skills{multiclassEdit && ` — ${state.data.classChoice.className}`}</h3>
						{/* D335: the active class's own picker; the other held classes' picks are not offered. */}
						{multiclassEdit ? (
							<ExpertisePicker
								className={state.data.classChoice.className}
								classSource={state.data.classChoice.classSource}
								level={state.data.classChoice.level}
								proficientSkills={expertiseSourceSkills.filter((entry) => !expertiseTaken.includes(entry.skill) && !otherExpertise.includes(entry.skill))}
								value={ownExpertise}
								onChange={(skills) => dispatch({ type: 'setActiveClassPicks', field: 'expertiseSkills', picks: skills })}
							/>
						) : (
							<ExpertisePicker
								className={state.data.classChoice.className}
								classSource={state.data.classChoice.classSource}
								level={state.data.classChoice.level}
								proficientSkills={expertiseSourceSkills.filter((entry) => !expertiseTaken.includes(entry.skill))}
								value={state.data.expertiseSkills}
								onChange={(skills) => dispatch({ type: 'setExpertiseSkills', skills })}
								lockedValues={held?.expertiseSkills}
								takenElsewhere={expertiseTaken}
								{...(multiclassLevelUp && held ? { countOffset: expertiseOffset, restrictionExempt: held.expertiseSkills } : {})}
							/>
						)}
					</section>
				</div>
			)}

			{state.step === 'languages' && (
				<div className="wizard__panel">
					{/* D172: a level-up walk only collects the new level's class-feature picks. */}
					{!levelUp && (
						<section className="wizard__card">
							<h3>Languages</h3>
							<LanguagePicker
								value={state.data.languageChoice}
								onChange={(choice) => dispatch({ type: 'setLanguageChoice', choice })}
								exclude={[
									...state.data.featureLanguages.map((language) => language.name),
									...draftFeatInstances.flatMap((instance) => (instance.proficiencies?.languages ?? []).map((language) => language.name)),
								]}
							/>
						</section>
					)}
					{/* The slot components render nothing when a character has no such grant; an empty card is hidden by CSS. */}
					<section className="wizard__card">
					<FeatureLanguageSlots
						grants={shownLanguageGrants}
						value={state.data.featureLanguages}
						known={[
							AUTOMATIC_LANGUAGE.name,
							...state.data.languageChoice.map((language) => language.name),
							...featureLanguageGrants.flatMap((grant) => (grant.fixed ? [grant.fixed] : [])),
						]}
						onChange={(languages) => dispatch({ type: 'setFeatureLanguages', languages })}
					/>
					{/* D174: class tool picks sit beside the language slots — a level-up walk already stops on this step. */}
					<ClassToolSlots
						grants={toolGrants}
						value={state.data.toolChoices}
						known={[
							...toolsHeldApartFromPicks(),
							...(state.data.backgroundToolProficiency ? [state.data.backgroundToolProficiency] : []),
							...(state.data.multiclassPicks ?? []).flatMap((pick) => (pick.kind === 'tool' ? [pick.name] : [])),
						]}
						onChange={(choices) => dispatch({ type: 'setToolChoices', choices })}
					/>
					{/* D177: subclass skill picks join this step, as the tool and language picks did. */}
					<SubclassSkillSlots
						grants={subclassSkillGrants}
						skills={state.data.subclassSkills}
						languages={state.data.featureLanguages}
						heldSkills={skillsHeldForSubclass}
						knownLanguages={[AUTOMATIC_LANGUAGE.name, ...state.data.languageChoice.map((language) => language.name), ...featureLanguageGrants.flatMap((grant) => (grant.fixed ? [grant.fixed] : []))]}
						onChange={(skills, languages) => dispatch({ type: 'setSubclassSkills', skills, languages })}
					/>
					{/* D344: Kensei weapons and the Elegant Courtier save sit with the other subclass picks. */}
					<KenseiWeaponSlots slots={kenseiSlots} value={state.data.kenseiWeapons} onChange={(picks) => dispatch({ type: 'setKenseiWeapons', picks })} />
					{courtierOffered && wisdomSaveHeld === true && (
						<ElegantCourtierChoice value={state.data.elegantCourtierSave} onChange={(save) => dispatch({ type: 'setElegantCourtierSave', save })} />
					)}
					{genieOffered && <GenieKindChoice value={state.data.genieKind} onChange={(kind) => dispatch({ type: 'setGenieKind', kind })} />}
					{affinityOffered && (
						<DivineSoulAffinityChoice value={state.data.divineSoulAffinity} onChange={(affinity) => dispatch({ type: 'setDivineSoulAffinity', affinity })} />
					)}
					{/* D330: the entered class's multiclass skill/tool pick sits with the other class picks. */}
					{levelUp && enteringClass && (
						<MulticlassPickSlots
							className={levelUp.className}
							classSource={levelUp.classSource}
							shape={enteredShape?.shape ?? null}
							error={enteredShape?.error ?? null}
							picks={state.data.multiclassPicks ?? []}
							heldSkills={[
								...state.data.classSkills,
								...backgroundSkillsAsDisabled.map((entry) => entry.skill),
								...state.data.speciesSkills,
								...(state.data.speciesExtraSkill ? [state.data.speciesExtraSkill] : []),
								...state.data.subclassSkills.map((pick) => pick.name),
								...heldSubclassGrants.flatMap((grant) => grant.fixed ?? []),
								...heldFeatSkills,
							]}
							heldTools={[
								...(state.data.backgroundToolProficiency ? [state.data.backgroundToolProficiency] : []),
								...state.data.toolChoices.map((choice) => choice.name),
								...toolsFromFeats(computeProficiencies(draftCharacterForProficiencies, proficiencyData.classes, draftFeatInstances, proficiencyData.feats).tools),
							]}
							onChange={(picks) => dispatch({ type: 'setMulticlassPicks', picks })}
						/>
					)}
					{/* D333: in a multiclass Edit every later class's multiclass picks can be changed. */}
					{multiclassEdit &&
						(heldData === null ? (
							<p>Loading the multiclass proficiencies…</p>
						) : (
							heldData.pickShapes.map(({ entry, shape, error }) => (
								<MulticlassPickSlots
									key={`${entry.className}|${entry.classSource}`}
									className={entry.className}
									classSource={entry.classSource}
									shape={shape}
									error={error}
									picks={state.data.multiclassPicks ?? []}
									heldSkills={[
										...state.data.classSkills,
										...backgroundSkillsAsDisabled.map((skill) => skill.skill),
										...state.data.speciesSkills,
										...(state.data.speciesExtraSkill ? [state.data.speciesExtraSkill] : []),
										...state.data.subclassSkills.map((pick) => pick.name),
										...heldSubclassGrants.flatMap((grant) => grant.fixed ?? []),
										...heldFeatSkills,
									]}
									heldTools={[
										...(state.data.backgroundToolProficiency ? [state.data.backgroundToolProficiency] : []),
										...state.data.toolChoices.map((choice) => choice.name),
										...toolsFromFeats(computeProficiencies(draftCharacterForProficiencies, proficiencyData.classes, draftFeatInstances, proficiencyData.feats).tools),
									]}
									onChange={(picks) => dispatch({ type: 'setMulticlassPicks', picks })}
								/>
							))
						))}
					{!levelUp && isKhoravar(state.data.speciesChoice) && (
						<SpeciesSkillOrToolSlot
							owner="Khoravar"
							skill={state.data.speciesExtraSkill}
							tool={state.data.toolChoices.find((choice) => choice.grantedBy === 'khoravar')?.name ?? null}
							heldSkills={[
								...state.data.classSkills,
								...backgroundSkillsAsDisabled.map((entry) => entry.skill),
								...state.data.subclassSkills.map((pick) => pick.name),
								...heldSubclassGrants.flatMap((grant) => grant.fixed ?? []),
								...heldFeatSkills,
								...multiclassSkillSources(state.data.multiclassPicks).map((entry) => entry.skill),
							]}
							heldTools={[
								...toolsHeldApartFromPicks(),
								...(state.data.backgroundToolProficiency ? [state.data.backgroundToolProficiency] : []),
								...state.data.toolChoices.filter((choice) => choice.grantedBy !== 'khoravar').map((choice) => choice.name),
							]}
							onChange={({ skill, tool }) => dispatch({ type: 'setSpeciesSkillOrTool', skill, tool })}
						/>
					)}
					</section>
				</div>
			)}

			{state.step === 'abilities' && (
				<div className="wizard__panel">
					<section className="wizard__card">
						<AbilityScorePicker
							value={state.data.abilityScores}
							draft={abilityDraft}
							onDraftChange={setAbilityDraft}
							onChange={(scores) => dispatch({ type: 'setAbilityScores', scores })}
							background={state.data.backgroundChoice?.abilityBonus}
						/>
						{multiclassEdit && <HeldClassPrerequisiteNotes draft={abilityTableDraft} />}
					</section>
				</div>
			)}

			{state.step === 'spells' && state.data.classChoice && spellRequirement && (
				<div className="wizard__panel">
					{knownSpellsIncompleteNotice}
					{/* D340: above the class list — below it the Savant picks sat out of sight while Next waited on them. */}
					{state.data.subclass && isSubclassSpellChoice(state.data.subclass) && (
						<SubclassSpellChoicePicker
							subclassName={state.data.subclass.name}
							subclassSource={state.data.subclass.source}
							className={state.data.classChoice.className}
							classSource={state.data.classChoice.classSource}
							classLevel={state.data.classChoice.level}
							value={state.data.subclassSpellChoices}
							onChange={(picks) => dispatch({ type: 'setSubclassSpellChoices', picks })}
							alreadyKnown={alreadyKnownSpells}
							inSpellbook={savantRun ? spellbookEntries : undefined}
							lockedPicks={levelUp && savantRun ? heldSavantPicks : undefined}
						/>
					)}
					{/* D210: the sheet's class section; Next still needs the exact counts (isCompleteSpellChoices). */}
					<section className="wizard__card">
					<DroppedAlwaysPreparedNote
						dropped={(state.droppedAlwaysPrepared ?? []).filter(
							(entry) =>
								entry.className === state.data.classChoice?.className &&
								entry.classSource === state.data.classChoice.classSource &&
								(entry.subclassName === null || entry.subclassName === state.data.subclass?.name),
						)}
					/>
					<ClassSpellsManager
						className={state.data.classChoice.className}
						classSource={state.data.classChoice.classSource}
						classLevel={state.data.classChoice.level}
						subclassName={state.data.subclass?.name ?? null}
						cantripCount={spellRequirement.cantripCount}
						leveledSpellCount={spellRequirement.leveledSpellCount}
						spellSlots={spellSlotsEntry}
						featChoices={markFeatChoices}
						holdings={{
							picks: state.data.spellChoices,
							subclassChoicePicks: savantRun ? [] : state.data.subclassSpellChoices,
							alwaysPrepared: [...classAlwaysPrepared, ...subclassAlwaysPrepared],
						}}
						alreadyKnown={savantRun ? alreadyKnownSpells.filter((spell) => spell.pickerKey !== SUBCLASS_SPELL_CHOICE_PICKER_KEY) : alreadyKnownSpells}
						preparedByOther={preparedByOtherClass(heldPrepared, state.data.classChoice.className)}
						details={spellDetails}
						resolverData={resolverData}
						onChange={(picks) =>
							dispatch({
								type: 'setSpellChoices',
								choices: picks.flatMap((pick) => (pick.level === undefined ? [] : [{ name: pick.name, source: pick.source, level: pick.level }])),
							})
						}
						affinitySwap={
							affinityClass && affinityClass.level >= AFFINITY_SWAP_LEVEL && state.data.divineSoulAffinity
								? {
										affinity: state.data.divineSoulAffinity,
										value: affinitySwapFor(affinityClass, state.data.divineSoulAffinity, state.data.divineSoulSpell),
										onChange: (spell) => {
											// Going back to the spell held before this run keeps the level it was swapped at.
											const before = character?.divineSoulSpell
											const same = spell && before && spellIdentityKey(before.name, before.source) === spellIdentityKey(spell.name, spell.source)
											dispatch({ type: 'setDivineSoulSpell', spell: same ? before : spell && { ...spell, grantedAtLevel: affinityClass.level } })
										},
									}
								: undefined
						}
						spellbook={
							spellbookMode && spellbookStatus
								? {
										// Written in this run shows as 'copied' so the panel offers its Remove; save assigns the real origin (D423).
										spells: spellbookEntries.map((entry) => ({ name: entry.name, source: entry.source, origin: entry.origin ?? { kind: 'copied' } })),
										onChange: (spells, picks, added) => {
											const before = new Map(spellbookEntries.map((entry) => [spellIdentityKey(entry.name, entry.source), entry]))
											const next: WizardSpellbookEntry[] = spells.map(
												(spell) =>
													before.get(spellIdentityKey(spell.name, spell.source)) ?? {
														name: spell.name,
														source: spell.source,
														level:
															added && spellIdentityKey(added.name, added.source) === spellIdentityKey(spell.name, spell.source)
																? added.level
																: (findSpellDetail(spellDetails, spell.name, spell.source)?.level ?? null),
														origin: null,
													},
											)
											const kept = picks && new Set(picks.map((pick) => spellIdentityKey(pick.name, pick.source)))
											dispatch({
												type: 'setSpellbook',
												spellbook: next,
												...(kept ? { choices: state.data.spellChoices.filter((pick) => kept.has(spellIdentityKey(pick.name, pick.source))) } : {}),
											})
										},
										// D423: a level up and a creation remove only what they wrote; Edit removes as the sheet does.
										removable: (spell) =>
											writtenBookKeys.has(spellIdentityKey(spell.name, spell.source)) ||
											(spellbookMode === 'edit' && spellbookEntries.some((entry) => spellIdentityKey(entry.name, entry.source) === spellIdentityKey(spell.name, spell.source) && entry.origin?.kind !== 'level')),
										...(spellbookStatus.required !== null ? { counter: { count: spellbookStatus.count, required: spellbookStatus.required } } : {}),
										...(spellbookStatus.maxSpellLevel !== null ? { maxSpellLevel: spellbookStatus.maxSpellLevel } : {}),
										...(savantRun ? { savant: state.data.subclassSpellChoices } : {}),
									}
								: undefined
						}
					/>
					{spellbookStatus?.reason && (
						<p className="manage-spells__empty" role="status">
							{spellbookStatus.reason}
						</p>
					)}
					</section>
				</div>
			)}

			{/* D64: the class's OWN optionalfeatureProgression, moved off the class step to run after 'spells' — several invocations require an already-known damaging cantrip. Subclass-level optional features stay on the class step. */}
			{state.step === 'classOptionalFeatures' && state.data.classChoice && (
				<div className="wizard__panel">
					{knownSpellsIncompleteNotice}
					<ClassOptionalFeaturePicker
						className={state.data.classChoice.className}
						classSource={state.data.classChoice.classSource}
						subclassName={state.data.subclass?.name ?? null}
						level={state.data.classChoice.level}
						knownSpellNames={knownSpellNames}
						damagingCantripNames={damagingCantripNames}
						damagingAttackCantripNames={damagingAttackCantripNames}
						hasFightingStyleFeature={state.data.fightingStyle !== null}
						alreadyKnown={alreadyKnownSpells}
						value={state.data.classOptionalFeatureChoices}
						onChange={(choices) => dispatch({ type: 'setClassOptionalFeatureChoices', choices })}
						lockedChoices={held?.classOptionalFeatureChoices}
					/>
				</div>
			)}

			{state.step === 'featAsi' && state.data.classChoice && (
				<div className="wizard__panel">
					{knownSpellsIncompleteNotice}
					<FeatAsiPicker
						load={featAsiLoad}
						level={draftCharacterLevel ?? state.data.classChoice.level}
						alreadyKnown={alreadyKnownSpells}
						value={state.data.featAsiChoices}
						onChange={(choices) => dispatch({ type: 'setFeatAsiChoices', choices })}
						lockedLevels={heldFeatAsiLevels}
						backgroundOriginFeat={backgroundOriginFeat}
						speciesFeat={speciesFeat}
						manualFeats={featAsiManualFeats}
						itemFeats={featAsiItemFeats}
						heldForFeat={heldForFeat}
						laterNote={laterNote}
						abilityDraft={abilityTableDraft}
						resolverData={resolverData}
					/>
				</div>
			)}

			{state.step === 'hitPoints' && state.data.classChoice && (
				<div className="wizard__panel">
					<HitPointsPicker
						character={draftCharacterForHitPoints}
						value={state.data.hitPointLevels}
						onChange={(levels) => dispatch({ type: 'setHitPointLevels', levels })}
						levelUpLevel={levelUp?.level}
						onRetry={() => setHitDieAttempt((attempt) => attempt + 1)}
					/>
				</div>
			)}

			{state.step === 'equipment' && (
				<div className="wizard__panel">
					<StartingEquipmentPicker
						className={state.data.classChoice?.className ?? null}
						backgroundName={state.data.backgroundChoice?.name ?? null}
						classOffer={classEquipmentOffer}
						backgroundOffer={backgroundEquipmentOffer}
						classOfferError={classEquipmentError}
						backgroundOfferError={backgroundEquipmentError}
						categoryItems={equipmentCategoryItems}
						categoryItemsFailed={equipmentCategoryItemsFailed}
						value={state.data.startingEquipment}
						onChange={(choice) => dispatch({ type: 'setStartingEquipment', choice })}
					/>
				</div>
			)}

			{state.step === 'review' && (
				<ReviewStep
					data={state.data}
					baseline={baseline}
					// Storage holds the variant's own name ("Air"), which alone doesn't say what species it is — so the review names the species and the choice separately.
					speciesLabel={
						speciesSelection
							? `${speciesSelection.option.displayName}${speciesSelection.variant ? ` — ${speciesSelection.variant.optionName}` : ''}`
							: formatSpeciesName(state.data.speciesChoice?.name ?? '', state.data.speciesChoice?.source)
					}
					levelUp={gains}
					{...(multiclassLevelUp || multiclassEdit ? { classLine: draftClasses.map((entry) => `${entry.className} ${entry.level}${entry.subclass ? ` (${entry.subclass})` : ''}`).join(' / ') } : {})}
					unfinishedClasses={unfinishedClasses}
					loadErrors={grantLoadMessages}
					classOptionLabels={Object.fromEntries(classOptionalFeatureGroups.map((group) => [group.featureType, group.name]))}
					draft={draftCharacterForSpells}
					abilityDraft={abilityTableDraft}
					resolverData={resolverData}
					proficiencies={reviewProficiencies()}
					feats={draftFeatInstances}
					maxHp={maxHp?.current.status === 'known' ? maxHp.current.value : null}
					hitDice={
						multiclassLevelUp || multiclassEdit
							? multiclassHitDice?.key === multiclassHitDiceKey
								? multiclassHitDice.text
								: null
							: hitDie?.key === hitDieKey && state.data.classChoice
								? `${state.data.classChoice.level}d${hitDie.faces}`
								: null
					}
					hpGain={levelUp && maxHp?.current.status === 'known' && maxHp.previous?.status === 'known' ? maxHp.current.value - maxHp.previous.value : null}
					// Not part of an edit: starting equipment is a one-time creation grant and the character's inventory is left as it is.
					startingInventory={character === undefined ? buildStartingInventory(classEquipmentOffer, backgroundEquipmentOffer, state.data.startingEquipment) : null}
					maxHpOverride={character?.maxHpOverride ?? null}
					staleExpertise={staleExpertise}
					otherSpellClasses={reviewOtherSpellClasses()}
					steps={visibleSteps(stepConditions)}
					onGoTo={(step) => dispatch({ type: 'goTo', step, conditions: stepConditions })}
					saveError={saveError}
				/>
			)}

			{navButtons('Step navigation')}
			</div>
			{confirmingCancel && (
				<ConfirmDialog
					title={cancelDialog.title}
					body={cancelDialog.body}
					safeLabel="Keep editing"
					destructiveLabel="Discard"
					onSafe={() => setConfirmingCancel(false)}
					onDestructive={onCancel}
				/>
			)}
		</div>
	)
}

/** D333: one held class of a multiclass Edit with its own grants; `undefined` = its load failed. */
interface HeldClassCounts {
	entry: CharacterClass
	mastery: number | null | undefined
	expertise: ExpertiseEligibility | null | undefined
}

interface HeldClassData {
	classes: HeldClassCounts[]
	firstSkillCount: number | null
	pickShapes: { entry: CharacterClass; shape: MulticlassPickShape | null; error: string | null }[]
}

function heldConditionsKey(classChoice: { className: string; classSource: string }, subclass: { name: string; source: string } | null): string {
	return JSON.stringify([classChoice.className, classChoice.classSource, subclass?.name ?? null, subclass?.source ?? null])
}

function settledValue<T>(result: PromiseSettledResult<T>): T | undefined {
	return result.status === 'fulfilled' ? result.value : undefined
}

/** D333: a multiclass Edit's stored classes, each with the subclass the active class or its stash holds now. */
function heldDraftClasses(classes: readonly CharacterClass[], data: WizardData): CharacterClass[] {
	return classes.map((entry) => {
		const fields = data.classChoice && isClass(entry, data.classChoice) ? data : data.otherClasses?.find((stash) => isClass(stash.classChoice, entry))
		return fields ? { ...entry, subclass: fields.subclass?.name ?? null } : entry
	})
}

export default CharacterWizard
