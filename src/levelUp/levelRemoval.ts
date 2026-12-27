import { skillLabel } from '../calculation/skills'
import { spentHitDiceWithinMaxima } from '../calculation/hitDice'
import { poolUsesAfterLevelChange, withLegacyPoolUses } from '../calculation/classPools'
import { computeCharacterResources, poolGrantingClassNames, resourceUsesWithinMaxima, type ResourceFeature } from '../calculation/resources'
import { characterSpellSlotMaxima, spentSpellSlotsWithinMaxima } from '../calculation/spellSlots'
import { extractSpellSlotsClassData } from '../spells/spellSlotsClassData'
import { loadDataFile } from '../dataLoader/dataLoader'
import { featInstances, loadBackgroundOriginFeat, type FeatRef } from '../featAsi/featInstances'
import { loadResolverData, type ResolverData } from '../featureResolver'
import { grantsFightingStyleAt } from '../fightingStyle/fightingStyleData'
import { chosenOptionalFeatureOptions, classOptionalFeatureGrantsFor, classOptionalFeatureGroupsFor, optionGroupName, type ClassOptionalFeatureContextBase } from '../optionalFeatures/optionalFeatureData'
import { cascadePrerequisiteLoss, familiarAfterOptionChange } from '../optionalFeatures/optionSwap'
import { grantedClassFeaturesFrom } from '../sheet/grantedClassFeatures'
import { extractFeatTextEntries } from '../sheet/sheetData'
import { hasSpellbook, savantLossUnprepares, savantSpellsOf, spellbookSpellsOf, withSpellbookSpells } from '../sheet/manageSpellsData'
import { prunedBookPicks } from '../spells/wizardBookPicks'
import { isSavantSubclass } from '../spells/subclassSpellChoiceData'
import { spellIdentityKey } from '../spells/subclassPreparedSpells'
import { CLASS_FEATURE_LANGUAGE_GRANTS } from '../languages/classFeatureLanguages'
import { CLASS_TOOL_CHOICE_GRANTS } from '../toolProficiencies/classToolChoices'
import { ELEGANT_COURTIER_LEVEL } from '../kensei/kensei'
import { isGenieClass } from '../genie/genie'
import { isDivineSoulClass, storedAffinitySwap } from '../divineSoul/divineSoul'
import { hasArmorModel } from '../armorer/armorModel'
import { isLandClass } from '../land/land'
import { damageTypeChoicesWithin } from '../damageResponses/damageTypeChoices'
import { portentDiceWithin } from '../portent/portent'
import { heldSoulTrinkets, soulTrinketsWithin } from '../soulTrinkets/soulTrinkets'
import { SUBCLASS_SKILL_GRANTS } from '../classSkills/subclassSkillGrants'
import { fightingStyleFor, isConsistentLevelOrder, type Character, type CharacterClass, type LeveledChoice } from '../storage/character'
import { matchesConcentration } from '../storage/choiceMatch'
import { itemSpellGrants } from '../inventory/customItemGrants'
import { loadCombinedSpells } from '../sheet/combinedSpells'
import { subclassFeatureTypesFor, subclassLevelFor } from '../subclass/subclassData'
import { firstClass, totalCharacterLevel } from '../calculation/characterLevel'
import { NO_LEVEL_HISTORY_REASON } from './editBlocked'

/**
 * The level a Remove level would take off, or why there is none. Only what can
 * be told without the data; a subclass whose grant level cannot be read is
 * levelRemovalPlan's reason.
 */
export function levelRemovalTarget(character: Character): { level: number } | { reason: string } {
	if (character.classes.length === 0) return { reason: 'This character has no class yet.' }
	if (character.classes.length > 1 && !(character.levelOrder && isConsistentLevelOrder(character.levelOrder, character.classes))) {
		return { reason: NO_LEVEL_HISTORY_REASON }
	}
	const level = totalCharacterLevel(character.classes)
	if (level <= 1) return { reason: 'Level 1 is the lowest character level.' }
	if (character.createdAtLevel === undefined) {
		return { reason: 'The level this character was created at is not known (it was saved before that was recorded), so its creation choices cannot be told apart from later ones.' }
	}
	if (level <= character.createdAtLevel) {
		return { reason: `This character was created at level ${character.createdAtLevel}; there is no level above that to remove.` }
	}
	return { level }
}

/**
 * The three feature sources a resource can come from (slice 9b1) — the same set
 * featureActionRowData.ts feeds the actions table, assembled from the files this
 * module already holds. A Battle Master's Superiority Die is named only by the
 * maneuvers they chose, so the optional-feature picks are not optional here.
 */
function resourceFeaturesFor(character: Character, parsedClasses: unknown, resolverData: ResolverData, backgroundOriginFeat: FeatRef | null): ResourceFeature[] {
	const featTexts = extractFeatTextEntries(resolverData.feats)
	const feats = featInstances(character, backgroundOriginFeat).flatMap((choice) => featTexts.filter((text) => text.name === choice.name && text.source === choice.source))
	return [
		...grantedClassFeaturesFrom(character, parsedClasses, resolverData),
		...feats,
		...chosenOptionalFeatureOptions(resolverData.optionalFeatures, resolverData.feats, character.optionalFeatureChoices ?? [], character.fightingStyles),
	]
}

export interface LevelRemovalPlan {
	level: number
	/** D332: the class this removal takes to level 0 and drops from the character, if any. */
	removedClass?: string
	/** One line per thing the removal deletes, for the confirmation to show. */
	dropped: string[]
	result: Character
}

function withoutLevel<T extends LeveledChoice>(choices: readonly T[] | undefined, level: number): { kept: T[]; dropped: T[] } {
	const all = choices ?? []
	return { kept: all.filter((choice) => choice.level !== level), dropped: all.filter((choice) => choice.level === level) }
}

/**
 * The character with its top level removed (slice 8e). Drops exactly what
 * carries that level; a choice with no level is a creation pick and is never
 * touched. Known and prepared spells stay: they carry no level by design.
 *
 * `parsedClasses` is classes.json; `resolverData` supplies class-features.json.
 * The background's origin feat is never removed, but its resources still count (D156).
 */
export function levelRemovalPlan(
	character: Character,
	parsedClasses: unknown,
	resolverData: ResolverData,
	backgroundOriginFeat: FeatRef | null,
): LevelRemovalPlan | { reason: string } {
	const target = levelRemovalTarget(character)
	if ('reason' in target) return target
	return levelRemovalCore(character, parsedClasses, resolverData, backgroundOriginFeat)
}

/**
 * D328: the top character level removed from the class that took it — levelOrder.at(-1), or the only class.
 * Character-axis choices go by character level, class-axis ones by that class's own level. D332: a class taken
 * to 0 leaves the character with every record it owns. Ungated: callers go through levelRemovalPlan.
 */
export function levelRemovalCore(
	character: Character,
	parsedClasses: unknown,
	resolverData: ResolverData,
	backgroundOriginFeat: FeatRef | null,
): LevelRemovalPlan | { reason: string } {
	const level = totalCharacterLevel(character.classes)
	const top = character.levelOrder?.at(-1)
	const characterClass = top
		? character.classes.find((entry) => entry.className === top.className && entry.classSource === top.classSource)
		: character.classes.length === 1
			? character.classes[0]
			: undefined
	if (!characterClass) return { reason: 'Cannot tell which class the last level belongs to (no level history).' }
	const { className, classSource } = characterClass
	const classLevel = characterClass.level
	const classRemoved = classLevel <= 1
	if (classRemoved && character.classes.length === 1) return { reason: 'Level 1 is the lowest character level.' }
	const dropped: string[] = []

	// Derived, not stored (D101): the subclass and the fighting style belong to the level the class grants them at.
	let subclass = characterClass.subclass
	if (subclass !== null && classRemoved) {
		dropped.push(`Subclass: ${subclass}`)
		subclass = null
	} else if (subclass !== null) {
		const subclassLevel = subclassLevelFor(parsedClasses, resolverData.classFeatures, className, classSource)
		if (subclassLevel === null) {
			return { reason: `Cannot tell at which level "${className}" (${classSource}) chooses a subclass, so whether "${subclass}" goes with level ${level} is unknown.` }
		}
		if (subclassLevel === classLevel) {
			dropped.push(`Subclass: ${subclass}`)
			subclass = null
		}
	}

	let fightingStyles = character.fightingStyles
	// F-HLSB: a Blessed or Druidic Warrior style takes its cantrips (D419) with it, and the dialog names them.
	const dropStyle = (style: NonNullable<Character['fightingStyles']>[number]) => {
		dropped.push(`Fighting style: ${style.name}`)
		dropped.push(...(style.filterChoiceSpells?.cantrips ?? []).map((cantrip) => `Fighting style cantrip: ${cantrip.name}`))
	}
	const fightingStyle = fightingStyleFor(fightingStyles, characterClass)
	if (fightingStyle && grantsFightingStyleAt(resolverData.classFeatures, className, classSource) === classLevel) {
		dropStyle(fightingStyle)
		fightingStyles = fightingStyles?.filter((style) => style !== fightingStyle)
	}
	const ofClass = (entry: { className?: string; classSource?: string }): boolean => entry.className === className && entry.classSource === classSource
	if (classRemoved) {
		fightingStyles = fightingStyles?.filter((style) => {
			if (!ofClass(style)) return true
			dropStyle(style)
			return false
		})
	}

	const masteries = withoutLevel(character.masteries, level)
	dropped.push(...masteries.dropped.map((choice) => `Weapon mastery: ${choice.name}`))

	const expertiseSkills = withoutLevel(character.expertiseSkills, level)
	dropped.push(...expertiseSkills.dropped.map((choice) => `Expertise: ${skillLabel(choice.name)}`))

	const droppedSpells: { name: string; source: string }[] = []
	// D461: with the whole class or the subclass gone, its options go whatever their stamp: none may outlive what granted them.
	const lostOptionTypes = new Set([
		...(classRemoved ? classOptionalFeatureGrantsFor(parsedClasses, className, classSource, 20).map((grant) => grant.featureType) : []),
		...(characterClass.subclass !== null && subclass === null ? subclassFeatureTypesFor(parsedClasses, className, classSource, characterClass.subclass) : []),
	])
	const optionalFeatureChoicesByStamp = (character.optionalFeatureChoices ?? []).flatMap((entry) => {
		const choices = lostOptionTypes.has(entry.featureType) ? { kept: [], dropped: entry.choices } : withoutLevel(entry.choices, level)
		dropped.push(...choices.dropped.map((choice) => `${optionGroupName(parsedClasses, className, entry.featureType)}: ${choice.name}`))
		// D351: an option removed by its stamp takes its nested spell picks with it, as the D347 cascade does.
		let spellChoices = entry.spellChoices
		if (spellChoices) {
			const lostOptions = new Set(choices.dropped.map((choice) => choice.name))
			spellChoices = spellChoices.filter((pick) => {
				if (!lostOptions.has(pick.optionName)) return true
				for (const spell of [...pick.cantrips, ...pick.spells]) dropped.push(`${pick.optionName} spell: ${spell.name}`)
				droppedSpells.push(...pick.cantrips, ...pick.spells)
				return false
			})
		}
		if (choices.kept.length === 0 && (spellChoices ?? []).length === 0) return []
		const { spellChoices: _spellChoices, ...rest } = entry
		return [{ ...rest, choices: choices.kept, ...(spellChoices && spellChoices.length > 0 ? { spellChoices } : {}) }]
	})

	// D347: the class's own options whose prerequisites the lower level or the removed picks no longer meet go too.
	const levelsOf = (classes: readonly CharacterClass[]): ClassOptionalFeatureContextBase => ({
		classLevels: classes.map((entry) => ({ className: entry.className, level: entry.level, subclassName: entry.subclass })),
		knownSpellNames: [],
		// Cantrips stay on a removal, so the "damaging Warlock cantrip" clause counts as met on both sides and only the level clause decides.
		damagingCantripsByClass: { [className]: ['any'] },
		damagingAttackCantripsByClass: { [className]: ['any'] },
		hasFightingStyleFeature: false,
	})
	const reducedClasses = classRemoved
		? character.classes.filter((entry) => entry !== characterClass)
		: character.classes.map((entry) => (entry === characterClass ? { ...characterClass, subclass, level: classLevel - 1 } : entry))
	const cascade = cascadePrerequisiteLoss(
		classOptionalFeatureGroupsFor(parsedClasses, resolverData.optionalFeatures, resolverData.feats, className, classSource, classLevel),
		{ selection: character.optionalFeatureChoices ?? [], base: levelsOf(character.classes) },
		{ selection: optionalFeatureChoicesByStamp, base: levelsOf(reducedClasses) },
	)
	const optionalFeatureChoices = cascade.selection
	for (const lost of cascade.removed) {
		dropped.push(`${optionGroupName(parsedClasses, className, lost.featureType)}: ${lost.name} (prerequisite no longer met)`)
		dropped.push(...lost.spells.map((spell) => `${lost.name} spell: ${spell}`))
	}
	// D348: the familiar goes with Pact of the Chain.
	const familiar = familiarAfterOptionChange(character.familiar, character.optionalFeatureChoices, optionalFeatureChoices, character)
	if (character.familiar && !familiar) dropped.push(`Familiar: ${character.familiar.name}`)

	const featAsiChoices = (character.featAsiChoices ?? []).filter((choice) => {
		if (choice.level !== level) return true
		dropped.push(choice.kind === 'feat' ? `Feat: ${choice.name}` : 'Ability Score Improvement')
		return false
	})

	const classFeatureChoices = (character.classFeatureChoices ?? []).filter((choice) => {
		if (!ofClass(choice) || (choice.grantedAtLevel !== classLevel && !classRemoved)) return true
		dropped.push(`${choice.featureName}: ${choice.optionName}`)
		return false
	})

	const lostSavant: { name: string; source: string }[] = []
	const subclassSpellChoices = (character.subclassSpellChoices ?? []).flatMap((entry) => {
		if (!ofClass(entry)) return [entry]
		const picks = entry.picks.filter((pick) => {
			if (pick.grantedAtLevel !== classLevel && !classRemoved) return true
			dropped.push(`${entry.subclassName} spell choice: ${pick.name}`)
			droppedSpells.push(pick)
			if (isSavantSubclass(entry.subclassName, entry.subclassSource)) lostSavant.push(pick)
			return false
		})
		return picks.length > 0 ? [{ ...entry, picks }] : []
	})

	// D423: a Wizard level takes the spells it wrote in the book, and they stop being prepared; copied and migrated ones stay.
	const book = hasSpellbook(className, classSource) ? spellbookSpellsOf(character.spellbooks, className, classSource) : []
	const lostBookKeys = new Set(
		book.filter((spell) => spell.origin.kind === 'level' && spell.origin.level === classLevel).map((spell) => spellIdentityKey(spell.name, spell.source)),
	)
	const bookAfterLevel =
		lostBookKeys.size > 0
			? withSpellbookSpells(
					character.spellbooks ?? [],
					className,
					classSource,
					book.filter((spell) => {
						if (!lostBookKeys.has(spellIdentityKey(spell.name, spell.source))) return true
						dropped.push(`Spellbook: ${spell.name}`)
						return false
					}),
				)
			: character.spellbooks
	const remainingSavant = savantSpellsOf(subclassSpellChoices, className, classSource, subclass)
	// D424: a lost Savant spell leaves the book, so its pick stops being prepared unless the stored book keeps it.
	const lostSavantKeys = savantLossUnprepares(lostSavant, spellbookSpellsOf(bookAfterLevel, className, classSource), remainingSavant)
	// F-HLSB: a lost book entry whose spell a remaining Savant pick keeps in the book stays prepared.
	const remainingSavantKeys = new Set(remainingSavant.map((spell) => spellIdentityKey(spell.name, spell.source)))
	// D425: Spell Mastery and Signature Spells go with Wizard 18 / 20, and with their spell when it leaves the book.
	const prunedPicks =
		bookAfterLevel && hasSpellbook(className, classSource)
			? prunedBookPicks(
					bookAfterLevel,
					className,
					classSource,
					[...spellbookSpellsOf(bookAfterLevel, className, classSource), ...remainingSavant],
					classLevel - 1,
				)
			: { spellbooks: bookAfterLevel, dropped: [] }
	dropped.push(...prunedPicks.dropped)
	const spellbooks = prunedPicks.spellbooks

	// D332: records that carry no level belong to the class as a whole, so they go only with its last level.
	const spellChoices = character.spellChoices?.flatMap((entry) => {
		if (!ofClass(entry)) return [entry]
		if (classRemoved) {
			dropped.push(...entry.spells.map((spell) => `${className} spell: ${spell.name}`))
			droppedSpells.push(...entry.spells)
			return []
		}
		const spells = entry.spells.filter((spell) => {
			const key = spellIdentityKey(spell.name, spell.source)
			if ((!lostBookKeys.has(key) || remainingSavantKeys.has(key)) && !lostSavantKeys.has(key)) return true
			dropped.push(`${className} spell: ${spell.name} (no longer prepared)`)
			droppedSpells.push(spell)
			return false
		})
		return spells.length > 0 ? [{ ...entry, spells }] : []
	})
	const wildShapeForms = character.wildShapeForms?.filter((entry) => {
		if (!classRemoved || !ofClass(entry)) return true
		dropped.push(...entry.forms.map((form) => `Wild Shape form: ${form.name}`))
		return false
	})
	const multiclassPicks = character.multiclassPicks?.filter((pick) => {
		if (!classRemoved || !ofClass(pick)) return true
		dropped.push(`${pick.kind === 'skill' ? 'Skill' : 'Tool'} proficiency: ${pick.kind === 'skill' ? skillLabel(pick.name) : pick.name} (${className} multiclass)`)
		return false
	})

	// D172: derived like the subclass — a feature's language picks belong to the level the feature arrives at.
	// D177: likewise a subclass's skill picks, and Cavalier's/Samurai's language taken instead of a skill.
	const lostSubclassSkillGrants = SUBCLASS_SKILL_GRANTS.filter((grant) => grant.choice && grant.className === className && classSource === 'XPHB' && grant.level === classLevel)
	const lostLanguageGrants = new Set<string>([
		...CLASS_FEATURE_LANGUAGE_GRANTS.flatMap((grant) =>
			grant.choice && grant.className === className && classSource === 'XPHB' && grant.level === classLevel ? [grant.choice.grantedBy] : [],
		),
		...lostSubclassSkillGrants.flatMap((grant) => (grant.choice?.orLanguage ? [grant.choice.orLanguage] : [])),
	])
	const lostSkillSources = new Set(lostSubclassSkillGrants.map((grant) => grant.choice?.grantedBy))
	const subclassSkills = character.subclassSkills?.filter((pick) => {
		if (!lostSkillSources.has(pick.grantedBy)) return true
		dropped.push(`Skill proficiency: ${skillLabel(pick.name)}`)
		return false
	})
	const languages = character.languages?.filter((language) => {
		if (!lostLanguageGrants.has(language.grantedBy)) return true
		dropped.push(`Language: ${language.name}`)
		return false
	})

	// D174: a tool pick belongs to the level its grant arrives at (Battle Master at 3); creation-level grants can never match a removed level.
	const lostToolGrants = new Set(
		CLASS_TOOL_CHOICE_GRANTS.flatMap((grant) => (grant.className === className && grant.classSource === classSource && grant.level === classLevel ? [grant.grantedBy] : [])),
	)
	const toolChoices = character.toolChoices?.filter((choice) => {
		if (!lostToolGrants.has(choice.grantedBy)) return true
		dropped.push(`Tool proficiency: ${choice.name}`)
		return false
	})

	// D344: Monk owns the Kensei picks by Monk level, Fighter 7 the Elegant Courtier save.
	const kenseiWeapons = character.kenseiWeapons?.filter((pick) => {
		if (className !== 'Monk' || classSource !== 'XPHB' || pick.level !== classLevel) return true
		dropped.push(`Kensei weapon: ${pick.name}`)
		return false
	})
	const losesCourtier = character.elegantCourtierSave !== undefined && className === 'Fighter' && classSource === 'XPHB' && classLevel === ELEGANT_COURTIER_LEVEL
	if (losesCourtier) dropped.push(`Elegant Courtier save: ${character.elegantCourtierSave}`)
	// D407: the Genie kind goes with The Genie subclass.
	const losesGenieKind = character.genieKind !== undefined && isGenieClass(characterClass) && subclass === null
	if (losesGenieKind) dropped.push(`Genie kind: ${character.genieKind}`)
	// D460: the affinity goes with Divine Soul.
	const losesAffinity = character.divineSoulAffinity !== undefined && isDivineSoulClass(characterClass) && subclass === null
	if (losesAffinity) dropped.push(`Divine Soul affinity: ${character.divineSoulAffinity}`)
	// D465: a swap goes with the level it was made at, and the affinity's own spell comes back.
	const keptSwap = storedAffinitySwap(reducedClasses, character.divineSoulAffinity, character.divineSoulSpell)
	if (character.divineSoulSpell && !keptSwap) dropped.push(`Divine Soul affinity spell: ${character.divineSoulSpell.name}`)
	// D455: the land goes with Circle of the Land.
	const losesLand = character.play?.circleLand !== undefined && isLandClass(characterClass) && subclass === null
	if (losesLand) dropped.push(`Land: ${character.play?.circleLand}`)
	// D486: the armor model goes with Armorer.
	const losesArmorModel = character.play?.armorModel !== undefined && !hasArmorModel(reducedClasses)
	if (losesArmorModel) dropped.push(`Armor model: ${character.play?.armorModel}`)
	// D473: a picked damage type goes with its feature.
	const damageTypeChoices = character.play?.damageTypeChoices
	const keptDamageTypeChoices = damageTypeChoicesWithin(damageTypeChoices, reducedClasses)
	for (const [feature, option] of Object.entries(damageTypeChoices ?? {})) if (keptDamageTypeChoices?.[feature] === undefined) dropped.push(`${feature}: ${option}`)
	// D459: the Portent rolls go with the Diviner, the third with Greater Portent.
	const portentDice = character.play?.portentDice
	const keptPortentDice = className === 'Wizard' ? portentDiceWithin(portentDice, [{ ...characterClass, subclass, level: classLevel - 1 }]) : portentDice
	for (const die of (portentDice ?? []).slice(keptPortentDice?.length ?? 0)) if (die) dropped.push(`Portent roll: ${die.value}`)
	// D516: the soul trinkets go with Tokens of the Departed, or down to the lower maximum.
	const soulTrinkets = character.play?.soulTrinkets
	const keptSoulTrinkets = soulTrinketsWithin(soulTrinkets, reducedClasses)
	const lostSoulTrinkets = heldSoulTrinkets(soulTrinkets, character.classes) - heldSoulTrinkets(soulTrinkets, reducedClasses)
	if (lostSoulTrinkets > 0) dropped.push(`Soul trinkets: ${lostSoulTrinkets}`)

	const hitPointLevels = (character.hitPointLevels ?? []).filter((entry) => {
		if (entry.level !== level) return true
		dropped.push(`Hit points for level ${level}`)
		return false
	})

	// D332, D352: concentration on a spell removed by any path ends, unless another stored pick still holds that spell.
	// The D347 cascade reports spell names only, so every option spell held before counts as a candidate; the held check below filters out those that stay.
	let play = character.play
	if (losesLand) {
		const { circleLand: _land, ...restOfPlay } = play ?? {}
		play = Object.keys(restOfPlay).length > 0 ? restOfPlay : undefined
	}
	if (losesArmorModel) {
		const { armorModel: _model, ...restOfPlay } = play ?? {}
		play = Object.keys(restOfPlay).length > 0 ? restOfPlay : undefined
	}
	if (damageTypeChoices !== undefined) {
		const { damageTypeChoices: _choices, ...restOfPlay } = play ?? {}
		play = keptDamageTypeChoices ? { ...restOfPlay, damageTypeChoices: keptDamageTypeChoices } : Object.keys(restOfPlay).length > 0 ? restOfPlay : undefined
	}
	if (portentDice !== undefined && keptPortentDice !== portentDice) {
		const { portentDice: _dice, ...restOfPlay } = play ?? {}
		play = keptPortentDice ? { ...restOfPlay, portentDice: keptPortentDice } : Object.keys(restOfPlay).length > 0 ? restOfPlay : undefined
	}
	if (soulTrinkets !== undefined && keptSoulTrinkets !== soulTrinkets) {
		const { soulTrinkets: _trinkets, ...restOfPlay } = play ?? {}
		play = keptSoulTrinkets !== undefined ? { ...restOfPlay, soulTrinkets: keptSoulTrinkets } : Object.keys(restOfPlay).length > 0 ? restOfPlay : undefined
	}
	const concentratingOn = play?.concentratingOn
	const candidateSpells = [
		...droppedSpells,
		...(character.optionalFeatureChoices ?? []).flatMap((entry) => (entry.spellChoices ?? []).flatMap((pick) => [...pick.cantrips, ...pick.spells])),
	]
	if (concentratingOn && candidateSpells.some((spell) => matchesConcentration(concentratingOn, spell))) {
		const stillHeld = [
			...(spellChoices ?? []).flatMap((entry) => entry.spells),
			...subclassSpellChoices.flatMap((entry) => entry.picks),
			...optionalFeatureChoices.flatMap((entry) => (entry.spellChoices ?? []).flatMap((pick) => [...pick.cantrips, ...pick.spells])),
		].some((spell) => matchesConcentration(concentratingOn, spell))
		if (!stillHeld) {
			dropped.push(`Concentration: ${concentratingOn.name}`)
			const { concentratingOn: _concentration, ...restOfPlay } = play ?? {}
			play = Object.keys(restOfPlay).length > 0 ? restOfPlay : undefined
		}
	}

	const { play: _play, kenseiWeapons: _kensei, elegantCourtierSave, genieKind, divineSoulAffinity, divineSoulSpell: _swap, familiar: _familiar, spellbooks: _spellbooks, ...withoutPlay } = character
	const result: Character = {
		...withoutPlay,
		...(spellbooks && spellbooks.length > 0 ? { spellbooks } : {}),
		...(kenseiWeapons && kenseiWeapons.length > 0 ? { kenseiWeapons } : {}),
		...(elegantCourtierSave && !losesCourtier ? { elegantCourtierSave } : {}),
		...(genieKind && !losesGenieKind ? { genieKind } : {}),
		...(divineSoulAffinity && !losesAffinity ? { divineSoulAffinity } : {}),
		...(keptSwap ? { divineSoulSpell: keptSwap } : {}),
		...(familiar ? { familiar } : {}),
		...(play ? { play } : {}),
		classes: reducedClasses,
		...(spellChoices ? { spellChoices } : {}),
		...(wildShapeForms ? { wildShapeForms } : {}),
		...(multiclassPicks ? { multiclassPicks } : {}),
		fightingStyles,
		masteries: masteries.kept,
		expertiseSkills: expertiseSkills.kept,
		optionalFeatureChoices,
		featAsiChoices,
		classFeatureChoices,
		subclassSpellChoices,
		hitPointLevels,
		...(character.levelOrder ? { levelOrder: character.levelOrder.slice(0, -1) } : {}),
		...(languages ? { languages } : {}),
		...(toolChoices ? { toolChoices } : {}),
		...(subclassSkills ? { subclassSkills } : {}),
	}

	/*
	 * Slice 9b1: a lower level means smaller pools, so a spent count recorded
	 * against the old maximum can now exceed the new one. Computed against the
	 * REDUCED character — the point is the maximum it has after this removal.
	 */
	if (character.play?.resourceUses !== undefined) {
		const resources = computeCharacterResources(result, parsedClasses, resourceFeaturesFor(result, parsedClasses, resolverData, backgroundOriginFeat))
		const before = computeCharacterResources(character, parsedClasses, resourceFeaturesFor(character, parsedClasses, resolverData, backgroundOriginFeat))
		const classOrder = [firstClass(character)?.className, ...character.classes.map((entry) => entry.className)].filter((name) => name !== undefined)
		const storedUses = poolUsesAfterLevelChange(withLegacyPoolUses(character.play.resourceUses, before, classOrder, false), before, resources, (pool) =>
			poolGrantingClassNames(pool, result, parsedClasses),
		)
		let clamped = resourceUsesWithinMaxima(storedUses, resources)
		const after = new Set(resources.map((resource) => resource.name))
		// D332: a pool the removed class gave has no maximum left to clamp against, so its count goes with the class.
		// D336: so does a class's own share of a split pool once that class drops below the pool's level; regaining it starts full.
		const gone = new Set(before.filter((resource) => !after.has(resource.name) && (classRemoved || resource.className !== undefined)).map((resource) => resource.name))
		if (gone.size > 0 && clamped) {
			const kept = Object.fromEntries(Object.entries(clamped).filter(([name]) => !gone.has(name)))
			clamped = Object.keys(kept).length > 0 ? kept : undefined
		}
		for (const [name, spent] of Object.entries(storedUses)) {
			const now = clamped?.[name] ?? 0
			if (now < spent) dropped.push(`${name}: ${spent} spent, now ${now}`)
		}
		const { resourceUses: _uses, ...restOfPlay } = result.play ?? {}
		const play = { ...restOfPlay, ...(clamped ? { resourceUses: clamped } : {}) }
		delete result.play
		if (Object.keys(play).length > 0) result.play = play
	}

	/*
	 * Slice 9b3: the same invariant one pool over — a level's worth of spell slots
	 * can disappear, and a spent count recorded against the old table would outlive
	 * it. Computed against the REDUCED character, like the resource maxima above.
	 * characterSpellSlotMaxima returning `unknown` is not "no slots", so nothing is
	 * clamped then and the stored counts stand.
	 */
	const storedSlots = result.play?.spentSpellSlots
	if (storedSlots !== undefined) {
		const slots = characterSpellSlotMaxima(result, extractSpellSlotsClassData(parsedClasses))
		if (slots.status === 'known') {
			const clamped = spentSpellSlotsWithinMaxima(storedSlots, slots.value)
			for (const [slotLevel, spent] of Object.entries(storedSlots.ordinary ?? {})) {
				const now = clamped?.ordinary?.[Number(slotLevel)] ?? 0
				if (now < spent) dropped.push(`Level ${slotLevel} spell slots: ${spent} spent, now ${now}`)
			}
			const pactNow = clamped?.pact ?? 0
			if (storedSlots.pact !== undefined && pactNow < storedSlots.pact) {
				dropped.push(`Pact Magic slots: ${storedSlots.pact} spent, now ${pactNow}`)
			}
			const { spentSpellSlots: _slots, ...restOfPlay } = result.play ?? {}
			const play = { ...restOfPlay, ...(clamped ? { spentSpellSlots: clamped } : {}) }
			delete result.play
			if (Object.keys(play).length > 0) result.play = play
		}
	}

	/*
	 * Slice 9b4: one hit die per class level, so a removed level takes a die with
	 * it and a spent count recorded against the old pool can exceed the new one.
	 * Clamped against the REDUCED character's own classes — unlike the two blocks
	 * above this needs no data file, since the maximum is the level itself.
	 */
	const storedHitDice = result.play?.spentHitDice
	if (storedHitDice !== undefined) {
		const clamped = spentHitDiceWithinMaxima(storedHitDice, result.classes)
		for (const [key, spent] of Object.entries(storedHitDice)) {
			const now = clamped?.[key] ?? 0
			if (now < spent) dropped.push(`${key.split('|')[0]} hit dice: ${spent} spent, now ${now}`)
		}
		const { spentHitDice: _hitDice, ...restOfPlay } = result.play ?? {}
		const play = { ...restOfPlay, ...(clamped ? { spentHitDice: clamped } : {}) }
		delete result.play
		if (Object.keys(play).length > 0) result.play = play
	}

	return { level, ...(classRemoved ? { removedClass: className } : {}), dropped, result }
}

/** Fetches classes.json and the resolver files and returns levelRemovalPlan's result. */
export async function loadLevelRemovalPlan(character: Character): Promise<LevelRemovalPlan | { reason: string }> {
	const [classes, resolverData, backgroundOriginFeat] = await Promise.all([
		loadDataFile('data/classes.json'),
		loadResolverData(),
		loadBackgroundOriginFeat(character.background),
	])
	const plan = levelRemovalPlan(character, classes, resolverData, backgroundOriginFeat)
	return 'reason' in plan ? plan : endLostConcentration(character, plan)
}

/**
 * D352 for spells no stored pick names: a removed feat, fighting style or subclass takes its granted spells too, and only
 * the sheet's whole list knows them. A list that cannot be read ends nothing (D43); the sheet then decides on its own.
 */
export async function endLostConcentration(
	character: Character,
	plan: LevelRemovalPlan,
	loadSpells: (character: Character) => Promise<{ name: string; source: string }[]> = loadCombinedSpells,
): Promise<LevelRemovalPlan> {
	const concentratingOn = plan.result.play?.concentratingOn
	if (!concentratingOn) return plan
	const matches = (spell: { name: string; source: string }) => matchesConcentration(concentratingOn, spell)
	if (itemSpellGrants(plan.result.inventory).some((grant) => matches(grant.spell))) return plan
	try {
		const [before, after] = await Promise.all([loadSpells(character), loadSpells(plan.result)])
		if (!before.some(matches) || after.some(matches)) return plan
	} catch {
		return plan
	}
	const { concentratingOn: _concentration, ...restOfPlay } = plan.result.play ?? {}
	const { play: _play, ...withoutPlay } = plan.result
	return {
		...plan,
		dropped: [...plan.dropped, `Concentration: ${concentratingOn.name}`],
		result: Object.keys(restOfPlay).length > 0 ? { ...withoutPlay, play: restOfPlay } : withoutPlay,
	}
}
