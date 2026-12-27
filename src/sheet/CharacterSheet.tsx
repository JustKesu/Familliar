/*
 * Character sheet (build order step 5, complete). 5a (skeleton, header, top
 * value block) plus 5b: skills, passive values, speed/size/darkvision, hit
 * dice pool, and the feat list — see docs/STATUS.md.
 *
 * Read-only. Replaces CharacterInspector.tsx (D14) in function — the wiring
 * to it (import, "Inspect" button, inspectedId state) is removed from
 * CharacterManager.tsx in this task, but the file itself is still on disk:
 * a settings deny rule blocks deleting it here (see docs/REPORT.md).
 *
 * Every number comes from src/calculation/ (D38: pure functions, data
 * fetched here and passed in, never fetched by the calculation layer
 * itself). Data acquisition goes through the shared loader (D39).
 */

import { Fragment, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { LevelUpButton } from '../levelUp/LevelUpButton'
import { RemoveLevelButton } from '../levelUp/RemoveLevelButton'
import { editCharacterBlockedReason } from '../levelUp/editBlocked'
import { firstClass, isMulticlass, totalCharacterLevel } from '../calculation/characterLevel'
import type { LevelGains } from '../levelUp/levelGains'
import { ABILITIES, type Ability } from '../abilities/abilityScores'
import { familiarFormOptions, hasFindFamiliar, hasPactOfTheChain, loadBeasts, type Beast } from '../beasts/beastData'
import { computeAbilityScores, type AbilityScoreValue } from '../calculation/abilityScores'
import { armourSpeedPenalty, computeArmourClass, type AcFormulaKey } from '../calculation/armourClass'
import { computeAttunementLimit } from '../calculation/attunement'
import { characterFeats, type FeatEffectEntry } from '../calculation/featEffects'
import { featureSpeedAdjustments, featureSpeedModes } from '../calculation/featureSpeed'
import { missingFeatSubChoices } from './featSubChoices'
import { computeHitDicePool, hitDiceKey, type ClassHitDie, type HitDiceEntry } from '../calculation/hitDice'
import { survivalOptions, type SurvivalOption } from '../hitPoints/survivalTraits'
import { deathSavesAfterHitPointChange, describeDeathSaveRoll, type DeathSaveRollResult } from '../hitPoints/deathSaves'
import { applyHealing, grantTemporaryHitPoints } from '../hitPoints/damageHealing'
import { computeMaxHitPoints } from '../calculation/maxHitPoints'
import { computeInitiative } from '../calculation/initiative'
import { flatBonusesByTarget } from '../calculation/itemFlatBonuses'
import { computeProficiencyBonus } from '../calculation/proficiencyBonus'
import { resourceKeyFor, withLegacyPoolUses } from '../calculation/classPools'
import { canSpendResource, freeCastResources, remainingUses, withFreeCastResources, withLegacyFreeCastUses } from '../calculation/freeCastResources'
import { computeCharacterResources, shortRestLowersExhaustion, shortRestRecovery, subLimitKey, subLimitKeys, type ResourceFeature } from '../calculation/resources'
import { poolRefreshes, SOUL_TRINKET_POOL, type HeldPoolRefresh } from '../calculation/poolRefresh'
import { magicalCunningSlots, slotOffers, slotRefreshes, type SlotOffer } from '../calculation/slotRefresh'
import { loadDataFile } from '../dataLoader/dataLoader'
import { toolsHeldElsewhere, type ProficiencyCategory } from '../calculation/proficiencies'
import { computeSavingThrows, deathSaveMode, deathSaveProficiency, deathSaveRegainsFrom, type ClassSavingThrowProficiencies, type SavingThrowValue } from '../calculation/savingThrows'
import { computePassiveInsight, computePassiveInvestigation, computePassivePerception, computeSkills, SKILL_ABILITIES, SKILL_LABELS, SKILLS, withArmourStealthNote, type Skill, type SkillValue } from '../calculation/skills'
import { ABILITY_ABBREVIATIONS, type AbilityAbbreviation } from '../calculation/abilityAbbreviations'
import { computeAbilitySpellcasting, computeFeatSpellcasting, computeSpeciesSpellcasting, computeSpellcasting, type ClassSpellcastingAbility } from '../calculation/spellcasting'
import { itemSpellGrants, withItemSpellSpent } from '../inventory/customItemGrants'
import { itemSpellAbilityOf, itemSpellActionRows, itemSpells as buildItemSpells } from './itemSpellRows'
import { characterSpellSlotMaxima, computeSpellSlots, spellSlotMaxima, type ClassSpellSlotsData } from '../calculation/spellSlots'
import { computeSpellCounts, type ClassSpellCountData } from '../calculation/spellCounts'
import { preparedSubclassGrants } from '../spells/alsoCastableWithSlot'
import { loadSpellCountClassData } from '../spells/spellCountClassData'
import { WILD_SHAPE_CLASS_NAME, wildShapeLimitsFor } from '../beasts/wildShapeData'
import { wildShapeAttackNotes, wildShapeFormNotes, wildShapeItemNotes, wildShapeStats } from '../beasts/wildShapeStats'
import { circleFormsArmourClass, wildShapeTemporaryHitPoints } from '../beasts/wildShapeTransform'
import { computeDarkvision, computeSize, computeSpeed, type GrantedDarkvision, type SpeciesTraitsData } from '../calculation/speciesTraits'
import { type Calculated } from '../calculation/types'
import { attackRiders, featureValue, type FeatureValue, type FeatureValueInputs } from '../calculation/featureValues'
import { subclassSpellAttacks, subclassWeapons } from '../calculation/subclassWeapons'
import { computeAttacksPerAction, computeWeaponAttacks, damageText, type WeaponAttack, unarmedStrikeOptions } from '../calculation/weaponAttacks'
import {
	computeDamageResponses,
	damageResponseBreakdown,
	damageResponseKindLabel,
	damageTypeLabel,
	type DamageResponse,
	type DamageResponses,
} from '../calculation/damageResponses'
import { loadResolverData, ResolvedEntries, type ResolverData } from '../featureResolver'
import {
	loadChosenClassOptionalFeatures,
	loadChosenOptionalFeatureOptions,
	loadGrantedOptions,
	type ChosenClassOptionalFeatureGroup,
	type ItemInvocationOption,
	type OptionalFeatureOption,
} from '../optionalFeatures/optionalFeatureData'
import { loadChosenClassFeatureChoices, type ChosenClassFeatureChoice } from '../classFeatureChoices/classFeatureChoiceData'
import { loadFeatGrantedSpells, type FeatGrantedSpell } from '../spells/featSpells'
import { loadOptionalFeatureGrantedSpells, type OptionalFeatureGrantedSpell } from '../spells/optionalFeatureSpells'
import { loadRaceSpells, type RaceSpellGrants } from '../spells/raceSpells'
import { findSpellDetail, loadSpellDetails, type SpellDetail } from '../spells/spellDetailData'
import { beastInitiative, BeastStatBody, familiarKind } from './BeastStatBlock'
import {
	loadItemRefs,
	type ItemRef,
} from '../inventory/inventoryData'
import { ammoEntriesFor, autoSpendEntry, canSpendAmmo, spendAmmo, type AmmoEntry } from '../inventory/ammunition'
import { itemRefsFor } from '../inventory/nimbleLancer'
import { loadItemEntryTemplates, type ItemEntryTemplate } from '../inventory/itemEntryResolver'
import { buildEquippedGear, hasMageArmor, loadAcFormulaKeys } from './armourClassData'
import { buildBracersOfArcheryBonus, buildDeathSaveBonuses, buildItemFlatBonusGrants, buildUnarmedItemBonus } from './itemFlatBonusData'
import { buildItemAbilityGrants } from './itemAbilityScoreData'
import { armourPenaltyAfterItems, buildItemDarkvisionGrants, buildItemSenseGrants, buildItemSpeedAdjustments, buildItemSpeedMinimums, buildItemSpeedModeGrants } from './itemEffectData'
import { buildHeldWeapons, heldWeaponKey, loadWeaponAttackData, type WeaponAttackData } from './weaponAttackData'
import { loadGrantedClassFeatures, type GrantedFeature } from './grantedClassFeatures'
import { chosenDamageType, damageTypeChoicesFor, ENERGY_BOON, ENERGY_BOON_COUNT, isEnergyBoon } from '../damageResponses/damageTypeChoices'
import { DamageTypeChoiceSelects, EnergyBoonSelects } from '../damageResponses/DamageTypeChoiceSelects'
import { buildFeatureConditionGrants, buildItemGrants, loadDamageResponseData, type DamageResponseData } from './damageResponseData'
import { buildItemProficiencyGrants, itemAttackAdvantageNotes, itemAttackersDisadvantageLines, type ItemConditionGrant } from './itemProficiencyData'
import { formatSpeciesName } from '../species/speciesData'
import { characterConditionImmunities, concentrationReminderLines, saveAdvantages as saveAdvantagesOf } from './saveAdvantages'
import { GENIE_KIND_NOT_CHOSEN, hasGenie } from '../genie/genie'
import { activeArmorModel, ARMOR_MODEL_NOT_CHOSEN, ARMOR_NOT_WORN, armorModelSpeed, armorModelWeapon, gearInArmorModel, hasArmorModel } from '../armorer/armorModel'
import { hasLand, LAND_NOT_CHOSEN } from '../land/land'
import { AFFINITY_NOT_CHOSEN, AFFINITY_SWAP_LEVEL, affinitySwapFor, hasDivineSoul, isDivineSoulClass } from '../divineSoul/divineSoul'
import { ConcentrationReminder } from './ConcentrationReminder'
import { SurvivalReminder } from './SurvivalReminder'
import { loadGrantedSenses, type GrantedSense } from './grantedSenses'
import { combineSenseEntries, SensesList } from './SensesList'
import { loadSpellSlotsClassData } from '../spells/spellSlotsClassData'
import { type AlwaysPreparedSpell } from '../spells/subclassPreparedSpells'
import { isSavantSubclass } from '../spells/subclassSpellChoiceData'
import { loadClassAndSubclassSpellInfo, wizardBookGrants } from './combinedSpells'
import {
	loadFeatEffectEntries,
	loadFeatTextEntries,
	loadHitDiceClassData,
	loadSavingThrowClassData,
	loadSpeciesTraitsData,
	loadSpellcastingAbilityClassData,
	type FeatTextEntry,
} from './sheetData'
import { preparedByOtherClass } from '../spells/heldPreparedSpells'
import { loadOptionOwners, multiclassOptionOwner, type OptionOwner } from './optionOwners'
import { combineSpellEntries, provenanceLabel, SpellDetailBody, type SheetSpellEntry } from './SpellList'
import { chosenSpellCap, classSpellLimits } from './classSpellLimits'
import {
	CAST_POOL_EMPTY,
	CAST_POOL_NAME,
	filterSpellsTabSections,
	ordinalLevel,
	sectionLabel,
	rowHitDc,
	shortCastingTime,
	spellEffect,
	spellNotes,
	spellsTabActionSections,
	spellsTabRowCaster,
	spellSubtitle,
	type CastPool,
	type SpellsTabActionRow,
	type SpellsTabActionSection,
	type SpellsTabFilter,
} from './spellsTabData'
import { featureActionRows, poolKeyFromText, type FeatureActionData } from './featureActionRowData'
import { cantripAddsModifier, casterAbilityModifier, casterFor, hasAgonizingBlast, isScaledHealing, spellActionRows, spellGroupRows, toCaster, type SpellActionData, type SpellCaster, type SpellGroupData } from './spellActionRowData'
import type { ActionType } from '../actions/actionTableFeatureData'
import { holdsTwoLightWeapons, loadCombatActions, visibleCombatActions, type CombatAction } from '../actions/combatActions'
import { NO_SPELL_RIDERS, riderDice, riderNotes, riderRange, spellRiders, type SpellRiders } from './spellRiders'
import { formatRange, spellLevelLabel } from './spellFormatting'
import { BREATH_WEAPON, BREATH_WEAPON_AREAS, type BreathWeapon, computeBreathWeapon } from '../calculation/breathWeapon'
import { FeatureLanguageSlots } from '../languages/FeatureLanguageSlots'
import { classFeatureLanguageGrantsFor } from '../languages/classFeatureLanguages'
import { ClassToolSlots } from '../toolProficiencies/ClassToolSlots'
import { classToolGrantsFor, subclassToolGrantsForAll } from '../toolProficiencies/classToolChoices'
import {
	ARMOR_MODELS,
	CIRCLE_LANDS,
	type AbilityIncreaseMap,
	type Character,
	type CharacterPortentDie,
	type ArmorModel,
	type CircleLand,
	type CharacterFamiliar,
	type CharacterInventoryItem,
	type CharacterLanguage,
	type CharacterSpellChoice,
	type CharacterSpellbook,
	type CharacterToolChoice,
	type CharacterWildShapeForms,
	type ConcentrationRef,
	type FeatChoiceDetails,
	type SpentSpellSlots,
	type WeaponAttackAbility,
} from '../storage/character'
import { heldInvocations, pendingInvocationFeats, type FeatInstanceKey, type FeatRef } from '../featAsi/featInstances'
import { pactWeaponInvocations } from './pactWeapon'
import { PORTENT, portentDieCount } from '../portent/portent'
import { PortentRolls } from '../portent/PortentRolls'
import { SoulTrinketBoxes } from '../soulTrinkets/SoulTrinketBoxes'
import { heldSoulTrinkets, maxSoulTrinkets, TOKENS_OF_THE_DEPARTED } from '../soulTrinkets/soulTrinkets'
import { afterLongRest, afterShortRest } from '../rest/rest'
import { DamageRollButton, RollButton } from '../dice/RollButton'
import { addRollHistoryEntry, RollHistory, type RollHistoryEntry, type RollReport } from '../dice/RollHistory'
import { RollModeContext, RollsNavSlot, RollToast } from '../dice/RollUi'
import type { RollMode } from '../dice/roll'
import { parseDiceExpression, type DiceRoll } from '../dice/roll'
import type { CharacterTextField, HitPointFields, RestFields } from '../storage/characterStore'
import { matchesConcentration, matchesPick } from '../storage/choiceMatch'
import { UnresolvedValue, ValueBreakdown } from './ValueBreakdown'
import { CalculatedNumber, CalculatedValueOnly, formatModifier } from './calculatedValue'
import { ArmourClassNotes, FireIcon, formatSpeed, MobileSheetHeader, MobileStatsTop, SheetHeader, type SheetHeaderProps, type StatCard } from './SheetHeader'
import { useCharacterBuild, useSheetLoads } from './useSheetLoads'
import { useMobileLayout } from './useMobileLayout'
import { AbilityModifierCards } from './AbilityModifierCards'
import { Drawer, DrawerSection } from './Drawer'
import { ConditionRuleText, ConditionsCard, ConditionsPanel } from './Conditions'
import { loadConditionRules, type ConditionRule } from '../conditions/conditions'
import { loadRuleTexts, type RuleTexts } from '../rules/ruleTexts'
import { CustomItemHint, GrantedSenseSections, RuleTextRow } from './RuleText'
import { ClassSpellsManager } from './ManageSpellsPanel'
import { InventoryTab } from './InventoryTab'
import { chainMasterEffect, chainMasterSaveDc, holdsChainMaster } from './chainMaster'
import { ExtrasTab, type ChainMasterControls } from './ExtrasTab'
import { FamiliarHitPointsPanel, type FamiliarHitPointFields } from './FamiliarHitPointsPanel'
import { extraRows } from './extrasData'
import { familiarBonusLines, familiarItemBonuses } from './familiarItemBonuses'
import { ManageExtrasPanel } from './ManageExtrasPanel'
import { ManageFeatsPanel } from './ManageFeatsPanel'
import { ManageInventoryPanel } from './ManageInventoryPanel'
import { hasSpellbook, savantSpellsOf, spellbookFill, spellbookSpellsOf, unpreparedSavantSpells, withClassPicks, withSpellbookSpells } from './manageSpellsData'
import { dismissSavantNotice, loadSettings } from '../storage/settingsStore'
import { collectKnownSpells } from '../spells/knownSpells'
import { spellIdentityKey } from '../spells/subclassPreparedSpells'
import { prunedBookPicks, withClassBookPicks } from '../spells/wizardBookPicks'
import { SHILLELAGH, shillelaghWeapons } from './shillelagh'
import { DamageHealingColumn, HitPointsCard, HitPointsPanel, type HitPointProps } from './HitPoints'
import { loadSpeciesTraits, speciesTraitsAtLevel, type SpeciesTrait } from './speciesTraitNames'
import { weaponSpellRiders, withSpellRiders } from './weaponSpellRiders'
import { TRUE_STRIKE, trueStrikeWeapons, type WeaponSpellSource } from './trueStrike'
import { featuresTabGroups, type FeatureTabGroup, type FeatureTabGroupKind, type FeatureTabOption } from './featuresTabData'

/** D45 — a mark per proficiency status, never a number standing in for it. */
const SKILL_STATUS_MARKS: Record<SkillValue['status'], string> = {
	none: '○',
	half: '◐',
	proficient: '●',
	expertise: '★',
}

/** Same pattern as SKILL_STATUS_MARKS — a mark per status, not a breakdown-length check. */
const SAVE_STATUS_MARKS: Record<SavingThrowValue['status'], string> = {
	none: '○',
	proficient: '●',
}

const SIZE_LABELS: Record<string, string> = {
	T: 'Tiny',
	S: 'Small',
	M: 'Medium',
	L: 'Large',
	H: 'Huge',
	G: 'Gargantuan',
}

const ABILITY_LABELS: Record<Ability, string> = {
	strength: 'Strength',
	dexterity: 'Dexterity',
	constitution: 'Constitution',
	intelligence: 'Intelligence',
	wisdom: 'Wisdom',
	charisma: 'Charisma',
}

/*
 * Sheet rebuild slice 2: the flat section list is grouped into tabs. Rework
 * R3 (D123) dissolves the 'stats' tab into the left column, leaving five.
 * R3b applies D148 (English tab labels) and the planned order; ids stay as
 * they are since tests hook them.
 */
type SheetTabId = 'spells' | 'inventory' | 'features' | 'actions' | 'notes' | 'extras'

const SHEET_TABS: readonly { id: SheetTabId; label: string }[] = [
	{ id: 'actions', label: 'Actions' },
	{ id: 'spells', label: 'Spells' },
	{ id: 'inventory', label: 'Inventory' },
	{ id: 'features', label: 'Features & Traits' },
	{ id: 'notes', label: 'Notes' },
	{ id: 'extras', label: 'Extras' },
]

/** D428: the phone's More view gathers these three tabs behind pills. */
const MORE_TABS: readonly SheetTabId[] = ['features', 'notes', 'extras']

type MobileNavId = 'stats' | 'actions' | 'spells' | 'inventory' | 'more'

const MOBILE_NAV: readonly { id: MobileNavId; label: string }[] = [
	{ id: 'stats', label: 'Stats' },
	{ id: 'actions', label: 'Actions' },
	{ id: 'spells', label: 'Spells' },
	{ id: 'inventory', label: 'Inventory' },
	{ id: 'more', label: 'More' },
]

/** The Notes tab's sections (slice 9d2), in display order — each one Character field. */
const TEXT_SECTIONS: readonly { field: CharacterTextField; label: string }[] = [
	{ field: 'appearance', label: 'Appearance' },
	{ field: 'backstory', label: 'Backstory' },
	{ field: 'notes', label: 'Notes' },
]

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}

/** What the drawer is showing, if anything (D163). UI state only — never stored, never in the URL. */
type DrawerContent =
	| { kind: 'senses' }
	| { kind: 'ability'; ability: Ability }
	| { kind: 'rolls' }
	| { kind: 'save'; ability: Ability }
	| { kind: 'skill'; skill: Skill }
	| { kind: 'saves' }
	| { kind: 'skills' }
	| { kind: 'proficiencies' }
	| { kind: 'stat'; stat: StatCard }
	| { kind: 'hitPoints' }
	| { kind: 'shortRest' }
	| { kind: 'defenses' }
	| { kind: 'conditions' }
	| { kind: 'condition'; name: string }
	| { kind: 'action'; key: string }
	| { kind: 'attacksPerAction' }
	| { kind: 'spellcasting'; key: string; part: 'attack' | 'dc' }
	| { kind: 'spellSlots' }
	| { kind: 'manageSpells' }
	| { kind: 'manageInventory' }
	| { kind: 'manageExtras' }
	| { kind: 'manageFeats' }
	| { kind: 'familiarHitPoints' }
	| { kind: 'beast'; beast: Beast; familiar?: true; wildShape?: true }

const PROFICIENCY_ROWS: [ProficiencyCategory, string][] = [
	['armor', 'Armor'],
	['weapons', 'Weapons'],
	['tools', 'Tools'],
	['languages', 'Languages'],
]

/** D45: the dot per proficiency status; half and expertise keep their own symbols. */
function ProfMark({ mark, status }: { mark: string; status: string }): ReactNode {
	return (
		<span className="sheet__prof-mark" data-status={status}>
			{mark}
		</span>
	)
}

/** One row's value and its breakdown, open — the drawer's view of a save or skill (D166). */
function RowBreakdown({ result }: { result: Calculated<{ modifier: number }> }): ReactNode {
	if (result.status === 'unknown') return <UnresolvedValue reason={result.reason} />
	return (
		<>
			<p className="drawer__value">{formatModifier(result.value.modifier)}</p>
			<ValueBreakdown breakdown={result.breakdown} open />
		</>
	)
}

/** D133: details hide behind a gear, not behind new controls on the sheet. Stroke only, so it takes the button's own colour. */
function GearIcon(): ReactNode {
	return (
		<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
			<circle cx="8" cy="8" r="2.4" />
			<path d="M8 1.6v1.7M8 12.7v1.7M1.6 8h1.7M12.7 8h1.7M3.5 3.5l1.2 1.2M11.3 11.3l1.2 1.2M12.5 3.5l-1.2 1.2M4.7 11.3l-1.2 1.2" />
		</svg>
	)
}

/**
 * The ability SCORE breakdown the retired stats tab showed (D154), back in the
 * drawer (D146/D163). Same Calculated value, same Contribution list, same
 * renderer — only the place it is read in changed.
 */
function AbilityScorePanel({ result }: { result: Calculated<AbilityScoreValue> }): ReactNode {
	if (result.status === 'unknown') return <UnresolvedValue reason={result.reason} />
	return (
		<>
			<p className="drawer__value">
				{result.value.score} ({formatModifier(result.value.modifier)})
			</p>
			<ValueBreakdown breakdown={result.breakdown} open />
		</>
	)
}

/**
 * One row of the actions table (sheet rebuild slice 3). The five cells ARE the
 * columns — Name, Range, To Hit, Damage, Notes — each an arbitrary node so a
 * later row type fills only what it has: slice 4's save spell puts a DC where a
 * weapon shows a to-hit, slice 5's usable feature leaves Range and Damage null.
 * `null` renders an empty cell. Adding those row types is a new builder like
 * `weaponAttackRow` below plus more `.map`s in `ActionsSection` — never a change
 * to this shape or the table.
 */
interface ActionTableRow {
	key: string
	name: ReactNode
	range: ReactNode
	toHit: ReactNode
	damage: ReactNode
	notes: ReactNode
}

/**
 * A held weapon (or the Unarmed Strike) as an actions-table row. Presentation
 * only — every value comes straight from computeWeaponAttacks (build order step
 * 7 slice c), unchanged by this slice.
 */
const WEAPON_KIND_LABELS: Record<NonNullable<WeaponAttack['kind']>, string> = {
	melee: 'Melee Weapon',
	ranged: 'Ranged Weapon',
	unarmed: 'Unarmed',
	spell: 'Spell Attack',
}

/** R5a (D166's pattern): the row's name opens its breakdown in the drawer; the values beside it are roll buttons. */
function ActionNameButton({ name, onOpen }: { name: string; onOpen?: () => void }): ReactNode {
	return (
		<button type="button" className="sheet__action-name" aria-label={`${name} breakdown`} onClick={onOpen}>
			{name}
		</button>
	)
}

function weaponAttackRow(
	attack: WeaponAttack,
	onRoll: (report: RollReport) => void,
	onOpenBreakdown?: () => void,
	onChooseAttackAbility?: (key: string, ability: WeaponAttackAbility) => void,
	ammo?: { entries: AmmoEntry[]; onSpend?: (entry: AmmoEntry) => void },
): ActionTableRow {
	const damageDice = attack.damage.status === 'known' && attack.damage.value.dice ? parseDiceExpression(attack.damage.value.dice) : null
	const rollNote = attack.damage.status === 'known' ? attack.damage.value.rollNote : undefined
	const onDamageRoll = (report: RollReport): void => onRoll(rollNote ? { ...report, note: rollNote } : report)
	/* Slice 9d4: the to-hit roll (and only it) spends the weapon's one unambiguous ammunition, through the same onSpend as the manual −1. */
	const onSpend = ammo?.onSpend
	const autoSpend = ammo && onSpend ? autoSpendEntry(ammo.entries) : null
	const onToHitRoll = (report: RollReport): void => {
		onRoll(report)
		if (autoSpend && onSpend) onSpend(autoSpend)
	}
	return {
		key: attack.key,
		name: (
			<>
				<ActionNameButton name={attack.name} onOpen={onOpenBreakdown} />
				{attack.kind && <span className="sheet__action-subtitle">{WEAPON_KIND_LABELS[attack.kind]}</span>}
				{attack.abilityChoice && onChooseAttackAbility && (
					<label className="sheet__action-ability">
						Attack with{' '}
						<select
							aria-label={`Attack ability for ${attack.name}`}
							value={attack.abilityChoice.using}
							onChange={(event) => onChooseAttackAbility(attack.key, event.target.value as WeaponAttackAbility)}
						>
							{attack.abilityChoice.options.map((option) => (
								<option key={option} value={option}>
									{ABILITY_LABELS[option]}
								</option>
							))}
						</select>
					</label>
				)}
			</>
		),
		/* Range is printed as the data writes it ("30/120"); a plain melee weapon carries none. */
		range: attack.range ? `${attack.range} ft.` : null,
		toHit:
			attack.toHit.status === 'unknown' ? (
				<UnresolvedValue reason={attack.toHit.reason} />
			) : (
				<RollButton modifier={attack.toHit.value} label={`${attack.name} to hit`} onRoll={onToHitRoll}>
					{formatModifier(attack.toHit.value)}
				</RollButton>
			),
		damage:
			attack.damage.status === 'unknown' ? (
				<UnresolvedValue reason={attack.damage.reason} />
			) : (
				<>
					<span className="sheet__action-damage">
						{/* A null dice is a flat amount (Unarmed Strike without a Martial Arts die): nothing random to roll. */}
						{damageDice ? (
							<DamageRollButton
								count={damageDice.count}
								sides={damageDice.sides}
								modifier={attack.damage.value.modifier}
								label={`${attack.name} damage`}
								onRoll={onDamageRoll}
							>
								{damageText(attack.damage.value.dice, attack.damage.value.modifier, '')}
							</DamageRollButton>
						) : (
							<span className="sheet__action-flat">{damageText(attack.damage.value.dice, attack.damage.value.modifier, '')}</span>
						)}
						{attack.damage.value.damageType && (
							<>
								{' '}
								<span className="sheet__action-damage-type">{attack.damage.value.damageType}</span>
							</>
						)}
						{attack.damage.value.extraDamage && <span className="sheet__action-extra-damage"> + {attack.damage.value.extraDamage}</span>}
					</span>
					{/* The die above already follows the grip; this says which grip that was (slice b-fix). */}
					{attack.damage.value.grip && (
						<span className="sheet__action-versatile">Versatile — held in {attack.damage.value.grip === 'two-handed' ? 'two hands' : 'one hand'}</span>
					)}
				</>
			),
		notes: ammo ? (
			<>
				{attack.notes.length > 0 && <>{attack.notes.join(' · ')} </>}
				<AmmoTracker weapon={attack.name} entries={ammo.entries} onSpend={ammo.onSpend} />
			</>
		) : attack.notes.length > 0 ? (
			attack.notes.join(' · ')
		) : null,
	}
}

/**
 * The ammunition a held weapon fires (slice 9d3): one line per matching
 * inventory row, each with its own count and a quick "spend one". Nothing is
 * stored here — the count IS the inventory row's quantity, so the Inventář tab
 * reads the same number. Without an edit callback the counts still show.
 */
function AmmoTracker({ weapon, entries, onSpend }: { weapon: string; entries: AmmoEntry[]; onSpend?: (entry: AmmoEntry) => void }): ReactNode {
	return (
		<span className="sheet__action-ammo">
			{entries.map((entry) => (
				<span key={`${entry.kind}#${entry.index}`} className="sheet__action-ammo-item" role="group" aria-label={`${entry.name} ammunition for ${weapon}`}>
					{entry.name}: {entry.quantity}
					{/* A pack's number counts packs, not pieces — "1" beside "Arrows (20)" would otherwise read as one arrow. */}
					{entry.kind === 'pack' && (entry.quantity === 1 ? ' pack' : ' packs')}
					{onSpend && (
						<>
							{' '}
							<button
								type="button"
								disabled={!canSpendAmmo(entry)}
								onClick={() => onSpend(entry)}
								aria-label={entry.kind === 'pack' && entry.looseItem ? `Spend one ${entry.looseItem.name} from ${entry.name}` : `Spend one ${entry.name}`}
							>
								−1
							</button>
						</>
					)}{' '}
				</span>
			))}
		</span>
	)
}

/**
 * A spell with an attack roll or a saving throw as an actions-table row (sheet
 * rebuild slice 4). Presentation only: which spells qualify and what their
 * cells hold is spellActionRowData.ts, and the numbers are the same ones the
 * Kouzla tab's Spellcasting section prints.
 *
 * The Damage cell is empty for most spells on purpose — outside cantrip
 * `scalingLevelDice` the dice live only in prose, which D21 does not parse.
 * Notes is empty for every spell row for the same reason ("half on a save" is
 * prose, not a flag).
 */
/** "2d10 fire damage" / "1d4 + 1": the dice are the roll button, a trailing label stays text; anything else ("2d8 + 1d6") is only text (D206). D207: a scaled-healing spell's roll is labelled "healing", not "damage". D361: "1d8 + mod" rolls the dice alone. */
function SpellDamageLine({ line, spellName, healing, rollName = healing ? 'healing' : 'damage', onRoll }: { line: string; spellName: string; healing?: boolean; rollName?: string; onRoll: (report: RollReport) => void }): ReactNode {
	const match = /^(\d+)d(\d+)(?:\s*([+−])\s*(\d+|mod))?(?: ([A-Za-z].*))?$/.exec(line)
	if (!match || Number(match[1]) === 0) return <span>{line}</span>
	const label = match[5]
	const flat = match[4] === undefined || match[4] === 'mod' ? 0 : Number(match[4])
	return (
		<span>
			<DamageRollButton count={Number(match[1])} sides={Number(match[2])} modifier={match[3] === '−' ? -flat : flat} label={`${spellName} ${rollName}`} onRoll={onRoll}>
				{label === undefined ? line : line.slice(0, -label.length - 1)}
			</DamageRollButton>
			{label !== undefined && <span className="sheet__action-damage-type"> {label}</span>}
		</span>
	)
}

function spellActionRow(spell: SpellActionData, onRoll: (report: RollReport) => void, onOpenBreakdown?: () => void): ActionTableRow {
	return {
		key: `spell|${spell.key}`,
		name: (
			<>
				<ActionNameButton name={spell.name} onOpen={onOpenBreakdown} />
				{/* The same level wording the Spells tab uses (SpellList.tsx) — the table has no level grouping to carry it instead. */}
				<span className="sheet__action-subtitle">
					{spellLevelLabel(spell.level)}
					{spell.concentration && ' · Concentration'}
					{spell.ritual && ' · Ritual'}
					{spell.origin && ` · ${spell.origin}`}
				</span>
			</>
		),
		range: spell.range,
		toHit: spell.unresolved ? (
			<UnresolvedValue reason={spell.unresolved} />
		) : (
			<>
				{spell.attack && (
					<RollButton modifier={spell.attack.bonus} label={`${spell.name} spell attack`} onRoll={onRoll}>
						{formatModifier(spell.attack.bonus)}
					</RollButton>
				)}
				{/* 5 spells carry an attack roll AND a save (spellActionRowData.ts) — both are shown, stacked, neither replaces the other. */}
				{spell.save && (
					<span className="sheet__action-dc">
						DC {spell.save.dc} {spell.save.abilities.map((ability) => ability.slice(0, 3).toUpperCase()).join('/')}
					</span>
				)}
			</>
		),
		damage:
			spell.damage.length > 0 ? (
				<span className="sheet__action-damage sheet__action-damage--lines">
					{spell.damage.map((line, index) => (
						<SpellDamageLine key={index} line={line} spellName={spell.name} onRoll={onRoll} />
					))}
				</span>
			) : null,
		notes: spell.notes ?? null,
	}
}

/**
 * A feature resource's uses on its Actions row (D182): one box per use up to 10,
 * filled from the left by the spent count; a bigger pool (Lay on Hands, Sorcery
 * Points) is a spent / max counter. Same `play.resourceUses` record as ever.
 */
function UseBoxes({ name, spent, max, recharge, onChange }: { name: string; spent: number; max: number; recharge: string | undefined; onChange?: (delta: number) => void }): ReactNode {
	const [amountText, setAmountText] = useState('1')
	const typedAmount = Number(amountText)
	// D427: the amount is unsaved UI state; anything that is not a whole number of at least 1 counts as 1.
	const amount = amountText.trim() !== '' && Number.isInteger(typedAmount) && typedAmount >= 1 ? typedAmount : 1
	return (
		<span className="sheet__use-boxes" role="group" aria-label={`${name} uses`}>
			{max <= 10 ? (
				Array.from({ length: max }, (_, index) => {
					const used = index < spent
					return (
						<button
							key={index}
							type="button"
							className={used ? 'sheet__use-box sheet__use-box--used' : 'sheet__use-box'}
							aria-label={used ? `Undo a use of ${name}` : `Use ${name}`}
							aria-pressed={used}
							disabled={!onChange}
							onClick={() => onChange?.(used ? -1 : 1)}
						/>
					)
				})
			) : (
				<span className="sheet__use-counter">
					<button type="button" disabled={!onChange || spent <= 0} onClick={() => onChange?.(-amount)} aria-label={`Undo a use of ${name}`}>
						−
					</button>
					<input
						type="number"
						className="sheet__use-amount"
						inputMode="numeric"
						min={1}
						max={max}
						step={1}
						value={amountText}
						disabled={!onChange}
						onChange={(event) => setAmountText(event.target.value)}
						aria-label={`${name} amount`}
					/>
					<button type="button" disabled={!onChange || spent >= max} onClick={() => onChange?.(amount)} aria-label={`Use ${name}`}>
						+
					</button>
					<span className="sheet__nowrap">{spent} / {max}</span>
				</span>
			)}
			{recharge && <span className="sheet__use-recharge">/ {recharge}</span>}
		</span>
	)
}

/** A feature row's use boxes: one set, or one labelled set per limit for a two-limit feature (D405). */
function FeatureUses({
	resourceName,
	resourceMaxima,
	resourceUses,
	resourceRecharge,
	onSpendResource,
}: {
	resourceName: string
	resourceMaxima: ReadonlyMap<string, number>
	resourceUses: Record<string, number>
	resourceRecharge: ReadonlyMap<string, string>
	onSpendResource?: (name: string, delta: number) => void
}): ReactNode {
	const keys:{ label: string | null; key: string }[] = subLimitKeys(resourceName) ?? [{ label: null, key: resourceName }]
	const limits = keys.filter(({ key }) => resourceMaxima.has(key))
	if (limits.length === 0) return null
	const boxes = (key: string) => (
		<UseBoxes
			name={key}
			spent={resourceUses[key] ?? 0}
			max={resourceMaxima.get(key) ?? 0}
			recharge={resourceRecharge.get(key)}
			onChange={onSpendResource ? (delta) => onSpendResource(key, delta) : undefined}
		/>
	)
	if (limits[0].label === null) return boxes(resourceName)
	return (
		<span className="sheet__use-limits">
			{limits.map(({ label, key }) => (
				<span key={key} className="sheet__use-limit">
					<span className="sheet__use-limit-label">{label}</span>
					{boxes(key)}
				</span>
			))}
		</span>
	)
}

/** D507: spends a spell slot to give one use of the feature back, one button per slot pool that can pay. */
function SlotRegain({ name, lowest, offers, onRegain }: { name: string; lowest: string; offers: SlotOffer[]; onRegain: (offer: SlotOffer) => void }): ReactNode {
	return (
		<span className="sheet__slot-regain" role="group" aria-label={`Regain ${name}`}>
			{offers.map((offer) => {
				const slot = offer.pool === 'pact' ? 'Pact Magic slot' : `${ordinalLevel(offer.level)}-level spell slot`
				return (
					<button
						key={offer.pool}
						type="button"
						className="btn--accent-outline sheet__slot-regain-button"
						aria-label={`Regain a use of ${name} with a ${slot}`}
						disabled={offer.empty}
						title={offer.empty ? (offer.pool === 'pact' ? 'No Pact Magic slots left' : `No ${lowest} spell slots left`) : `Spends a ${slot}`}
						onClick={() => onRegain(offer)}
					>
						{offer.pool === 'pact' ? 'Regain: Pact slot' : `Regain: ${offer.empty ? lowest : ordinalLevel(offer.level)} slot`}
					</button>
				)
			})}
		</span>
	)
}

/** D515: spends another pool (Sorcery Points, Bardic Inspiration, Rage…) to give the one use of the feature back. */
function PoolRegain({ name, price, empty, onRegain }: { name: string; price: string; empty: boolean; onRegain: () => void }): ReactNode {
	return (
		<button
			type="button"
			className="btn--accent-outline sheet__slot-regain-button"
			aria-label={`Regain a use of ${name} with ${price}`}
			disabled={empty}
			title={empty ? `Needs ${price}` : `Spends ${price}`}
			onClick={onRegain}
		>
			Regain: {price}
		</button>
	)
}

/** One collapsible Actions-group row (D182): ▸ name source … uses, the full text below when open. Open state is this row's own UI state (D116). */
/** D313: Breath Weapon's range, save and damage, in the formats a spell row uses. */
function BreathWeaponCells({ breathWeapon, onRoll }: { breathWeapon: BreathWeapon; onRoll: (report: RollReport) => void }): ReactNode {
	const { dc, damage } = breathWeapon
	return (
		<span className="sheet__group-row-cells">
			<span className="sheet__action-range">{BREATH_WEAPON_AREAS.map((area) => formatRange(area)).join(' / ')}</span>
			{dc.status === 'known' ? <span className="sheet__action-dc">DC {dc.value} DEX</span> : <UnresolvedValue reason={dc.reason} />}
			{damage.status === 'known' ? (
				<span className="sheet__action-damage">
					<SpellDamageLine line={damage.value} spellName={BREATH_WEAPON} onRoll={onRoll} />
				</span>
			) : (
				<UnresolvedValue reason={damage.reason} />
			)}
		</span>
	)
}

/** D505: a growing feature's current dice, rollable, or its number as text. */
function FeatureValueCell({ name, value, onRoll }: { name: string; value: FeatureValue; onRoll: (report: RollReport) => void }): ReactNode {
	return (
		<span className="sheet__group-row-cells">
			<span className="sheet__action-damage">
				<SpellDamageLine line={value.line} spellName={name} rollName={value.roll} onRoll={onRoll} />
			</span>
		</span>
	)
}

function ActionGroupRow({ name, source, cells, uses, below, children }: { name: string; source: string | null; cells?: ReactNode; uses?: ReactNode; below?: ReactNode; children: ReactNode }): ReactNode {
	const [open, setOpen] = useState(false)
	return (
		<li className="sheet__action-row sheet__group-row">
			<div className="sheet__group-row-line">
				<button type="button" className="sheet__group-row-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
					<span className="sheet__group-row-arrow" aria-hidden="true">
						{open ? '▾' : '▸'}
					</span>
					<span className="sheet__action-name sheet__group-row-name">{name}</span>
				</button>
				{source && <span className="sheet__feature-origin sheet__group-row-source">{source}</span>}
				<span className="sheet__group-row-spacer" />
				{cells}
				{uses}
			</div>
			{below}
			{open && <div className="sheet__group-row-text">{children}</div>}
		</li>
	)
}

/** D187: a group's Actions in Combat as one line of names; a name opens its text under the line, at most one at a time. */
function CombatActionsLine({ actions, resolverData }: { actions: CombatAction[]; resolverData: ResolverData }): ReactNode {
	const [openName, setOpenName] = useState<string | null>(null)
	const open = actions.find((action) => action.name === openName)
	return (
		<div className="sheet__combat-actions">
			<p className="sheet__combat-actions-line">
				<span className="sheet__combat-actions-label">Actions in Combat:</span>{' '}
				{actions.map((action, index) => (
					<Fragment key={action.name}>
						{index > 0 && <span className="sheet__combat-actions-sep"> · </span>}
						<button
							type="button"
							className={action === open ? 'sheet__combat-action sheet__combat-action--open' : 'sheet__combat-action'}
							aria-expanded={action === open}
							onClick={() => setOpenName(action === open ? null : action.name)}
						>
							{action.name}
						</button>
					</Fragment>
				))}
			</p>
			{open && (
				<div className="sheet__combat-action-text">
					<h4>{open.name}</h4>
					<ResolvedEntries entries={open.entries} data={resolverData} />
				</div>
			)}
		</div>
	)
}

type ActionFilter = 'all' | 'attack' | ActionType

const ACTION_FILTERS: readonly { id: ActionFilter; label: string }[] = [
	{ id: 'all', label: 'All' },
	{ id: 'attack', label: 'Attack' },
	{ id: 'action', label: 'Action' },
	{ id: 'bonus', label: 'Bonus Action' },
	{ id: 'reaction', label: 'Reaction' },
	{ id: 'other', label: 'Other' },
]

const ACTION_GROUPS: readonly { id: ActionType; label: string }[] = [
	{ id: 'action', label: 'Action' },
	{ id: 'bonus', label: 'Bonus Action' },
	{ id: 'reaction', label: 'Reaction' },
	{ id: 'other', label: 'Other' },
]

/**
 * The Actions tab (sheet rebuild slice 3, restyled by R5a). The attack table
 * holds the weapons the character is HOLDING plus the Unarmed Strike everyone
 * has (build order step 7 slice c) and — slice 4 — every spell they have
 * access to that carries an attack roll or a saving throw. Usable features
 * (slice 5 part A) and bonus-action/reaction spells sit in R5c's groups under
 * it, Action / Bonus Action / Reaction / Other (D182).
 *
 * Attacks per action (Extra Attack) is a property of the character's turn, not
 * of any one row, so it stays a summary beside the filters.
 */
function ActionsSection({
	attacks,
	attacksPerAction,
	spellActions,
	featureActions,
	breathWeapon,
	spellGroups,
	combatActions,
	resourceMaxima,
	resourceRecharge,
	resourceUses,
	resolverData,
	loading,
	dataError,
	onRoll,
	onOpenBreakdown,
	onOpenAttacksPerAction,
	onChooseAttackAbility,
	onSpendResource,
	ammoFor,
	onSpendAmmo,
	ownTrackers,
	slotRegainFor,
	multiclass = false,
}: {
	attacks: WeaponAttack[]
	attacksPerAction: Calculated<number>
	spellActions: SpellActionData[]
	featureActions: FeatureActionData[]
	/** D313: the numbers the Breath Weapon row shows, whether or not the character has the trait. */
	breathWeapon: BreathWeapon
	spellGroups: SpellGroupData[]
	/** D187: the actions.json entries shown, already without a Two-Weapon Fighting the character cannot take. */
	combatActions: CombatAction[]
	/** The 8 resources with a computed maximum, resolved name to that maximum (slice 9b2) — the ~90 "not in data" resources are absent, so their rows below never look them up successfully. */
	resourceMaxima: ReadonlyMap<string, number>
	/** The rest that gives a resource back, as the rest logic (9b5) reads it. */
	resourceRecharge: ReadonlyMap<string, string>
	/** Character.play.resourceUses, or {} for a character who has spent nothing yet. */
	resourceUses: Record<string, number>
	resolverData: ResolverData
	loading: boolean
	dataError: string | null
	onRoll: (report: RollReport) => void
	/** Opens a row's to-hit/damage (or spell attack/DC) breakdown in the drawer, by the row's key (D166's pattern). */
	onOpenBreakdown?: (key: string) => void
	onOpenAttacksPerAction?: () => void
	onChooseAttackAbility?: (key: string, ability: WeaponAttackAbility) => void
	onSpendResource?: (name: string, delta: number) => void
	/** The inventory rows that feed a weapon firing this ammoType (slice 9d3). */
	ammoFor: (ammoType: string) => AmmoEntry[]
	onSpendAmmo?: (entry: AmmoEntry) => void
	/** D459, D516: rows that show a tracker of their own (Portent's rolls, the soul trinkets) instead of use boxes, by feature name. */
	ownTrackers: ReadonlyMap<string, ReactNode>
	/** D507: the buttons that buy a spent use back with a spell slot, or null. */
	slotRegainFor: (featureName: string, resourceName: string) => ReactNode
	/** D325: a pick's provenance names its class. */
	multiclass?: boolean
}): ReactNode {
	/* D116/R5a: which rows show is UI state of this tab only, never written to the character. */
	const [filter, setFilter] = useState<ActionFilter>('all')
	const open = (key: string) => (onOpenBreakdown ? () => onOpenBreakdown(key) : undefined)
	// D453: Action / Bonus Action / Reaction narrow the table to spells cast that way; weapons belong to Action and Attack only.
	const showsWeapons = filter === 'all' || filter === 'attack' || filter === 'action'
	const rows = [
		...(showsWeapons ? attacks : []).map((attack) =>
			weaponAttackRow(
				attack,
				onRoll,
				open(attack.key),
				onChooseAttackAbility,
				attack.ammoType !== undefined ? { entries: ammoFor(attack.ammoType), onSpend: onSpendAmmo } : undefined,
			),
		),
		...spellActions.filter((spell) => filter === 'all' || filter === 'attack' || spell.timeUnit === filter).map((spell) => spellActionRow(spell, onRoll, open(`spell|${spell.key}`))),
	]
	const showTable = rows.length > 0 || (loading && showsWeapons)
	const groups = ACTION_GROUPS.filter((group) => filter === 'all' || filter === group.id).map((group) => ({
		...group,
		features: featureActions.filter((feature) => feature.actionType === group.id),
		spells: spellGroups.filter((spell) => spell.actionType === group.id),
		combat: combatActions.filter((action) => action.group === group.id),
	}))
	const hasRows = (group: (typeof groups)[number]) => group.features.length > 0 || group.spells.length > 0 || group.combat.length > 0
	const filteredGroupEmpty = filter !== 'all' && filter !== 'attack' && (showsWeapons || !showTable) && !groups.some(hasRows)
	return (
		<section className="sheet__actions">
			<div className="sheet__actions-toolbar">
				<div className="sheet__actions-filters" role="group" aria-label="Filter actions">
					{ACTION_FILTERS.map(({ id, label }) => (
						<button key={id} type="button" className={filter === id ? 'pill pill--active' : 'pill'} aria-pressed={filter === id} onClick={() => setFilter(id)}>
							{label}
						</button>
					))}
				</div>
				<div className="sheet__actions-per-action">
					<button type="button" className="sheet__actions-per-action-label" aria-label="Attacks per Action breakdown" onClick={onOpenAttacksPerAction}>
						Attacks per Action:
					</button>{' '}
					<strong>
						<CalculatedValueOnly result={attacksPerAction} />
					</strong>
				</div>
			</div>
			{dataError && <p className="error">Could not load the weapon data this section needs: {dataError}</p>}
			{!showTable ? null : loading ? (
				<p>Loading…</p>
			) : (
				<table className="sheet__actions-table">
					<thead>
						<tr>
							<th scope="col">Attack</th>
							<th scope="col">Range</th>
							{/* Widened by slice 4: a weapon puts a to-hit here, a save spell a DC, and 5 spells put both. */}
							<th scope="col">Hit / DC</th>
							<th scope="col">Damage</th>
							<th scope="col">Notes</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((row, index) => (
							<tr key={`${row.key}#${index}`} className="sheet__action-row">
								<th scope="row" className="sheet__action-name-cell">
									{row.name}
								</th>
								<td className="sheet__action-range">{row.range}</td>
								<td className="sheet__action-to-hit">{row.toHit}</td>
								<td className="sheet__action-damage-cell">{row.damage}</td>
								<td className="sheet__action-notes">{row.notes}</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
			{groups.map(
				(group) =>
					hasRows(group) && (
						<section key={group.id} className="sheet__action-group" aria-label={group.label}>
							<h3>{group.label}</h3>
							<ul>
								{group.features.map((feature) => {
									return (
										<ActionGroupRow
											key={feature.key}
											name={feature.name}
											source={feature.origin}
											cells={
												feature.key === `species|${BREATH_WEAPON.toLowerCase()}` ? (
													<BreathWeaponCells breathWeapon={breathWeapon} onRoll={onRoll} />
												) : (
													feature.value && <FeatureValueCell name={feature.name} value={feature.value} onRoll={onRoll} />
												)
											}
											uses={
												ownTrackers.get(feature.name) ?? (
													<>
														<FeatureUses
															resourceName={feature.resourceName}
															resourceMaxima={resourceMaxima}
															resourceUses={resourceUses}
															resourceRecharge={resourceRecharge}
															onSpendResource={onSpendResource}
														/>
														{slotRegainFor(feature.name, feature.resourceName)}
													</>
												)
											}
										>
											<ResolvedEntries entries={feature.entries} data={resolverData} />
										</ActionGroupRow>
									)
								})}
								{group.spells.map((spell) => (
									<ActionGroupRow key={`spell|${spell.key}`} name={spell.entry.name} source={`Spell · ${spellLevelLabel(spell.detail.level)} · ${provenanceLabel(spell.entry, multiclass)}`}>
										<SpellDetailBody detail={spell.detail} resolverData={resolverData} />
									</ActionGroupRow>
								))}
							</ul>
							{group.combat.length > 0 && <CombatActionsLine actions={group.combat} resolverData={resolverData} />}
						</section>
					),
			)}
			{filteredGroupEmpty && <p className="sheet__action-group-empty">Nothing here for this character.</p>}
		</section>
	)
}

/** One spell row of the Spells tab (R7a/R7b, D189/D191): CAST / USE / label, name, time, range, hit/DC, effect, notes (a USE row's counter first); the text below when open. */
function SpellTabRow({
	row,
	section,
	castingClassName,
	multiclass,
	caster,
	characterLevel,
	agonizingBlast,
	riders,
	ordinaryLeft,
	pactLeft,
	concentrating,
	resolverData,
	resourceUses,
	resourceMaxima,
	resourceRecharge,
	onRoll,
	onCast,
	onUse,
	onSpendResource,
	onToggleConcentration,
}: {
	row: SpellsTabActionRow
	section: SpellsTabActionSection
	castingClassName: string | null
	multiclass: boolean
	caster: SpellCaster
	characterLevel: number
	agonizingBlast: boolean
	riders: SpellRiders
	/** Free slots of the section's ordinary level and of Pact Magic. */
	ordinaryLeft: number
	pactLeft: number
	concentrating: boolean
	resolverData: ResolverData
	resourceUses: Record<string, number>
	resourceMaxima: ReadonlyMap<string, number>
	resourceRecharge: ReadonlyMap<string, string>
	onRoll: (report: RollReport) => void
	onCast?: (row: SpellsTabActionRow, section: SpellsTabActionSection, pool: CastPool) => void
	onUse?: (row: SpellsTabActionRow) => void
	onSpendResource?: (name: string, delta: number) => void
	onToggleConcentration?: (spell: { name: string; source: string }) => void
}): ReactNode {
	/* D116: open state is this row's own UI state. */
	const [open, setOpen] = useState(false)
	const mobile = useMobileLayout()
	const { entry, detail, action } = row
	// D206: a CAST row is worked out at its section's slot level (a D189 pact row too), every other row at the spell's own.
	const castLevel = row.item?.castLevel ?? (action.kind === 'cast' && typeof section.key === 'number' ? section.key : (detail?.level ?? 0))
	const effect = detail
		? spellEffect(detail, characterLevel, castLevel, casterAbilityModifier(caster), cantripAddsModifier(caster, detail, agonizingBlast))
		: null
	const hitDc = detail ? rowHitDc(detail, caster) : null
	// D479: an item's spell takes none of the class riders beyond the damage affinity; what a worn item adds to attack rolls counts (D523).
	const rowRiders = row.item ? { ...NO_SPELL_RIDERS, affinity: riders.affinity, attackNotes: riders.attackNotes } : riders
	const reach = detail ? riderRange(entry, detail, caster, rowRiders, characterLevel) : null
	const extraNotes = detail && reach ? [...riderNotes(entry, detail, rowRiders, action.kind === 'cast' && typeof section.key === 'number' ? section.key : null), ...reach.notes] : []
	let use: ReactNode = null
	let counter: ReactNode = null
	if (action.kind === 'cast') {
		if (onCast) {
			const left = (pool: CastPool) => (pool === 'ordinary' ? ordinaryLeft : pactLeft)
			if (action.pools.length === 2) {
				// D326: a section with both pools lets the player pick the slot.
				use = (
					<span className="sheet__spell-cast-pair">
						{action.pools.map((pool) => {
							const reason = row.unavailable ? 'Unavailable at this level' : left(pool) <= 0 ? CAST_POOL_EMPTY[pool] : null
							return (
								<button
									key={pool}
									type="button"
									className="btn--accent-outline sheet__spell-cast"
									aria-label={`Cast ${entry.name} with ${CAST_POOL_NAME[pool]}`}
									disabled={reason !== null}
									title={reason ?? undefined}
									onClick={() => onCast(row, section, pool)}
								>
									{pool === 'ordinary' ? 'Slot' : 'Pact'}
								</button>
							)
						})}
					</span>
				)
			} else {
				const pool = action.pools[0]
				use = (
					<button
						type="button"
						className="btn--accent-outline sheet__spell-cast"
						aria-label={`Cast ${entry.name}`}
						disabled={pool === undefined || left(pool) <= 0 || row.unavailable}
						onClick={() => pool && onCast(row, section, pool)}
					>
						Cast
					</button>
				)
			}
		}
	} else if (action.kind === 'use') {
		const spent = resourceUses[action.counterKey] ?? 0
		const max = resourceMaxima.get(action.counterKey)
		if (onUse) {
			use = (
				<button type="button" className="btn--accent-outline sheet__spell-cast" aria-label={`Use ${entry.name}`} disabled={!canSpendResource(max, spent, action.cost)} onClick={() => onUse(row)}>
					Use
				</button>
			)
		}
		if (max === undefined) counter = <UnresolvedValue reason="The number of uses is not known yet." />
		else if (action.grant.usage?.kind === 'resource') {
			counter = (
				<span className="sheet__spell-counter sheet__spell-counter--text">
					{action.counterKey} <span className="sheet__nowrap">{remainingUses(max, spent)} / {max}</span>
				</span>
			)
		} else {
			counter = (
				<span className="sheet__spell-counter">
					<UseBoxes
						name={action.counterKey.startsWith('spell:') || row.item ? `${entry.name} free cast` : action.counterKey}
						spent={spent}
						max={max}
						recharge={resourceRecharge.get(action.counterKey)}
						onChange={onSpendResource ? (delta) => onSpendResource(action.counterKey, delta) : undefined}
					/>
				</span>
			)
		}
	} else if (action.label !== '') {
		use = <span className={detail?.level === 0 ? 'sheet__spell-use-label' : 'sheet__spell-use-label sheet__spell-use-label--usage'}>{action.label}</span>
	}
	return (
		<li className={`sheet__spell-row sheet__spell-row--${action.kind}`}>
			<div className="sheet__spell-use">{use}</div>
			<div className="sheet__spell-name-cell">
				<span className="sheet__spell-name-line">
					<button type="button" className="sheet__group-row-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
						<span className="sheet__group-row-arrow" aria-hidden="true">
							{open ? '▾' : '▸'}
						</span>
						<span className="sheet__spell-name">{entry.name}</span>
					</button>
					{row.badgeLevel !== null && <span className="sheet__spell-badge">{ordinalLevel(row.badgeLevel)}</span>}
				</span>
				<span className="sheet__action-subtitle">{spellSubtitle(row, castingClassName, multiclass)}</span>
			</div>
			{detail ? (
				<>
					<div className="sheet__spell-cell">{shortCastingTime(detail)}</div>
					<div className="sheet__spell-cell">{reach?.range}</div>
					<div className="sheet__action-to-hit">
						{hitDc?.unresolved ? (
							<UnresolvedValue reason={hitDc.unresolved} />
						) : (
							<>
								{hitDc?.attack && (
									<RollButton modifier={hitDc.attack.bonus} label={`${entry.name} spell attack`} onRoll={onRoll}>
										{formatModifier(hitDc.attack.bonus)}
									</RollButton>
								)}
								{hitDc?.save && (
									<span className="sheet__action-dc">
										DC {hitDc.save.dc} {hitDc.save.abilities.map((ability) => ability.slice(0, 3).toUpperCase()).join('/')}
									</span>
								)}
							</>
						)}
					</div>
					<div className="sheet__spell-effect">
						{effect && effect.dice.length > 0 && (
							<span className="sheet__action-damage sheet__action-damage--lines">
								{riderDice(detail, rowRiders, effect.dice).map((line, index) => (
									<SpellDamageLine key={index} line={line} spellName={entry.name} healing={isScaledHealing(detail)} onRoll={onRoll} />
								))}
							</span>
						)}
						{effect?.text}
					</div>
					<div className="sheet__spell-notes">
						{counter}
						{/* D429: on a phone the notes text lives in the open row only. */}
						{!mobile && spellNotes(entry, detail, action.kind !== 'cast', characterLevel, extraNotes, castLevel)}
					</div>
				</>
			) : (
				<div className="sheet__spell-unresolved">
					<UnresolvedValue reason={`Spell text not found for "${entry.name}" (${entry.source}).`} />
				</div>
			)}
			{open && (
				<div className="sheet__spell-row-text">
					{mobile && detail && <p className="sheet__spell-row-notes">{spellNotes(entry, detail, action.kind !== 'cast', characterLevel, extraNotes, castLevel)}</p>}
					{detail && <SpellDetailBody detail={detail} resolverData={resolverData} />}
					<p className="sheet__spell-provenance">{provenanceLabel(entry, multiclass)}</p>
					{detail?.concentration && onToggleConcentration && (
						<button
							type="button"
							className="spell-list__concentrate"
							aria-label={`Concentrate on ${entry.name}`}
							aria-pressed={concentrating}
							onClick={() => onToggleConcentration(entry)}
						>
							{concentrating ? 'Concentrating' : 'Concentrate'}
						</button>
					)}
				</div>
			)}
		</li>
	)
}

/**
 * The Spells tab below the header numbers (R7a, D189): search and pills (local
 * state, D116), notices, then one section per slot level with its boxes on the
 * same `play.spentSpellSlots` record as before (9b3).
 */
function SpellsSection({
	sections,
	notices,
	casterOf,
	characterLevel,
	agonizingBlast,
	riders,
	castingClassName,
	multiclass,
	spentSpellSlots,
	pactRecharge,
	concentratingOn,
	resolverData,
	resourceUses,
	resourceMaxima,
	resourceRecharge,
	onRoll,
	onSpendOrdinary,
	onSpendPact,
	onCast,
	onUse,
	onSpendResource,
	onToggleConcentration,
	onManageSpells,
}: {
	sections: SpellsTabActionSection[]
	notices: ReactNode
	casterOf: (row: SpellsTabActionRow) => SpellCaster
	characterLevel: number
	/** D372: adds the modifier to Eldritch Blast's damage. */
	agonizingBlast: boolean
	/** D473: Elemental Affinity's note. */
	riders: SpellRiders
	castingClassName: string | null
	multiclass: boolean
	spentSpellSlots: SpentSpellSlots
	pactRecharge: string
	concentratingOn: ConcentrationRef | null
	resolverData: ResolverData
	resourceUses: Record<string, number>
	resourceMaxima: ReadonlyMap<string, number>
	resourceRecharge: ReadonlyMap<string, string>
	onRoll: (report: RollReport) => void
	onSpendOrdinary?: (slotLevel: number, max: number, delta: 1 | -1) => void
	onSpendPact?: (max: number, delta: 1 | -1) => void
	onCast?: (row: SpellsTabActionRow, section: SpellsTabActionSection, pool: CastPool) => void
	onUse?: (row: SpellsTabActionRow) => void
	onSpendResource?: (name: string, delta: number) => void
	onToggleConcentration?: (spell: { name: string; source: string }) => void
	/** R9a (D208): opens the Manage Spells drawer; absent for a non-caster or a read-only sheet. */
	onManageSpells?: () => void
}): ReactNode {
	const [filter, setFilter] = useState<SpellsTabFilter>('all')
	const [search, setSearch] = useState('')
	const pills: { id: SpellsTabFilter; label: string }[] = [
		{ id: 'all', label: 'All' },
		...sections.flatMap((section) => (typeof section.key === 'number' ? [{ id: section.key, label: section.key === 0 ? 'Cantrips' : ordinalLevel(section.key) }] : [])),
		{ id: 'concentration', label: 'Concentration' },
		{ id: 'ritual', label: 'Ritual' },
	]
	// A level can leave the sheet while its pill is on (an item with the only such spell goes); nothing would then show why the list is empty.
	const shownFilter = pills.some((pill) => pill.id === filter) ? filter : 'all'
	const visible = filterSpellsTabSections(sections, shownFilter, search)
	const spentOrdinary = spentSpellSlots.ordinary ?? {}
	const spentPact = spentSpellSlots.pact ?? 0
	return (
		<section className="sheet__spells">
			{(sections.length > 0 || onManageSpells) && (
				<div className="sheet__actions-toolbar sheet__spells-toolbar">
					{sections.length > 0 && (
						<>
							<input type="search" className="sheet__spells-search" aria-label="Search spells" placeholder="Search spells" value={search} onChange={(event) => setSearch(event.target.value)} />
							<div className="sheet__actions-filters" role="group" aria-label="Filter spells">
								{pills.map(({ id, label }) => (
									<button key={String(id)} type="button" className={shownFilter === id ? 'pill pill--active' : 'pill'} aria-pressed={shownFilter === id} onClick={() => setFilter(id)}>
										{label}
									</button>
								))}
							</div>
						</>
					)}
					{onManageSpells && (
						<button type="button" className="sheet__manage-spells" onClick={onManageSpells}>
							Manage Spells
						</button>
					)}
				</div>
			)}
			<div className="sheet__spells-notices">{notices}</div>
			{sections.length > 0 &&
				(visible.length === 0 ? (
					<p className="sheet__action-group-empty">{search.trim() === '' ? 'Nothing here for this character.' : 'No spells match.'}</p>
				) : (
					<div className="sheet__spell-table">
						<div className="sheet__spell-table-head" aria-hidden="true">
							<span />
							<span>Name</span>
							<span>Time</span>
							<span>Range</span>
							<span>Hit / DC</span>
							<span>Effect</span>
							<span>Notes</span>
						</div>
						{visible.map((section) => {
							const level = typeof section.key === 'number' ? section.key : 0
							const label = sectionLabel(section.key)
							const ordinaryLeft = section.ordinarySlots - (spentOrdinary[level] ?? 0)
							const pactLeft = section.pactSlots - spentPact
							return (
								<section key={String(section.key)} className="sheet__spell-section" aria-label={label}>
									<div className="sheet__spell-section-heading">
										<h3>{label}</h3>
										{section.ordinarySlots > 0 && (
											<UseBoxes
												name={`level ${level} spell slots`}
												spent={spentOrdinary[level] ?? 0}
												max={section.ordinarySlots}
												recharge="Long Rest"
												onChange={onSpendOrdinary ? (delta) => onSpendOrdinary(level, section.ordinarySlots, delta > 0 ? 1 : -1) : undefined}
											/>
										)}
										{/* D11: the pact pool keeps its own boxes and tag, never merged into the ordinary count. */}
										{section.pactSlots > 0 && (
											<span className="sheet__spell-pact">
												<span className="sheet__spell-pact-tag">Pact</span>
												<UseBoxes
													name="Pact Magic slots"
													spent={spentPact}
													max={section.pactSlots}
													recharge={pactRecharge}
													onChange={onSpendPact ? (delta) => onSpendPact(section.pactSlots, delta > 0 ? 1 : -1) : undefined}
												/>
											</span>
										)}
									</div>
									<ul>
										{section.rows.map((row) => (
											<SpellTabRow
												key={row.key}
												row={row}
												section={section}
												castingClassName={castingClassName}
											multiclass={multiclass}
												caster={casterOf(row)}
												characterLevel={characterLevel}
												agonizingBlast={agonizingBlast}
												riders={riders}
												ordinaryLeft={ordinaryLeft}
												pactLeft={pactLeft}
												concentrating={concentratingOn !== null && matchesConcentration(concentratingOn, row.entry)}
												resolverData={resolverData}
												resourceUses={resourceUses}
												resourceMaxima={resourceMaxima}
												resourceRecharge={resourceRecharge}
												onRoll={onRoll}
												onCast={onCast}
												onUse={onUse}
												onSpendResource={onSpendResource}
												onToggleConcentration={onToggleConcentration}
											/>
										))}
									</ul>
								</section>
							)
						})}
					</div>
				))}
		</section>
	)
}

type FeaturesFilter = 'all' | FeatureTabGroupKind

const FEATURE_FILTERS: readonly { id: FeaturesFilter; label: string }[] = [
	{ id: 'all', label: 'All' },
	{ id: 'class', label: 'Class Features' },
	{ id: 'species', label: 'Species Traits' },
	{ id: 'feats', label: 'Feats' },
]

const EMPTY_GROUP_TEXT: Record<FeatureTabGroupKind, string> = {
	class: 'No class or subclass features found.',
	species: 'No species traits found.',
	feats: 'No feats chosen yet.',
}

/** A chosen option under its feature's row (D184): its name opens its own text; a pick with no text of its own is a plain line. */
function FeatureOptionItem({ option, resolverData }: { option: FeatureTabOption; resolverData: ResolverData }): ReactNode {
	const [open, setOpen] = useState(false)
	if (option.missing) {
		return (
			<li>
				{option.name} <UnresolvedValue reason={option.missing} />
			</li>
		)
	}
	if (option.entries === null) return <li>{option.name}</li>
	return (
		<li>
			<button type="button" className="sheet__group-row-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
				<span className="sheet__group-row-arrow" aria-hidden="true">
					{open ? '▾' : '▸'}
				</span>
				<span className="sheet__feature-option-name">{option.name}</span>
			</button>
			{open && (
				<div className="sheet__group-row-text">
					<ResolvedEntries entries={option.entries} data={resolverData} />
				</div>
			)}
		</li>
	)
}

/**
 * The Features & Traits tab (R6, D184): filter pills, then one group per class,
 * Species Traits and Feats, each record a collapsed row like the Actions groups,
 * with the same use boxes on the same play.resourceUses record.
 */
function FeaturesSection({
	groups,
	errors,
	resourceMaxima,
	resourceRecharge,
	resourceUses,
	resolverData,
	ownTrackers,
	slotRegainFor,
	onRoll,
	onSpendResource,
	onManageFeats,
}: {
	groups: FeatureTabGroup[]
	errors: ReactNode
	resourceMaxima: ReadonlyMap<string, number>
	resourceRecharge: ReadonlyMap<string, string>
	resourceUses: Record<string, number>
	resolverData: ResolverData
	ownTrackers: ReadonlyMap<string, ReactNode>
	slotRegainFor: (featureName: string, resourceName: string) => ReactNode
	onRoll: (report: RollReport) => void
	onSpendResource?: (name: string, delta: number) => void
	onManageFeats?: () => void
}): ReactNode {
	/* D116: which groups show is UI state of this tab only, never written to the character. */
	const [filter, setFilter] = useState<FeaturesFilter>('all')
	const shown = (kind: FeatureTabGroupKind) => filter === 'all' || filter === kind
	const renderGroup = (group: FeatureTabGroup) => (
		<section key={group.key} className="sheet__action-group" aria-label={group.label}>
			<h3>{group.label}</h3>
			{group.rows.length === 0 ? (
				<p className="sheet__feature-group-empty">{EMPTY_GROUP_TEXT[group.kind]}</p>
			) : (
				<ul>
					{group.rows.map((row) => {
						return (
							<ActionGroupRow
								key={row.key}
								name={row.name}
								source={row.source}
								cells={row.value && <FeatureValueCell name={row.name} value={row.value} onRoll={onRoll} />}
								uses={
									ownTrackers.get(row.name) ?? (row.resourceName !== null && (
										<>
											<FeatureUses
												resourceName={row.resourceName}
												resourceMaxima={resourceMaxima}
												resourceUses={resourceUses}
												resourceRecharge={resourceRecharge}
												onSpendResource={onSpendResource}
											/>
											{slotRegainFor(row.name, row.resourceName)}
										</>
									))
								}
								below={
									(row.options.length > 0 || row.pending) && (
										<ul className="sheet__feature-options">
											{row.pending && (
												<li className="sheet__feat-pending">
													Choices not made yet: {row.pending.join(', ')}
													{/* D375: Manage Feats makes every feat's choices; only Strixhaven Initiate/the filter-choice feats taken at an ASI level stay in Edit Character. */}
													{row.pendingEditableInManageFeats ? ' — make them in Manage Feats.' : row.key.startsWith('feat|manual:') || row.key.startsWith('feat|item:') ? '.' : ' — make them in Edit Character.'}
												</li>
											)}
											{row.options.map((option) => (
												<FeatureOptionItem key={option.key} option={option} resolverData={resolverData} />
											))}
										</ul>
									)
								}
							>
								{row.entries ? <ResolvedEntries entries={row.entries} data={resolverData} /> : <UnresolvedValue reason={`No text found for "${row.name}".`} />}
							</ActionGroupRow>
						)
					})}
				</ul>
			)}
		</section>
	)
	return (
		<section className="sheet__features">
			<div className="sheet__actions-toolbar">
				<div className="sheet__actions-filters" role="group" aria-label="Filter features">
					{FEATURE_FILTERS.map(({ id, label }) => (
						<button key={id} type="button" className={filter === id ? 'pill pill--active' : 'pill'} aria-pressed={filter === id} onClick={() => setFilter(id)}>
							{label}
						</button>
					))}
				</div>
				{onManageFeats && (
					<button type="button" className="sheet__manage-spells" onClick={onManageFeats}>
						Manage Feats
					</button>
				)}
			</div>
			{errors}
			{groups.filter((group) => group.kind === 'class' && shown('class')).map(renderGroup)}
			{groups.filter((group) => group.kind !== 'class' && shown(group.kind)).map(renderGroup)}
		</section>
	)
}

/** R5a: a row's numbers opened from its name (D166's pattern) — the weapon's to-hit and damage, or the spell's attack and DC. */
function ActionBreakdown({ attack, spell }: { attack?: WeaponAttack; spell?: SpellActionData }): ReactNode {
	if (attack) {
		return (
			<>
				<DrawerSection title="To hit">
					<CalculatedNumber result={attack.toHit} format={formatModifier} breakdownOpen />
				</DrawerSection>
				<DrawerSection title="Damage">
					{attack.damage.status === 'unknown' ? (
						<UnresolvedValue reason={attack.damage.reason} />
					) : (
						<>
							<p className="drawer__value">{attack.damage.value.text}</p>
							<ValueBreakdown breakdown={attack.damage.breakdown} open />
						</>
					)}
				</DrawerSection>
			</>
		)
	}
	if (!spell) return null
	if (spell.unresolved) return <UnresolvedValue reason={spell.unresolved} />
	return (
		<>
			{spell.attack && (
				<DrawerSection title="Spell attack">
					<p className="drawer__value">{formatModifier(spell.attack.bonus)}</p>
					<ValueBreakdown breakdown={spell.attack.breakdown} open />
				</DrawerSection>
			)}
			{spell.save && (
				<DrawerSection title="Save DC">
					<p className="drawer__value">
						DC {spell.save.dc} {spell.save.abilities.map((ability) => ability.slice(0, 3).toUpperCase()).join('/')}
					</p>
					<ValueBreakdown breakdown={spell.save.breakdown} open />
				</DrawerSection>
			)}
		</>
	)
}

/** One collapsed line: "Fire — resistance (Dwarf, Ring of Fire Resistance)", with the reason when it is shown but does not apply. */
function DamageResponseLine({ response }: { response: DamageResponse }): ReactNode {
	return (
		<li data-superseded={response.supersededBy !== null ? 'true' : undefined}>
			<span className="sheet__damage-response-type">{damageTypeLabel(response.damageType)}</span> — {damageResponseKindLabel(response.kind)}{' '}
			<span className="sheet__damage-response-sources">({response.sources.join(', ')})</span>
			{response.condition && <span className="sheet__damage-response-condition"> — only {response.condition}</span>}
			{response.supersededBy && <span className="sheet__damage-response-superseded"> — not applied: superseded by {response.supersededBy}</span>}
		</li>
	)
}

/**
 * What damage the character resists, is immune to, or is vulnerable to, from
 * every source at once (build order step 7, slice f).
 *
 * The conditional ones are their OWN list, never mixed into the set that always
 * applies: the app cannot see whether a Rage is running until step 9, so it
 * states the condition instead of counting the resistance (D76, the same
 * treatment Mage Armor gets in the Armour Class section).
 */
function DamageResponsesSection({
	responses,
	conditionImmunities,
	conditionalConditionImmunities,
	loading,
	dataError,
}: {
	responses: DamageResponses
	conditionImmunities: readonly ConditionDefense[]
	/** Shown under "Only in certain conditions", never on the Defenses card. */
	conditionalConditionImmunities: readonly ItemConditionGrant[]
	loading: boolean
	dataError: string | null
}): ReactNode {
	const applying = responses.unconditional.filter((response) => response.supersededBy === null)
	return (
		<section className="sheet__damage-responses">
			<h2>Damage resistances and immunities</h2>
			{dataError && <p className="error">Could not load the data this section needs: {dataError}</p>}
			{loading ? (
				<p>Loading…</p>
			) : (
				<>
					{conditionImmunities.length > 0 && (
						<ul className="sheet__damage-response-list">
							{conditionImmunities.map((entry) => (
								<li key={entry.condition}>
									<span className="sheet__damage-response-type">{entry.condition}</span> — condition immunity{' '}
									<span className="sheet__damage-response-sources">({entry.sources.join(', ')})</span>
								</li>
							))}
						</ul>
					)}
					{responses.unconditional.length === 0 ? (
						conditionImmunities.length === 0 && <p>No damage resistances, immunities or vulnerabilities.</p>
					) : (
						<ul className="sheet__damage-response-list">
							{responses.unconditional.map((response) => (
								<DamageResponseLine key={response.key} response={response} />
							))}
						</ul>
					)}
					{(responses.conditional.length > 0 || conditionalConditionImmunities.length > 0) && (
						<>
							<h3>Only in certain conditions</h3>
							{/* Kept visually and structurally apart from the list above — these are never part of the set that applies. */}
							<ul className="sheet__damage-response-conditional">
								{conditionalConditionImmunities.map((grant) => (
									<li key={`${grant.sourceName}|${grant.condition}`}>
										<span className="sheet__damage-response-type">{grant.condition}</span> — condition immunity{' '}
										<span className="sheet__damage-response-sources">({grant.sourceName})</span>
										<span className="sheet__damage-response-condition"> — only {grant.onlyWhile}</span>
									</li>
								))}
								{responses.conditional.map((response) => (
									<DamageResponseLine key={response.key} response={response} />
								))}
							</ul>
						</>
					)}
					{responses.notes.length > 0 && (
						<ul className="sheet__damage-response-notes">
							{responses.notes.map((note, index) => (
								<li key={`${note.sourceName}-${index}`}>
									{note.sourceName}: {note.reason}
								</li>
							))}
						</ul>
					)}
					{/* A div, not a p: ValueBreakdown renders a <details>, which is not valid inside a paragraph. */}
					<div className="sheet__damage-response-summary">
						{applying.length} applying now
						<ValueBreakdown breakdown={damageResponseBreakdown(responses)} />
					</div>
				</>
			)}
		</section>
	)
}

const DEFENSE_PREFIXES: readonly { kind: DamageResponse['kind']; prefix: string }[] = [
	{ kind: 'resistance', prefix: 'Resistant' },
	{ kind: 'immunity', prefix: 'Immune' },
	{ kind: 'vulnerability', prefix: 'Vulnerable' },
]

/** One condition an item makes the character immune to, with every item granting it (R14b). */
type ConditionDefense = { condition: string; sources: string[] }

/** R4c: the status row's one line — only what applies now; the conditional ones and the sources are in the drawer. */
function DefensesCard({
	notChosen,
	responses,
	conditionImmunities,
	loading,
	dataError,
	onOpen,
}: {
	/** D473: features still waiting for their damage type; the drawer has the selects. */
	notChosen: readonly string[]
	responses: DamageResponses
	conditionImmunities: readonly ConditionDefense[]
	loading: boolean
	dataError: string | null
	onOpen: () => void
}): ReactNode {
	const applying = responses.unconditional.filter((response) => response.supersededBy === null)
	const parts = DEFENSE_PREFIXES.flatMap(({ kind, prefix }) => {
		const types = [
			...applying.filter((response) => response.kind === kind).map((response) => damageTypeLabel(response.damageType)),
			/* R14b (D217): condition immunity rides on the same "Immune:" line. */
			...(kind === 'immunity' ? conditionImmunities.map((entry) => entry.condition) : []),
		]
		return types.length === 0 ? [] : [{ prefix, types: types.join(', ') }]
	})
	return (
		<section className="sheet__status-card sheet__defenses">
			<h2>
				<button type="button" className="sheet__card-label" aria-label="Defenses details" onClick={onOpen}>
					Defenses
				</button>
			</h2>
			<span className="sheet__status-text">
				{loading
					? 'Loading…'
					: parts.length === 0
						? notChosen.length === 0 && '—'
						: parts.map(({ prefix, types }, index) => (
								<span key={prefix}>
									{index > 0 && ' · '}
									{prefix}: <strong>{types}</strong>
								</span>
							))}
				{!loading && notChosen.length > 0 && `${parts.length > 0 ? ' · ' : ''}Choose a type: ${notChosen.join(', ')}`}
				{dataError && ' ⚠ incomplete'}
			</span>
		</section>
	)
}

const TEXT_COMMIT_IDLE_MS = 500

/**
 * One collapsible free-text field (slice 9d2). The <details> is uncontrolled like
 * every other on the sheet, so each section opens and closes on its own. The
 * displayed value is the local draft; the write to storage is debounced
 * and flushed on blur, on unmount and when the page goes away (D116). The parent
 * keys this by character id.
 */
function TextSection({
	label,
	stored,
	onEdit,
}: {
	label: string
	stored: string | undefined
	onEdit: ((text: string) => void) | undefined
}): ReactNode {
	const [draft, setDraft] = useState(stored ?? '')
	const pending = useRef<{ timer: ReturnType<typeof setTimeout>; text: string } | null>(null)
	// onEdit is a fresh closure every render; the timer and the unmount flush must call the latest one.
	const latestOnEdit = useRef(onEdit)
	useEffect(() => {
		latestOnEdit.current = onEdit
	})
	// D493: text saved in another tab replaces the draft, or typing here would write the old text back.
	useEffect(() => {
		if (pending.current === null) setDraft(stored ?? '')
	}, [stored])

	function flush(): void {
		const scheduled = pending.current
		if (scheduled === null) return
		clearTimeout(scheduled.timer)
		pending.current = null
		latestOnEdit.current?.(scheduled.text)
	}

	// Closing the sheet or switching character unmounts this without a blur event.
	useEffect(() => flush, [])

	// Closing the tab or window fires neither blur nor unmount, so text typed within
	// the idle window would be lost; pagehide covers the cases beforeunload misses (D116).
	useEffect(() => {
		const onLeave = (): void => flush()
		window.addEventListener('beforeunload', onLeave)
		window.addEventListener('pagehide', onLeave)
		return () => {
			window.removeEventListener('beforeunload', onLeave)
			window.removeEventListener('pagehide', onLeave)
		}
	}, [])

	return (
		<details className="sheet__text-section">
			<summary>{label}</summary>
			<textarea
				aria-label={label}
				rows={10}
				value={draft}
				readOnly={onEdit === undefined}
				onChange={(event) => {
					const text = event.target.value
					setDraft(text)
					if (pending.current !== null) clearTimeout(pending.current.timer)
					pending.current = { timer: setTimeout(flush, TEXT_COMMIT_IDLE_MS), text }
				}}
				onBlur={flush}
			/>
		</details>
	)
}

/**
 * The sheet is read-only except for three controls: the familiar's form, the
 * inventory section (build order step 7) and the persistent header's hit
 * points (D9). All are changed in play, not at creation, so they belong here
 * and not in the wizard. The callbacks are optional — without them each
 * section still renders and shows its current state, it just cannot be changed.
 */
/* Keyed by id so roll history, mode, toast and drawer state (session-only) never carry over to another character. */
export function CharacterSheet(props: ComponentProps<typeof CharacterSheetBody>): ReactNode {
	return <CharacterSheetBody key={props.character.id} {...props} />
}

function CharacterSheetBody({
	character,
	onChooseFamiliar,
	onEditFamiliarHitPoints,
	onEditFamiliarChainMaster,
	onEditWildShapeForms,
	onEditInventory,
	onEditCurrency,
	onEditHitPoints,
	onEditResourceUses,
	onEditSpentSpellSlots,
	onEditSpentHitDice,
	onEditConcentration,
	onEditHeroicInspiration,
	onEditCircleLand,
	onEditArmorModel,
	onEditDamageTypeChoice,
	onEditEnergyResistances,
	onEditPortentDice,
	onEditSoulTrinkets,
	onEditConditions,
	onEditExhaustion,
	onAddManualFeat,
	onRemoveManualFeat,
	onEditFeatChoice,
	onSetInvocationFeat,
	onEditAsiIncreases,
	onEditLanguages,
	onEditToolChoices,
	onEditSpellChoices,
	onEditDivineSoulSpell,
	onEditSpellbooks,
	onEditText,
	onRest,
	onEditCharacter,
	onLevelUp,
	onRemoveLevel,
	onEditPortrait,
}: {
	character: Character
	/** Sets or, with null, removes the portrait from the header frame (W3). Absent leaves the frame showing only. */
	onEditPortrait?: (portrait: string | null) => void
	onChooseFamiliar?: (familiar: CharacterFamiliar | null) => void
	/** The familiar's own hit points from its Extras drawer (R11b, D213). Absent leaves the numbers without controls. */
	onEditFamiliarHitPoints?: (hitPoints: FamiliarHitPointFields) => void
	/** D380: the Investment of the Chain Master switches on the familiar's Extras card. Absent shows no switches. */
	onEditFamiliarChainMaster?: ChainMasterControls['onChange']
	/** Replaces the known Wild Shape forms from the Manage Extras drawer (R11a, D212). Absent leaves Wild Shape out of the drawer. */
	onEditWildShapeForms?: (forms: CharacterWildShapeForms[]) => void
	onEditInventory?: (inventory: CharacterInventoryItem[]) => void
	onEditCurrency?: (copper: number) => void
	onEditHitPoints?: (hitPoints: HitPointFields) => void
	/** Marks or undoes one use of a limited resource in the actions table (slice 9b2). Absent leaves the row showing the count with no buttons to change it. */
	onEditResourceUses?: (resourceUses: Record<string, number> | undefined) => void
	/** Marks or undoes one spent spell slot on the Spells tab (slice 9b3). Absent leaves the slot counts showing with no buttons to change them. */
	onEditSpentSpellSlots?: (spentSpellSlots: SpentSpellSlots | undefined) => void
	/** Marks one spent hit die per class from the Hit dice section (slice 9b6), keyed by hitDiceKey. Absent leaves the roll working but writing nothing — the remaining count then never changes. */
	onEditSpentHitDice?: (spentHitDice: Record<string, number> | undefined) => void
	/** Sets or, with null, drops the spell being concentrated on (slice 9d1). Absent leaves the buttons and the header control off; the header line still shows a stored one. */
	onEditConcentration?: (spell: ConcentrationRef | null) => void
	/** Turns Heroic Inspiration on or off (R4b, D167). Absent leaves the checkbox showing the stored state, disabled. */
	onEditHeroicInspiration?: (on: boolean) => void
	/** D455: sets or, with null, clears the Circle of the Land's land. Absent leaves the select disabled. */
	onEditCircleLand?: (land: CircleLand | null) => void
	/** D486: null clears the armor model. */
	onEditArmorModel?: (model: ArmorModel | null) => void
	onEditDamageTypeChoice?: (feature: string, option: string | null) => void
	onEditEnergyResistances?: (types: string[]) => void
	/** D459: replaces the Diviner's Portent rolls. Absent leaves them read-only. */
	onEditPortentDice?: (dice: (CharacterPortentDie | null)[]) => void
	/** D516: sets how many soul trinkets the Phantom holds. Absent leaves them read-only. */
	onEditSoulTrinkets?: (held: number) => void
	/** Replaces the active conditions other than Exhaustion (R12, D214). Absent leaves the Conditions card read-only. */
	onEditConditions?: (conditions: string[]) => void
	/** Sets the Exhaustion level 0–6 (R12, D214). Absent leaves the level read-only. */
	onEditExhaustion?: (level: number) => void
	/** Adds / removes a manually added feat from the Manage Feats drawer (R13a, D215). Absent leaves the Features & Traits tab without the button. */
	onAddManualFeat?: (feat: { name: string; source: string }) => void
	onRemoveManualFeat?: (key: string) => void
	/** Replaces one feat instance's sub-choices from the Manage Feats drawer's My Feats (R13b, D215). Absent leaves a feat's sub-choices read-only there. */
	onEditFeatChoice?: (key: FeatInstanceKey, feat: FeatRef, details: FeatChoiceDetails) => void
	/** Sets, replaces or (null) clears the n-th Lessons of the First Ones feat (D377). Absent leaves those slots read-only. */
	onSetInvocationFeat?: (n: number, feat: FeatRef | null) => void
	/** Replaces one ASI level's ability increases from the Manage Feats drawer (R13b, D215). Absent leaves the Ability Score Improvement row read-only. */
	onEditAsiIncreases?: (level: number, increases: AbilityIncreaseMap) => void
	/** Replaces the known languages — the Proficiencies drawer's class-feature picks (D172). Absent leaves the drawer without the selects. */
	onEditLanguages?: (languages: CharacterLanguage[]) => void
	onEditToolChoices?: (toolChoices: CharacterToolChoice[]) => void
	/** Replaces the class spell picks from the Manage Spells drawer (R9a, D208). Absent leaves the Spells tab without the button. */
	onEditSpellChoices?: (spellChoices: CharacterSpellChoice[]) => void
	/** D465: swaps the Divine Soul affinity spell; null takes the affinity's own back. Absent hides the control. */
	onEditDivineSoulSpell?: (spell: { name: string; source: string } | null) => void
	/** D422: replaces the spellbooks (and the picks, when given). Absent leaves the book unfilled and the Spellbook section out. */
	onEditSpellbooks?: (spellbooks: CharacterSpellbook[], spellChoices?: CharacterSpellChoice[]) => void
	/** Writes one of the three free-text fields, exactly as typed (slice 9d2). Absent leaves the textareas showing the stored text, read-only. */
	onEditText?: (field: CharacterTextField, text: string) => void
	/** Applies a finished rest in one write (slice 9b5). Absent leaves the header without the two rest buttons. */
	onRest?: (rest: RestFields) => void
	/** Reopens the creation wizard over this character (slice 8d1). Absent leaves the sheet without the button. */
	onEditCharacter?: () => void
	/** Opens the one-level walk (slice 8d3) with what the next level adds. Absent leaves the sheet without the button. */
	onLevelUp?: (gains: LevelGains) => void
	/** Writes the character with its top level removed (slice 8e). Absent leaves the sheet without the control. */
	onRemoveLevel?: (result: Character) => void
}): ReactNode {
	/* Sheet rebuild slice 2: plain client-side tab state, no URL routing (brief). */
	const [activeTab, setActiveTab] = useState<SheetTabId>('actions')
	/* D428: on a phone the bottom nav adds a Stats view in front of the tab panels. */
	const mobile = useMobileLayout()
	const [mobileView, setMobileView] = useState<'stats' | 'tabs'>('stats')
	/* D163: one drawer at a time, held here and nowhere else — opening another replaces this value. */
	const [drawer, setDrawer] = useState<DrawerContent | null>(null)
	/* Slice 9c3b: in memory only, like each button's own result — never written to Character.play. */
	const [rollHistory, setRollHistory] = useState<RollHistoryEntry[]>([])
	const nextRollId = useRef(0)
	/* D165: UI state only — never saved, never in the URL; every roll that used it puts it back to Normal. */
	const [rollMode, setRollMode] = useState<RollMode>('normal')
	const toastRef = useRef<((report: RollReport) => void) | null>(null)
	const rollsSlot = useContext(RollsNavSlot)
	function recordRoll(report: RollReport): void {
		const entry = { ...report, id: nextRollId.current++ }
		setRollHistory((history) => addRollHistoryEntry(history, entry))
		toastRef.current?.(report)
	}
	/* D117: kept here, not in the HP card, so the number stays readable after a natural 20 ends the dying. */
	const [deathSaveRoll, setDeathSaveRoll] = useState<string | null>(null)
	function recordDeathSaveRoll(result: DeathSaveRollResult): void {
		const text = describeDeathSaveRoll(result)
		setDeathSaveRoll(text)
		recordRoll({ label: 'death save', text })
	}
	const [savingThrowClassData, setSavingThrowClassData] = useState<ClassSavingThrowProficiencies[] | null>(null)
	const [hitDiceClassData, setHitDiceClassData] = useState<ClassHitDie[] | null>(null)
	const [speciesTraitsData, setSpeciesTraitsData] = useState<SpeciesTraitsData[] | null>(null)
	const [feats, setFeats] = useState<FeatEffectEntry[] | null>(null)
	const [featTextEntries, setFeatTextEntries] = useState<FeatTextEntry[] | null>(null)
	const [resolverData, setResolverData] = useState<ResolverData | null>(null)
	const [spellcastingAbilityData, setSpellcastingAbilityData] = useState<ClassSpellcastingAbility[] | null>(null)
	const [spellSlotsClassData, setSpellSlotsClassData] = useState<ClassSpellSlotsData[] | null>(null)
	/** Slice 8e2: computeSpellCounts' own class data (known/prepared allowances), loaded the same way spellSlotsClassData is. */
	const [spellCountClassData, setSpellCountClassData] = useState<ClassSpellCountData[] | null>(null)
	const [spellDetails, setSpellDetails] = useState<SpellDetail[] | null>(null)
	/** Slice 9b2: classes.json's own top-level array, raw — the shape computeCharacterResources' `parsedClasses` wants, unlike the transformed savingThrowClassData/hitDiceClassData above. loadDataFile caches the fetch (D39), so this is free. */
	const [resourceClassData, setResourceClassData] = useState<unknown>(null)
	const [loadError, setLoadError] = useState<string | null>(null)
	/** The item list backing the inventory section — its own load (large file, D43-style error state) so it never blocks the rest of the sheet. Null until it resolves. */
	const [loadedItemRefs, setItemRefs] = useState<ItemRef[] | null>(null)
	const itemRefs = useMemo(() => loadedItemRefs && itemRefsFor({ classes: character.classes }, loadedItemRefs), [loadedItemRefs, character.classes])
	const [itemRefsError, setItemRefsError] = useState<string | null>(null)
	/** Shared `{#itemEntry}` description templates. Starts empty rather than null: an item description is inside a collapsed <details>, and until this resolves an unresolved reference just shows the D43 note (itemEntryResolver.ts) — it is never a blocking dependency. */
	const [itemEntryTemplates, setItemEntryTemplates] = useState<ItemEntryTemplate[]>([])
	const [combatActions, setCombatActions] = useState<CombatAction[]>([])
	const [conditionRules, setConditionRules] = useState<ConditionRule[] | null>(null)
	const [ruleTexts, setRuleTexts] = useState<RuleTexts | null>(null)

	/** One entry per class carrying a subclass — resolved and fetched separately from the main load (it depends on `character`, not just static data), starts empty rather than blocking the rest of the sheet on the D46-style subclass source resolution (sheetData.ts). */
	const [subclassSpellInfo, setSubclassSpellInfo] = useState<
		{ subclassName: string; className: string; classSource: string; alwaysPrepared: AlwaysPreparedSpell[]; ability: AbilityAbbreviation | null }[]
	>([])
	/** D192: class-record always-prepared grants, one group per class. */
	const [classSpellInfo, setClassSpellInfo] = useState<{ className: string; spells: AlwaysPreparedSpell[] }[]>([])
	/** Fixed feat-granted spells (d5a) — depends on the character's feats (featInstances, D156), fetched separately from the main load same as subclassSpellInfo. */
	const [featSpells, setFeatSpells] = useState<FeatGrantedSpell[]>([])
	/** The CLASS's own optionalfeatureProgression picks (step 6a slice 2) — Metamagic, Eldritch Invocations. Depends on `character`, fetched separately same as featSpells. */
	const [classOptionalFeatures, setClassOptionalFeatures] = useState<ChosenClassOptionalFeatureGroup[]>([])
	/**
	 * EVERY chosen optional-feature option, class-level and subclass-level alike,
	 * plus the class fighting style — the actions table's third source.
	 * Deliberately not derived from classOptionalFeatures
	 * above: that one is scoped to the CLASS's own progressions, so a Battle
	 * Master's maneuvers and an Arcane Archer's shots are absent from it.
	 */
	const [chosenOptionalFeatures, setChosenOptionalFeatures] = useState<OptionalFeatureOption[]>([])
	/** Multiclass only: which held class (or subclass) offers each stored featureType, for the labels of chosen options. */
	const [optionOwners, setOptionOwners] = useState<OptionOwner[]>([])
	/** R14c1 (D218): invocations granted by custom items right now — the Features tab's "From items" group, and extra actions/resources rows. */
	const [itemInvocations, setItemInvocations] = useState<ItemInvocationOption[]>([])
	/** Spells granted BY those picks (step 6a final slice) — separate from the option text above, which classOptionalFeatures already renders. */
	const [optionalFeatureSpells, setOptionalFeatureSpells] = useState<OptionalFeatureGrantedSpell[]>([])
	/** Species-granted spells plus the notes for the deferred cantrip-choice entries (race slice). Depends on `character.species`, fetched separately same as featSpells. */
	const [raceSpells, setRaceSpells] = useState<RaceSpellGrants>({ spells: [], notes: [] })
	/** Senses granted by a chosen optional feature or a chosen feat (step 6a, final piece — closes 6a). Depends on `character`, fetched separately same as featSpells/optionalFeatureSpells above. */
	const [grantedSenses, setGrantedSenses] = useState<GrantedSense[]>([])
	/** The D21 class-feature choices (Divine Order, Primal Order, Elemental Fury) joined to their chosen option's text. Depends on `character`, fetched separately same as the effects above. */
	const [classFeatureChoices, setClassFeatureChoices] = useState<ChosenClassFeatureChoice[]>([])
	/** The full class/subclass feature list (D87), its own fetch (classes.json + the resolver files); starts empty and stays empty on failure, same D43 rule as the effects above. */
	const [grantedFeatures, setGrantedFeatures] = useState<GrantedFeature[]>([])
	const [grantedFeaturesError, setGrantedFeaturesError] = useState<string | null>(null)
	/** The species' own traits (slice 8a) — the third name source the max-HP bonus table matches against, beside the D87 features and the taken feats, and the Species Traits group (D184). Empty on failure: a missing name only means a bonus is not applied, which computeMaxHitPoints' breakdown shows by omission; the group states the failure (D43). */
	const [loadedSpeciesTraits, setSpeciesTraits] = useState<SpeciesTrait[]>([])
	const [speciesTraitsError, setSpeciesTraitsError] = useState<string | null>(null)
	/** Set once the first fetch of each settles (failure included). Until then the max HP and the resource list are incomplete, so a rest must not read them. */
	const [grantedFeaturesSettled, setGrantedFeaturesSettled] = useState(false)
	const [speciesTraitsSettled, setSpeciesTraitsSettled] = useState(false)
	/** The Find Familiar beast pool (step 6b slice 2). Fetched only for a character that actually has the spell — see the effect below. */
	const [beasts, setBeasts] = useState<Beast[]>([])
	/** Which alternative Armour Class formulas the character is eligible for (step 7 slice b). Depends on `character` and on whether Mage Armor is in the spell list, fetched separately same as the effects above. */
	const [acFormulaKeys, setAcFormulaKeys] = useState<AcFormulaKey[]>([])
	const [acFormulaKeysError, setAcFormulaKeysError] = useState<string | null>(null)
	/** Weapon proficiency grants, the Monk's Martial Arts die and the feature names carrying an attack count (step 7 slice c). Depends on `character`, fetched separately same as the effects above. */
	const [weaponAttackData, setWeaponAttackData] = useState<WeaponAttackData | null>(null)
	const [weaponAttackDataError, setWeaponAttackDataError] = useState<string | null>(null)
	/** The species, feat and D70 feature damage responses (step 7 slice f). The item half needs only itemRefs, which the inventory section already holds. */
	const [damageResponseData, setDamageResponseData] = useState<DamageResponseData | null>(null)
	const [damageResponseDataError, setDamageResponseDataError] = useState<string | null>(null)

	/*
	 * D43: each per-`character` effect above starts empty and stays empty when its
	 * fetch fails, which on its own is indistinguishable from "this character has
	 * none". One error state per effect, rendered by the section that effect feeds,
	 * so an incomplete sheet never reads as a complete one.
	 */
	const [subclassSpellsError, setSubclassSpellsError] = useState<string | null>(null)
	const [featSpellsError, setFeatSpellsError] = useState<string | null>(null)
	const [optionalFeatureSpellsError, setOptionalFeatureSpellsError] = useState<string | null>(null)
	const [raceSpellsError, setRaceSpellsError] = useState<string | null>(null)
	const [grantedSensesError, setGrantedSensesError] = useState<string | null>(null)
	const [classOptionalFeaturesError, setClassOptionalFeaturesError] = useState<string | null>(null)
	const [classFeatureChoicesError, setClassFeatureChoicesError] = useState<string | null>(null)
	/** Same rule as the six above, for the one load that was still swallowing: without it a failed beasts.json fetch removed the whole Familiar section (docs/REPORT.md). */
	const [beastsError, setBeastsError] = useState<string | null>(null)
	const build = useCharacterBuild(character)
	const load = useSheetLoads()
	/* Which character object each granted-spell load last settled for. Until all four match the one on screen, the spell list may be short a grant, and the concentration guard below must not act on it. */
	const [spellGrantsSettledFor, setSpellGrantsSettledFor] = useState<Record<'subclass' | 'feat' | 'optionalFeature' | 'race', Character | null>>({
		subclass: null,
		feat: null,
		optionalFeature: null,
		race: null,
	})
	function spellGrantsSettled(grant: keyof typeof spellGrantsSettledFor, settledFor: Character): void {
		setSpellGrantsSettledFor((previous) => ({ ...previous, [grant]: settledFor }))
	}

	useEffect(() => {
		let cancelled = false
		Promise.all([
			loadSavingThrowClassData(),
			loadHitDiceClassData(),
			loadSpeciesTraitsData(),
			loadFeatEffectEntries(),
			loadFeatTextEntries(),
			loadResolverData(),
			loadSpellcastingAbilityClassData(),
			loadSpellSlotsClassData(),
			loadSpellCountClassData(),
			loadSpellDetails(),
			loadDataFile('data/classes.json'),
		])
			.then(([classData, hitDiceData, speciesData, featData, featTexts, resolver, spellcastingData, spellSlotsData, spellCountData, spellDetailData, rawClassesData]) => {
				if (cancelled) return
				setSavingThrowClassData(classData)
				setHitDiceClassData(hitDiceData)
				setSpeciesTraitsData(speciesData)
				setFeats(featData)
				setFeatTextEntries(featTexts)
				setResolverData(resolver)
				setSpellcastingAbilityData(spellcastingData)
				setSpellSlotsClassData(spellSlotsData)
				setSpellCountClassData(spellCountData)
				setSpellDetails(spellDetailData)
				setResourceClassData(rawClassesData)
			})
			.catch((error: unknown) => {
				if (cancelled) return
				setLoadError(messageOf(error))
			})
		return () => {
			cancelled = true
		}
	}, [])

	/* D422: the ref stops a refused write from retrying on every render; a successful one yields a new character with nothing missing. */
	const spellbookFillTriedFor = useRef<Character | null>(null)
	useEffect(() => {
		if (!spellDetails || !onEditSpellbooks || spellbookFillTriedFor.current === character) return
		spellbookFillTriedFor.current = character
		const filled = spellbookFill(
			character.spellbooks,
			character.spellChoices,
			(spell) => findSpellDetail(spellDetails, spell.name, spell.source)?.level ?? null,
			character.subclassSpellChoices,
			character.classes,
		)
		if (filled) onEditSpellbooks(filled)
	}, [character, spellDetails, onEditSpellbooks])
	/** D487: the last damage taken while concentrating; one use only, never stored. */
	const [concentrationHit, setConcentrationHit] = useState<{ characterId: string; spell: string; source: string | undefined; damage: number; dropped: boolean } | null>(null)
	const [dismissedSavantNotices, setDismissedSavantNotices] = useState(() => loadSettings().dismissedSavantNotices)

	useEffect(() => {
		let cancelled = false
		loadItemRefs()
			.then((refs) => {
				if (cancelled) return
				setItemRefs(refs)
				setItemRefsError(null)
			})
			.catch((error: unknown) => {
				if (cancelled) return
				setItemRefs([])
				setItemRefsError(messageOf(error))
			})
		return () => {
			cancelled = true
		}
	}, [])

	useEffect(() => {
		let cancelled = false
		// Best-effort: a failed load leaves the array empty, so a {#itemEntry}
		// reference shows itemEntryResolver's D43 note rather than raw braces.
		loadItemEntryTemplates()
			.then((templates) => {
				if (!cancelled) setItemEntryTemplates(templates)
			})
			.catch(() => {})
		return () => {
			cancelled = true
		}
	}, [])

	useEffect(() => {
		let cancelled = false
		// Best-effort like the templates above: without the file the groups just lack their Actions in Combat line.
		loadCombatActions()
			.then((actions) => {
				if (!cancelled) setCombatActions(actions)
			})
			.catch(() => {})
		return () => {
			cancelled = true
		}
	}, [])

	useEffect(() => {
		let cancelled = false
		// Best-effort: without the file the drawers open with "Loading…" where the rule text would be.
		loadConditionRules()
			.then((rules) => {
				if (!cancelled) setConditionRules(rules)
			})
			.catch(() => {})
		loadRuleTexts()
			.then((texts) => {
				if (!cancelled) setRuleTexts(texts)
			})
			.catch(() => {})
		return () => {
			cancelled = true
		}
	}, [])

	useEffect(
		() =>
			load(
				loadClassAndSubclassSpellInfo(build, spellSlotsClassData),
				({ classInfos, subclassInfos: infos }) => {
					setClassSpellInfo(classInfos)
					setSubclassSpellInfo(infos)
					setSubclassSpellsError(null)
					// The run before the slot tables arrive has no rank-keyed patron grants yet; only the re-run after them is the full list.
					if (spellSlotsClassData !== null) spellGrantsSettled('subclass', build)
				},
				(error) => {
					setClassSpellInfo([])
					setSubclassSpellInfo([])
					setSubclassSpellsError(messageOf(error))
					spellGrantsSettled('subclass', build)
				},
			),
		[build, spellSlotsClassData],
	)

	useEffect(
		() =>
			load(
				loadFeatGrantedSpells(build),
				(spells) => {
					setFeatSpells(spells)
					setFeatSpellsError(null)
					spellGrantsSettled('feat', build)
				},
				(error) => {
					setFeatSpells([])
					setFeatSpellsError(messageOf(error))
					spellGrantsSettled('feat', build)
				},
			),
		[build],
	)

	useEffect(
		() =>
			load(
				loadChosenClassOptionalFeatures(build.classes, build.optionalFeatureChoices ?? []),
				(groups) => {
					setClassOptionalFeatures(groups)
					setClassOptionalFeaturesError(null)
				},
				(error) => {
					setClassOptionalFeatures([])
					setClassOptionalFeaturesError(messageOf(error))
				},
			),
		[build],
	)

	useEffect(() => {
		if (build.classes.length < 2) {
			// The same empty array, so a single-class sheet is not drawn once more for nothing (D514).
			setOptionOwners((owners) => (owners.length === 0 ? owners : []))
			return
		}
		return load(loadOptionOwners(build.classes), setOptionOwners, () => setOptionOwners([]))
	}, [build])

	useEffect(
		() =>
			// D43: an empty result on failure, same as the granted-feature source the
			// actions table already has — a missing row never claims the feature is passive.
			load(
				Promise.all([loadChosenOptionalFeatureOptions(build.optionalFeatureChoices ?? [], build.fightingStyles), loadGrantedOptions(build)]),
				([options, fromItems]) => {
					setChosenOptionalFeatures(options)
					setItemInvocations(fromItems)
				},
				() => {
					setChosenOptionalFeatures([])
					setItemInvocations([])
				},
			),
		[build],
	)

	useEffect(
		() =>
			load(
				loadOptionalFeatureGrantedSpells(build),
				(spells) => {
					setOptionalFeatureSpells(spells)
					setOptionalFeatureSpellsError(null)
					spellGrantsSettled('optionalFeature', build)
				},
				(error) => {
					setOptionalFeatureSpells([])
					setOptionalFeatureSpellsError(messageOf(error))
					spellGrantsSettled('optionalFeature', build)
				},
			),
		[build],
	)

	useEffect(
		() =>
			load(
				loadRaceSpells(build),
				(grants) => {
					setRaceSpells(grants)
					setRaceSpellsError(null)
					spellGrantsSettled('race', build)
				},
				(error) => {
					setRaceSpells({ spells: [], notes: [] })
					setRaceSpellsError(messageOf(error))
					spellGrantsSettled('race', build)
				},
			),
		[build],
	)

	useEffect(
		() =>
			load(
				loadGrantedSenses(build),
				(senses) => {
					setGrantedSenses(senses)
					setGrantedSensesError(null)
				},
				(error) => {
					setGrantedSenses([])
					setGrantedSensesError(messageOf(error))
				},
			),
		[build],
	)

	useEffect(
		() =>
			load(
				loadChosenClassFeatureChoices(build),
				(choices) => {
					setClassFeatureChoices(choices)
					setClassFeatureChoicesError(null)
				},
				(error) => {
					setClassFeatureChoices([])
					setClassFeatureChoicesError(messageOf(error))
				},
			),
		[build],
	)

	useEffect(
		() =>
			load(
				loadGrantedClassFeatures(build),
				(features) => {
					setGrantedFeatures(features)
					setGrantedFeaturesError(null)
					setGrantedFeaturesSettled(true)
				},
				(error) => {
					setGrantedFeatures([])
					setGrantedFeaturesError(messageOf(error))
					setGrantedFeaturesSettled(true)
				},
			),
		[build],
	)

	useEffect(
		() =>
			load(
				loadSpeciesTraits(build),
				(traits) => {
					setSpeciesTraits(traits)
					setSpeciesTraitsError(null)
					setSpeciesTraitsSettled(true)
				},
				(error) => {
					setSpeciesTraits([])
					setSpeciesTraitsError(messageOf(error))
					setSpeciesTraitsSettled(true)
				},
			),
		[build],
	)

	/*
	 * The character's whole spell list, however each spell was come by. Computed
	 * here rather than further down because the Find Familiar section keys off
	 * it: a spell reaching the character through a subclass, a feat or an
	 * invocation counts exactly as much as a player pick.
	 */
	const { bookWizard, wizardBookPicks, classGrantInfo } = wizardBookGrants(character, classSpellInfo, spellDetails)
	// D426: Savant spells left unprepared by D424 are named once above the spell list.
	const unpreparedSavant = bookWizard
		? unpreparedSavantSpells(
				savantSpellsOf(character.subclassSpellChoices, bookWizard.className, bookWizard.classSource, bookWizard.subclass),
				character.spellChoices?.find((choice) => choice.className === bookWizard.className && choice.classSource === bookWizard.classSource)?.spells ?? [],
				[...wizardBookPicks.mastery, ...wizardBookPicks.signature, ...(classSpellInfo.find((info) => info.className === bookWizard.className)?.spells ?? [])],
			)
		: []
	const combinedSpells = combineSpellEntries(
		character.spellChoices ?? [],
		subclassSpellInfo.map((info) => ({ subclassName: info.subclassName, className: info.className, classSource: info.classSource, spells: info.alwaysPrepared })),
		featSpells,
		optionalFeatureSpells,
		raceSpells.spells,
		classGrantInfo,
	)
	const knowsFindFamiliar = hasFindFamiliar(combinedSpells)
	const knowsMageArmor = hasMageArmor(combinedSpells)
	const storedWildShapeForms = character.wildShapeForms ?? []
	const wildShapeAccess = wildShapeLimitsFor(character.classes)
	const needsBeasts = knowsFindFamiliar || storedWildShapeForms.length > 0 || wildShapeAccess !== null

	// beasts.json is 80 KB, so a character with no Find Familiar, no Wild Shape
	// and no stored form never fetches it.
	useEffect(() => {
		if (!needsBeasts) {
			setBeastsError(null)
			return
		}
		let cancelled = false
		loadBeasts()
			.then((loaded) => {
				if (cancelled) return
				setBeasts(loaded)
				setBeastsError(null)
			})
			.catch((error: unknown) => {
				if (cancelled) return
				setBeasts([])
				setBeastsError(messageOf(error))
			})
		return () => {
			cancelled = true
		}
	}, [needsBeasts])

	useEffect(
		() =>
			load(
				loadAcFormulaKeys(build, knowsMageArmor),
				(keys) => {
					setAcFormulaKeys(keys)
					setAcFormulaKeysError(null)
				},
				(error) => {
					setAcFormulaKeys([])
					setAcFormulaKeysError(messageOf(error))
				},
			),
		[build, knowsMageArmor],
	)

	useEffect(
		() =>
			load(
				loadWeaponAttackData(build),
				(data) => {
					setWeaponAttackData(data)
					setWeaponAttackDataError(null)
				},
				(error) => {
					// D43: no grants means "proficient with nothing", which is a real state — the error line is what keeps it from reading as one.
					setWeaponAttackData({ grants: [], martialArtsDie: null, unarmoredMovement: null, featureNames: [], proficiencies: { armor: [], weapons: [], tools: [], languages: [] }, bardicDie: null })
					setWeaponAttackDataError(messageOf(error))
				},
			),
		[build],
	)

	useEffect(
		() =>
			load(
				loadDamageResponseData(build),
				(data) => {
					setDamageResponseData(data)
					setDamageResponseDataError(null)
				},
				(error) => {
					// D43: empty grants is indistinguishable from "this character has none" — the error line is what keeps it from reading as one.
					setDamageResponseData({ speciesGrants: [], featGrants: [], featureGrants: [] })
					setDamageResponseDataError(messageOf(error))
				},
			),
		[build],
	)

	if (loadError) {
		return (
			<article className="sheet">
				<p className="error">Could not load the data this sheet needs: {loadError}</p>
			</article>
		)
	}

	if (
		!savingThrowClassData ||
		!hitDiceClassData ||
		!speciesTraitsData ||
		!feats ||
		!featTextEntries ||
		!resolverData ||
		!spellcastingAbilityData ||
		!spellSlotsClassData ||
		!spellCountClassData ||
		!spellDetails ||
		!resourceClassData
	) {
		return (
			<article className="sheet">
				<p>Loading…</p>
			</article>
		)
	}

	/* D221: attuned items' ability-score changes reach every value built on a score; the wizard and feat prerequisites stay on base scores. */
	const itemAbilityGrants = buildItemAbilityGrants(character.inventory ?? [], itemRefs ?? [])
	const abilityScores = computeAbilityScores(character, feats, itemAbilityGrants)
	const baseAbilityScores = computeAbilityScores(character, feats)
	/* Step 7 slice h: a worn magic item's flat bonuses, gated on attunement, each landing on the value that owns it. */
	const itemFlatBonusGrants = buildItemFlatBonusGrants(character.inventory ?? [], itemRefs ?? [])
	const itemFlatBonuses = flatBonusesByTarget(itemFlatBonusGrants, totalCharacterLevel(character.classes))
	const proficiencyBonusResult = computeProficiencyBonus(character.classes)
	/* The proficiency bonus item bonus is a note only — itemFlatBonuses.ts says why the number is left alone. Every amount is 0, so the total does not move. */
	const proficiencyBonus =
		proficiencyBonusResult.status === 'known' && itemFlatBonuses.proficiencyBonus.length > 0
			? { ...proficiencyBonusResult, breakdown: [...proficiencyBonusResult.breakdown, ...itemFlatBonuses.proficiencyBonus] }
			: proficiencyBonusResult
	/* R14b (D217): the list-shaped grants of a custom item — proficiencies and condition immunity / save advantage, gated on attunement like every item effect. */
	const itemProficiencyGrants = buildItemProficiencyGrants(character.inventory ?? [], itemRefs ?? [])
	const featureConditionGrants = buildFeatureConditionGrants(weaponAttackData?.featureNames ?? [])
	const conditionImmunities = characterConditionImmunities(character, itemRefs ?? [], feats, weaponAttackData?.featureNames ?? [])
	const conditionalConditionImmunities = featureConditionGrants.filter((grant) => grant.onlyWhile !== undefined)
	const savingThrows = computeSavingThrows(character, savingThrowClassData, feats, itemFlatBonuses.savingThrow, itemFlatBonuses.savingThrowFor, itemProficiencyGrants, itemAbilityGrants)
	const startingClass = firstClass(character)
	const startingClasses = startingClass ? [startingClass] : []
	const initiative = computeInitiative(character, feats, [...itemFlatBonuses.abilityCheck, ...itemFlatBonuses.initiative], itemAbilityGrants)
	const skills = computeSkills(character, feats, itemFlatBonuses.abilityCheck, itemFlatBonuses.skillFor, itemProficiencyGrants, itemAbilityGrants)
	const passivePerception = computePassivePerception(character, feats, itemFlatBonuses.abilityCheck, itemFlatBonuses.skillFor, itemFlatBonuses.passiveFor.perception, itemProficiencyGrants, itemAbilityGrants)
	const passiveInvestigation = computePassiveInvestigation(character, feats, itemFlatBonuses.abilityCheck, itemFlatBonuses.skillFor, itemFlatBonuses.passiveFor.investigation, itemProficiencyGrants, itemAbilityGrants)
	const passiveInsight = computePassiveInsight(character, feats, itemFlatBonuses.abilityCheck, itemFlatBonuses.skillFor, itemFlatBonuses.passiveFor.insight, itemProficiencyGrants, itemAbilityGrants)
	/* Step 7 slice b: what the character has in use. itemRefs is null only while the item list is still loading — the AC section says so rather than reporting an unarmoured number it would then have to correct. */
	// After a failed load the training is not known, so nothing is withheld.
	const armourTraining = weaponAttackDataError === null ? weaponAttackData?.proficiencies.armor.map((entry) => entry.key) : undefined
	const equippedGear = buildEquippedGear(character.inventory ?? [], itemRefs ?? [], armourTraining)
	const armourClass = computeArmourClass(character, gearInArmorModel(character, equippedGear), acFormulaKeys, feats, itemFlatBonuses.armourClass, itemAbilityGrants)
	const shownSkills = withArmourStealthNote(skills, armourClass.status === 'known' ? armourClass.value.stealthDisadvantage : [])
	/* Step 7 slice e2b: an item's own speed adjustment arrives through the same `adjustments` parameter slice b's heavy-armour penalty does. */
	const speed = computeSpeed(character, speciesTraitsData, [
		/* D486, Arcane Armor: "If the armor normally has a Strength requirement, the Arcane Armor lacks this requirement for you." */
		...(activeArmorModel(character, equippedGear) ? [] : armourPenaltyAfterItems(armourSpeedPenalty(character, equippedGear.armour, feats, itemAbilityGrants), character.inventory ?? [], itemRefs ?? [])),
		...armorModelSpeed(character, equippedGear),
		/* A4: class features and the Speedy feat, gated on the same worn gear the AC formulas read. */
		...featureSpeedAdjustments(
			[...(weaponAttackData?.featureNames ?? []), ...characterFeats(character, feats).map((choice) => choice.name)],
			weaponAttackData?.unarmoredMovement ?? null,
			equippedGear.armour,
			equippedGear.shield,
			equippedGear.incompleteArmour,
		),
		...buildItemSpeedAdjustments(character.inventory ?? [], itemRefs ?? []),
	], [
		...buildItemSpeedModeGrants(character.inventory ?? [], itemRefs ?? []),
		...featureSpeedModes([...(weaponAttackData?.featureNames ?? []), ...characterFeats(character, feats).map((choice) => choice.name), ...heldInvocations(character).map((pick) => pick.name)]),
	], { conditions: character.play?.conditions ?? [], exhaustion: character.play?.exhaustion ?? 0 }, buildItemSpeedMinimums(character.inventory ?? [], itemRefs ?? []), equippedGear.armour && equippedGear.armour.category !== 'light' ? equippedGear.armour.name : null)
	/* Step 7 slice c: only the weapons in hand become attack lines; everything else stays in the inventory. */
	const heldWeapons = buildHeldWeapons(character.inventory ?? [], itemRefs ?? [])
	const pactInvocations = pactWeaponInvocations(character)
	const modelWeapon = armorModelWeapon(character, equippedGear)
	const featureValueInputs: FeatureValueInputs = {
		modifiers: Object.fromEntries(ABILITIES.flatMap((ability) => (abilityScores[ability].status === 'known' ? [[ability, abilityScores[ability].value.modifier]] : []))),
		martialArtsDie: weaponAttackData?.martialArtsDie ?? null,
		bardicDie: weaponAttackData?.bardicDie ?? null,
	}
	const featureValueOf = (feature: GrantedFeature) => featureValue(feature, character.classes, featureValueInputs)
	const attacksPerAction = computeAttacksPerAction(
		weaponAttackData?.featureNames ?? [],
		heldInvocations(character).map((pick) => pick.name),
	)
	/* Step 7 slice d: the limit needs the character's own levels only, so it is not waiting on any fetch. */
	const attunementLimit = computeAttunementLimit(character)
	/* Step 7 slice f: every source in one list. Items are gated on attunement inside buildItemGrants; species/feats/features arrive from the effect above. */
	const damageTypeChoices = damageTypeChoicesFor(character.classes)
	const damageResponses = computeDamageResponses([
		...buildItemGrants(character.inventory ?? [], itemRefs ?? []),
		...(damageResponseData?.speciesGrants ?? []),
		...(damageResponseData?.featGrants ?? []),
		...(damageResponseData?.featureGrants ?? []),
	])

	/** The Finesse pick lives on the inventory row (storage/character.ts), so switching it is an ordinary inventory edit. Keyed by ROW, not by item: two Longswords with different bonuses are two attack lines (slice e). */
	function chooseAttackAbility(key: string, ability: WeaponAttackAbility): void {
		if (!onEditInventory) return
		onEditInventory((character.inventory ?? []).map((item, index) => (heldWeaponKey(item, index) === key ? { ...item, attackAbility: ability } : item)))
	}
	/** Goes through the same onEditInventory as every quantity change in the Inventář tab (slice 7a-1), so the two tabs read one number. */
	function spendAmmoEntry(entry: AmmoEntry): void {
		if (!onEditInventory) return
		onEditInventory(spendAmmo(character.inventory ?? [], entry))
	}
	const size = computeSize(character, speciesTraitsData)
	// Darkvision is the one granted sense that reconciles with the species value (D40/D53) rather than
	// standing alone in the Senses section below — split out here, before combineSenseEntries sees the rest.
	const darkvisionGrants: GrantedDarkvision[] = [
		...grantedSenses.filter((sense) => sense.senseType.toLowerCase() === 'darkvision').map((sense) => ({ range: sense.range, origin: sense.origin, name: sense.name, ...(sense.additive ? { additive: sense.additive } : {}) })),
		/* Step 7 slice e2b: an item's darkvision is another candidate for the same reconciliation, never an addition to it. */
		...buildItemDarkvisionGrants(character.inventory ?? [], itemRefs ?? []),
	]
	const darkvision = computeDarkvision(character, speciesTraitsData, darkvisionGrants)
	const hitDice = computeHitDicePool(character.classes, hitDiceClassData)
	const chosenFeats = characterFeats(character, feats)
	const hasEnergyBoon = chosenFeats.some(isEnergyBoon)
	const energyResistances = character.play?.energyResistances ?? []
	const notChosen = [
		...damageTypeChoices.map(({ feature }) => feature).filter((feature) => character.play?.damageTypeChoices?.[feature] === undefined),
		...(hasEnergyBoon && energyResistances.length < ENERGY_BOON_COUNT ? [ENERGY_BOON] : []),
	]
	// D186: a trait whose text starts at a character level is absent below it, on every tab.
	const speciesTraits = speciesTraitsAtLevel(loadedSpeciesTraits, totalCharacterLevel(character.classes))
	/* Slice 8a: every feature name the character has, from the three sources that can carry a max-HP bonus. computeMaxHitPoints reads only the names its table knows, so no filtering is needed here. */
	const maxHitPoints = computeMaxHitPoints(
		character,
		hitDiceClassData,
		[...grantedFeatures.map((feature) => feature.name), ...chosenFeats.map((choice) => choice.name), ...speciesTraits.map((trait) => trait.name)],
		feats,
		itemFlatBonuses.maxHitPoints,
		itemAbilityGrants,
	)

	const spellcasting = computeSpellcasting(character, spellcastingAbilityData, feats, itemFlatBonuses.spellAttack, itemFlatBonuses.spellSaveDc, itemAbilityGrants)
	const spellcastingEntries = spellcasting.status === 'known' ? spellcasting.value : []
	const spellSlots = computeSpellSlots(character, spellSlotsClassData)
	const spellSlotsEntries = spellSlots.status === 'known' ? spellSlots.value : []
	const spellCounts = computeSpellCounts(character, spellCountClassData)
	const spellCountEntries = spellCounts.status === 'known' ? spellCounts.value : []
	/* Slice 8e2 (D106), per class since D325: what each class's picks store against what that class alone allows. Only CHOSEN spells count (D104). */
	const multiclassed = isMulticlass(character.classes)
	const editBlockedReason = editCharacterBlockedReason(character)
	const spellLimits = classSpellLimits(character, spellSlotsClassData, spellCountClassData, combinedSpells, spellDetails)
	const featSpellcasting = computeFeatSpellcasting(character, featSpells, feats, itemFlatBonuses.spellAttack, itemFlatBonuses.spellSaveDc, itemAbilityGrants)
	const featSpellcastingEntries = featSpellcasting.status === 'known' ? featSpellcasting.value : []
	const speciesSpellcasting = computeSpeciesSpellcasting(character, raceSpells.spells, feats, itemFlatBonuses.spellAttack, itemFlatBonuses.spellSaveDc, itemAbilityGrants)
	const speciesSpellcastingEntries = speciesSpellcasting.status === 'known' ? speciesSpellcasting.value : []
	// D371: a subclass's own ability counts only for a class with no spellcasting of its own (Steel Hawk, Warrior of Shadow).
	const subclassSpellcastingEntries = subclassSpellInfo.flatMap((info) => {
		if (info.ability === null || spellcastingEntries.some((e) => e.className === info.className && e.classSource === info.classSource)) return []
		const ability = ABILITIES.find((a) => ABILITY_ABBREVIATIONS[a] === info.ability)!
		const own = computeAbilitySpellcasting(character, ability, feats, itemFlatBonuses.spellAttack, itemFlatBonuses.spellSaveDc, itemAbilityGrants)
		return own.status === 'known' ? [{ className: info.className, classSource: info.classSource, ...own.value }] : []
	})
	/* R14c2 (D219): a custom item's spells stand beside the combined list, never merged into it — own rows, own numbers, own counters. */
	const itemSpells = buildItemSpells(itemSpellGrants(character.inventory), spellDetails, (ability) => {
		const own = computeAbilitySpellcasting(character, ability, feats, itemFlatBonuses.spellAttack, itemFlatBonuses.spellSaveDc, itemAbilityGrants)
		return own.status === 'known' ? toCaster(own.value) : { reason: own.reason }
	})
	const invocations = heldInvocations(character)
	const agonizingBlast = hasAgonizingBlast(invocations)
	const affinityType = chosenDamageType('Elemental Affinity', character.play?.damageTypeChoices)
	const sorcererModifier = spellcastingEntries.find((entry) => entry.className === 'Sorcerer')?.abilityModifier
	const affinity = affinityType !== null && sorcererModifier !== undefined ? { damageType: affinityType, modifier: sorcererModifier } : null
	const itemAttackNotes = itemAttackAdvantageNotes(character.inventory ?? [], itemRefs ?? [])
	const riders = spellRiders(grantedFeatures, spellcastingEntries, affinity, {
		feats: chosenFeats,
		invocations,
		warlockLevel: character.classes.find((c) => c.className === 'Warlock')?.level ?? 0,
		attackNotes: itemAttackNotes,
	})
	const actionRange = (entry: SheetSpellEntry, detail: SpellDetail) =>
		riderRange(entry, detail, casterFor(entry, spellcastingEntries, featSpellcastingEntries, speciesSpellcastingEntries, null, subclassSpellcastingEntries), riders, totalCharacterLevel(character.classes))
	const soulTrinketMax = maxSoulTrinkets(character.classes)
	const soulTrinkets = heldSoulTrinkets(character.play?.soulTrinkets, character.classes)
	const saveAdvantageList = saveAdvantagesOf(character, itemRefs ?? [], feats)
	const saveAdvantages = saveAdvantageList.map(({ line }) => line)
	/* Sheet rebuild slice 4: the SAME combined spell list the Kouzla tab shows, filtered to the spells that carry an attack roll or a save — never re-derived from the grants. */
	const castableNames = [...combinedSpells, ...itemSpells.map((spell) => spell.entry)].map((entry) => entry.name)
	const slotMaximaResult = characterSpellSlotMaxima(character, spellSlotsClassData)
	const slotMaxima = slotMaximaResult.status === 'known' ? slotMaximaResult.value : { ...spellSlotMaxima([]), pactSlotLevel: 0, casterLevel: null, ordinaryBreakdown: [] }
	const riderCaster = {
		foeSlayer: riders.foeSlayer,
		// Unknown slots hide nothing.
		maxSlot: slotMaximaResult.status === 'unknown' ? 9 : Math.max(slotMaxima.pactSlotLevel, slotMaxima.ordinary.findLastIndex((count) => count > 0) + 1, ...itemSpells.map((spell) => spell.castLevel)),
	}
	const castRiders = weaponSpellRiders(castableNames, riderCaster)
	// Before the reminder of spells: what an attuned item gives holds all the time.
	const itemRiders = itemAttackNotes.map((note) => ({ note, applies: () => true }))
	const featureRiders = attackRiders(character, grantedFeatures, featureValueInputs)
	const spellActions = spellActionRows(
		combinedSpells,
		spellDetails,
		totalCharacterLevel(character.classes),
		spellcastingEntries,
		featSpellcastingEntries,
		speciesSpellcastingEntries,
		itemSpellActionRows(itemSpells, totalCharacterLevel(character.classes), agonizingBlast, affinity, itemAttackNotes),
		subclassSpellcastingEntries,
		agonizingBlast,
		(entry, detail) => [...riderNotes(entry, detail, riders, detail.level > 0 && (entry.chosen || entry.subclassOrigins.length > 0) ? detail.level : null), ...actionRange(entry, detail).notes],
		(entry, detail) => actionRange(entry, detail).range,
	).map((row) => withSpellRiders(row, castRiders))
	const weaponSpellSources: WeaponSpellSource[] = [
		...combinedSpells.flatMap((entry) => {
			const detail = entry.name === TRUE_STRIKE || entry.name === SHILLELAGH ? findSpellDetail(spellDetails, entry.name, entry.source) : undefined
			return detail ? [{ detail, caster: casterFor(entry, spellcastingEntries, featSpellcastingEntries, speciesSpellcastingEntries, null, subclassSpellcastingEntries), notes: riderNotes(entry, detail, riders, null) }] : []
		}),
		...itemSpells.flatMap(({ detail, caster }) => (detail ? [{ detail, caster }] : [])),
	]
	const trueStrikeLines = trueStrikeWeapons(heldWeapons, weaponAttackData?.grants ?? [], pactInvocations.improvedPactWeapon, weaponSpellSources, totalCharacterLevel(character.classes))
	const shillelaghLines = shillelaghWeapons(heldWeapons, weaponSpellSources, totalCharacterLevel(character.classes))
	const weaponAttacks = [...computeWeaponAttacks(character, [...(modelWeapon ? [modelWeapon] : []), ...subclassWeapons(character), ...heldWeapons, ...shillelaghLines, ...trueStrikeLines], weaponAttackData?.grants ?? [], feats, weaponAttackData?.martialArtsDie ?? null, {
		attack: itemFlatBonuses.weaponAttack,
		damage: itemFlatBonuses.weaponDamage,
	}, itemAbilityGrants, pactInvocations, buildBracersOfArcheryBonus(character.inventory ?? [], itemRefs ?? []), unarmedStrikeOptions(character, feats, weaponAttackData?.bardicDie ?? null, equippedGear), buildUnarmedItemBonus(character.inventory ?? [], itemRefs ?? []), equippedGear, [
		...featureRiders,
		...itemRiders,
		...castRiders,
	]), ...subclassSpellAttacks(character, weaponAttackData?.martialArtsDie ?? null, feats, itemFlatBonuses.spellAttack, itemAbilityGrants, [...itemRiders, ...castRiders])]
	/* Sheet rebuild slice 5: the D87 feature list, the character's feats and their chosen optional features, filtered to the ones D86 calls usable — the same records the Features tab shows, never a second resolution. */
	/*
	 * An option is the class's when the class's own progression resolved it (Class options) or it is the class-level fighting
	 * style, otherwise the subclass's (D88's split). With several classes optionOwners says which one offers the option (F-10).
	 */
	const singleClass = character.classes.length === 1 ? character.classes[0] : null
	const classOptionNames = new Set(classOptionalFeatures.flatMap((group) => group.options.map((option) => option.name.toLowerCase())))
	/* R14c1 (D44): an invocation both picked and granted by an item is one action row and one resource, under the pick. */
	const pickedOptionNames = new Set(chosenOptionalFeatures.map((option) => option.name.toLowerCase()))
	const itemOnlyInvocations = itemInvocations.filter(({ option }) => !pickedOptionNames.has(option.name.toLowerCase()))
	const actionOptions = [...chosenOptionalFeatures, ...itemOnlyInvocations.map(({ option }) => option)]
	function optionOrigin(option: OptionalFeatureOption): string | null {
		const fromItems = itemOnlyInvocations.find((entry) => entry.option.name === option.name)
		if (fromItems) return [...fromItems.itemNames, ...(fromItems.featNames ?? [])].join(', ')
		if (classOptionalFeaturesError) return null
		if (!singleClass) return multiclassOptionOwner(option, character.fightingStyles ?? [], optionOwners)?.label ?? null
		const name = option.name.toLowerCase()
		if (classOptionNames.has(name) || (character.fightingStyles ?? []).some((style) => matchesPick(style, option))) return singleClass.className
		return singleClass.subclass
	}
	/*
	 * Slice 9b2: the same three feature sources computeCharacterResources asks for
	 * (its own doc comment) — granted features, the chosen feats' own text, and the
	 * chosen optional-feature options — assembled exactly as featureActionRows'
	 * inputs above and levelRemoval.ts's resourceFeaturesFor already do, not a new
	 * selection. Only the 8 resources whose maximum resolves get a Map entry; the
	 * ~90 "not in data" resources are left out on purpose, so featureActionRow below
	 * has no maximum to key a Uses tracker off and renders those rows unchanged.
	 */
	const chosenFeatTexts = chosenFeats.flatMap((choice) => featTextEntries.filter((text) => text.name === choice.name && text.source === choice.source))
	const resourceFeatures: ResourceFeature[] = [...grantedFeatures, ...chosenFeatTexts, ...actionOptions]
	// D190: free-cast counters join the list, so spending clamps and Short Rest recovery run through the same path.
	const characterResources = withFreeCastResources(
		computeCharacterResources(character, resourceClassData, resourceFeatures, speciesTraits, abilityScores),
		freeCastResources(combinedSpells, abilityScores),
	)
	const resourceKey = (candidate: string, className: string | null) => resourceKeyFor(candidate, className, characterResources)
	const actionResourceKey = (candidate: string, className: string | null, record: { name: string; entries: unknown[] }) =>
		poolKeyFromText(resourceKey(candidate, className), className, record, characterResources)
	const featureActions = featureActionRows(grantedFeatures, chosenFeats, featTextEntries, actionOptions, optionOrigin, speciesTraits, character.species?.name ?? null, actionResourceKey, featureValueOf)
	// D219: an item spell's counter joins these maps under its per-render key; its spent count is read from, and written to, its inventory row.
	const itemSpellCounters = itemSpells.filter((spell) => spell.max !== null)
	const resourceMaxima = new Map([
		...characterResources.filter((resource) => resource.max.status === 'known').map((resource) => [resource.name, resource.max.status === 'known' ? resource.max.value : 0] as const),
		...itemSpellCounters.map((spell) => [spell.key, spell.max ?? 0] as const),
	])
	// A Long Rest returns every resource (afterLongRest); a Short Rest only the ones 9b5 reads as short-rest recoverable.
	const resourceRecharge = new Map([
		...characterResources.map((resource) => [resource.name, resource.shortRest ? 'Short Rest' : 'Long Rest'] as const),
		...itemSpellCounters.map((spell) => [spell.key, spell.usage.kind === 'perShortRest' ? 'Short Rest' : 'Long Rest'] as const),
	])
	const poolClassOrder = [firstClass(character)?.className, ...character.classes.map((c) => c.className)].filter((name) => name !== undefined)
	const storedResourceUses = withLegacyPoolUses(withLegacyFreeCastUses(character.play?.resourceUses ?? {}, combinedSpells), characterResources, poolClassOrder)
	// D416: a lowered maximum (Charisma after unequipping) shows as all boxes used; the stored count stays so it returns when the maximum rises.
	const resourceUses = Object.fromEntries(
		Object.entries({ ...storedResourceUses, ...Object.fromEntries(itemSpellCounters.map((spell) => [spell.key, spell.grant.spent])) }).map(([key, spent]) => {
			const max = resourceMaxima.get(key)
			return [key, max === undefined ? spent : Math.min(spent, max)]
		}),
	)
	function spendResource(name: string, delta: number): void {
		const max = resourceMaxima.get(name)
		const spent = resourceUses[name] ?? 0
		const next = Math.max(0, max !== undefined ? Math.min(spent + delta, max) : spent + delta)
		const itemSpell = itemSpellCounters.find((spell) => spell.key === name)
		if (itemSpell) {
			onEditInventory?.(withItemSpellSpent(character.inventory ?? [], itemSpell.grant.row, itemSpell.grant.spell, next))
			return
		}
		if (!onEditResourceUses) return
		onEditResourceUses({ ...storedResourceUses, [name]: next })
	}
	const portentCount = portentDieCount(character.classes)
	const ownTrackers = new Map<string, ReactNode>([
		...(portentCount > 0 ? [[PORTENT, <PortentRolls count={portentCount} dice={character.play?.portentDice} onChange={onEditPortentDice} onRoll={recordRoll} />] as const] : []),
		...(soulTrinketMax > 0 ? [[TOKENS_OF_THE_DEPARTED, <SoulTrinketBoxes held={soulTrinkets} max={soulTrinketMax} onChange={onEditSoulTrinkets} />] as const] : []),
	])
	/*
	 * Slice 9b5: what a rest gives back is decided here, where the resource list and
	 * the hit-point maximum already are. Pact Magic is asked the same question as
	 * the resources instead of being assumed short-rest recoverable — its own
	 * feature text is what separates it from the ordinary slots D11 keeps apart,
	 * which come back only on a Long Rest.
	 */
	const pactShortRest = shortRestRecovery(['Pact Magic'], resourceFeatures)
	function takeShortRest(): void {
		onRest?.(afterShortRest(character.currentHp, character.play && { ...character.play, resourceUses: storedResourceUses }, characterResources, pactShortRest, character.inventory, shortRestLowersExhaustion(resourceFeatures)))
	}
	/* The data a rest reads (max HP, resource list) is incomplete until these settle (B2-1/B2-2). */
	const restDataReady = itemRefs !== null && grantedFeaturesSettled && speciesTraitsSettled
	/* XPHB Long/Short Rest: "you must have at least 1 Hit Points" — a Long Rest never revives (F-7b B2). */
	const needsHitPointReason = 'Needs at least 1 Hit Point'
	const longRestBlockedReason = !restDataReady || maxHitPoints.status !== 'known' ? 'Hit Point maximum not known yet' : character.currentHp === 0 ? needsHitPointReason : null
	function takeLongRest(): void {
		if (longRestBlockedReason !== null) return
		onRest?.(afterLongRest(character.currentHp, character.play, maxHitPoints.status === 'known' ? maxHitPoints.value : null, character.inventory))
	}
	/*
	 * Slice 9b3: the same spend/undo shape one pool over, kept as two functions
	 * rather than one with a pool argument — D11's two pools are keyed differently
	 * (ordinary by spell level, Pact Magic by nothing), so a shared writer would
	 * spend its body telling them apart again.
	 */
	const spentSpellSlots = character.play?.spentSpellSlots ?? {}
	function spendOrdinarySlot(slotLevel: number, max: number, delta: 1 | -1): void {
		if (!onEditSpentSpellSlots) return
		const next = Math.min(Math.max(0, (spentSpellSlots.ordinary?.[slotLevel] ?? 0) + delta), max)
		onEditSpentSpellSlots({ ...spentSpellSlots, ordinary: { ...spentSpellSlots.ordinary, [slotLevel]: next } })
	}
	function spendPactSlot(max: number, delta: 1 | -1): void {
		if (!onEditSpentSpellSlots) return
		const next = Math.min(Math.max(0, (spentSpellSlots.pact ?? 0) + delta), max)
		onEditSpentSpellSlots({ ...spentSpellSlots, pact: next })
	}
	/*
	 * Slice 9b6: spending one hit die, in the same shape as the two pools above but
	 * one-directional — a die comes back only on a Long Rest, never by an undo.
	 * The roll's click does all of it: heal by the total (applyHealing, so the
	 * maximum and temporary hit points behave exactly as in the damage panel, D110)
	 * and mark the die. They are two writes because no store method updates both
	 * currentHp and spentHitDice; both read fresh storage, so neither undoes the other.
	 */
	const spentHitDice = character.play?.spentHitDice ?? {}
	function spendHitDie(key: string, max: number): void {
		if (!onEditSpentHitDice) return
		const next = Math.min(Math.max(0, (spentHitDice[key] ?? 0) + 1), max)
		onEditSpentHitDice({ ...spentHitDice, [key]: next })
	}
	const currentHp = character.currentHp
	/* D43/D110: healing needs a current value to act on and a maximum to stop at; neither is guessed. */
	const hitDiceCanHeal = currentHp !== undefined && maxHitPoints.status === 'known'
	function rollHitDie(entry: HitDiceEntry, roll: DiceRoll): void {
		if (onEditHitPoints && currentHp !== undefined && maxHitPoints.status === 'known') {
			// XPHB Short Rest: "(minimum of 1 Hit Point)".
			const healed = applyHealing({ currentHp, temporaryHitPoints: character.play?.temporaryHitPoints ?? 0 }, Math.max(1, roll.total), maxHitPoints.value)
			onEditHitPoints({
				currentHp: healed.currentHp,
				maxHpOverride: character.maxHpOverride,
				temporaryHitPoints: healed.temporaryHitPoints,
				deathSaves: deathSavesAfterHitPointChange(healed.currentHp, character.play?.deathSaves),
			})
		}
		spendHitDie(hitDiceKey(entry.className, entry.classSource), entry.count)
	}
	// D364: the same use the Wild Shape boxes spend, plus the form's temporary hit points; two writes for the reason given at spendHitDie.
	const wildShapeTempHp = wildShapeTemporaryHitPoints(character.classes, grantedFeatures)
	const wildShapeKey = resourceKey('Wild Shape', WILD_SHAPE_CLASS_NAME)
	const wildShapeTransform =
		wildShapeTempHp !== null && onEditResourceUses && onEditHitPoints
			? {
					canSpend: canSpendResource(resourceMaxima.get(wildShapeKey), resourceUses[wildShapeKey] ?? 0, 1),
					onTransform: () => {
						spendResource(wildShapeKey, 1)
						const granted = grantTemporaryHitPoints({ currentHp: currentHp ?? 0, temporaryHitPoints: character.play?.temporaryHitPoints ?? 0 }, wildShapeTempHp)
						onEditHitPoints({ currentHp, maxHpOverride: character.maxHpOverride, temporaryHitPoints: granted.temporaryHitPoints, deathSaves: character.play?.deathSaves })
					},
				}
			: undefined
	/* Slice 9d1: absent and null are both "none" (Character.play.concentratingOn). Clicking the active spell again drops it; any other replaces it without asking. */
	const storedConcentration: ConcentrationRef | null = character.play?.concentratingOn ?? null
	/*
	 * A spell that has left the character (an edit, a lost subclass or feat grant) is not concentrated on. Decided here, not at
	 * the write, because only the sheet assembles all five spell sources; and only once the list is complete (D43) — a grant still
	 * loading or failed to load would otherwise drop a concentration that is still valid.
	 */
	const spellListComplete =
		Object.values(spellGrantsSettledFor).every((settledFor) => settledFor === build) &&
		[subclassSpellsError, featSpellsError, optionalFeatureSpellsError, raceSpellsError].every((error) => error === null)
	const concentratingOn =
		storedConcentration !== null &&
		spellListComplete &&
		![...combinedSpells, ...itemSpells.map((spell) => spell.entry)].some((entry) => matchesConcentration(storedConcentration, entry))
			? null
			: storedConcentration
	function toggleConcentration(spell: { name: string; source: string }): void {
		onEditConcentration?.(concentratingOn !== null && matchesConcentration(concentratingOn, spell) ? null : { name: spell.name, source: spell.source })
	}
	/* R7a (D189): one set of header numbers per spellcasting source the sheet computes. */
	const spellcastingSources = [
		...spellcastingEntries.map((entry) => ({ ...entry, key: `class|${entry.className}|${entry.classSource}`, name: entry.className })),
		...featSpellcastingEntries.map((entry) => {
			// Two Magic Initiates are told apart by their spell list; a single one keeps the plain title.
			// The background's copy is stored as "Magic Initiate; <Class>" (DATA.md), so the instances are matched on the base name.
			const base = entry.featName.split(';')[0].trim()
			const initiates = chosenFeats.filter((feat) => feat.name.split(';')[0].trim() === base && feat.magicInitiate)
			const list = initiates.length > 1 ? initiates.find((feat) => feat.key === entry.featKey)?.magicInitiate?.className : undefined
			return { ...entry, key: `feat|${entry.featKey}`, name: list ? `${base} (${list})` : entry.featName }
		}),
		...speciesSpellcastingEntries.map((entry) => ({ ...entry, key: `species|${entry.speciesName}`, name: formatSpeciesName(entry.speciesName) })),
	]
	const slotMaximaReason = slotMaximaResult.status === 'unknown' ? slotMaximaResult.reason : null
	const pactSlotLevel = slotMaxima.pactSlotLevel
	const hasSpellSlots = slotMaxima.pact > 0 || slotMaxima.ordinary.some((count) => count > 0)
	const spellSections = spellsTabActionSections({
		entries: combinedSpells,
		details: spellDetails,
		ordinarySlots: slotMaxima.ordinary,
		pact: slotMaxima.pact > 0 ? { count: slotMaxima.pact, slotLevel: pactSlotLevel } : null,
		unavailableAboveFor: chosenSpellCap(spellLimits, character),
		resourceMaxima,
		itemSpells,
	})
	/* D507: only the row that holds the uses offers it, not every feature that spends the same pool. */
	const refreshes = slotRefreshes(resourceFeatures)
	const refreshesFromPool = poolRefreshes(resourceFeatures)
	function slotRegainFor(featureName: string, resourceName: string): ReactNode {
		if (featureName === 'Magical Cunning') return magicalCunningButton(resourceName)
		const fromPool = refreshesFromPool.get(featureName)
		if (fromPool) return poolRegainButton(featureName, resourceName, fromPool)
		const refresh = refreshes.get(featureName)
		if (!refresh || !onEditResourceUses || !onEditSpentSpellSlots) return null
		const key = refresh.limit ? subLimitKey(resourceName, refresh.limit) : resourceName
		const max = resourceMaxima.get(key)
		const spent = resourceUses[key] ?? 0
		if (max === undefined || spent <= 0 || (refresh.onlyWhenEmpty && spent < max)) return null
		const offers = slotOffers(refresh, slotMaxima, spentSpellSlots)
		if (offers.length === 0) return null
		return (
			<SlotRegain
				name={featureName}
				lowest={`${ordinalLevel(refresh.level)}${refresh.exact || refresh.level === 1 ? '' : '+'}`}
				offers={offers}
				onRegain={(offer) => {
					if (offer.pool === 'pact') spendPactSlot(slotMaxima.pact, 1)
					else spendOrdinarySlot(offer.level, slotMaxima.ordinary[offer.level - 1], 1)
					spendResource(key, -1)
				}}
			/>
		)
	}
	/* D515: both counts go in one write, a second spendResource would start from the same stored counts and undo the first. */
	function poolRegainButton(featureName: string, resourceName: string, { pool, cost, price, className }: HeldPoolRefresh): ReactNode {
		if (pool === SOUL_TRINKET_POOL) return soulTrinketRegainButton(featureName, resourceName, price)
		const poolKey = resourceKey(pool, className)
		const poolMax = resourceMaxima.get(poolKey)
		const spent = resourceUses[resourceName] ?? 0
		if (!onEditResourceUses || poolMax === undefined || !resourceMaxima.has(resourceName) || spent <= 0) return null
		const poolSpent = resourceUses[poolKey] ?? 0
		return (
			<PoolRegain
				name={featureName}
				price={price}
				empty={poolMax - poolSpent < cost}
				onRegain={() => onEditResourceUses({ ...storedResourceUses, [resourceName]: spent - 1, [poolKey]: poolSpent + cost })}
			/>
		)
	}
	/* D516: the trinkets are a field of their own, so the two writes do not undo each other. */
	function soulTrinketRegainButton(featureName: string, resourceName: string, price: string): ReactNode {
		const spent = resourceUses[resourceName] ?? 0
		if (!onEditResourceUses || !onEditSoulTrinkets || !resourceMaxima.has(resourceName) || spent <= 0) return null
		return (
			<PoolRegain
				name={featureName}
				price={price}
				empty={soulTrinkets === 0}
				onRegain={() => {
					onEditResourceUses({ ...storedResourceUses, [resourceName]: spent - 1 })
					onEditSoulTrinkets(soulTrinkets - 1)
				}}
			/>
		)
	}
	/* D508: the rite is one click, the slots and its use together; two writes for the reason given at spendHitDie. */
	function magicalCunningButton(resourceName: string): ReactNode {
		const max = resourceMaxima.get(resourceName)
		const slots = magicalCunningSlots(resourceFeatures, slotMaxima.pact, Math.min(spentSpellSlots.pact ?? 0, slotMaxima.pact))
		if (!onEditResourceUses || !onEditSpentSpellSlots || max === undefined || (resourceUses[resourceName] ?? 0) >= max || slots === 0) return null
		return (
			<button
				type="button"
				className="btn--accent-outline sheet__slot-regain-button"
				onClick={() => {
					onEditSpentSpellSlots({ ...spentSpellSlots, pact: Math.min(spentSpellSlots.pact ?? 0, slotMaxima.pact) - slots })
					spendResource(resourceName, 1)
				}}
			>
				Regain {slots} Pact slot{slots === 1 ? '' : 's'}
			</button>
		)
	}
	/* D189/D326: CAST spends one slot of the pool the button names and starts concentration. */
	function castSpell(row: SpellsTabActionRow, section: SpellsTabActionSection, pool: CastPool): void {
		const level = typeof section.key === 'number' ? section.key : 0
		if (pool === 'ordinary' && section.ordinarySlots > 0) spendOrdinarySlot(level, section.ordinarySlots, 1)
		else if (pool === 'pact' && section.pactSlots > 0) spendPactSlot(section.pactSlots, 1)
		if (row.detail?.concentration) onEditConcentration?.({ name: row.entry.name, source: row.entry.source })
	}
	/* D191: USE spends the row's counter (or a resource pool's cost) through the shared resource path, and starts concentration like CAST. */
	function useSpell(row: SpellsTabActionRow): void {
		if (row.action.kind !== 'use') return
		spendResource(row.action.counterKey, row.action.cost)
		if (row.detail?.concentration) onEditConcentration?.({ name: row.entry.name, source: row.entry.source })
	}
	/* D184: every chosen option (class- and subclass-level, fighting style) sits under the feature that grants it; D88's separate option sections are gone. */
	const featureGroups = featuresTabGroups({
		featureValueOf,
		classes: character.classes,
		...(character.levelOrder ? { levelOrder: character.levelOrder } : {}),
		speciesName: character.species?.name ?? null,
		granted: grantedFeatures,
		classFeatureChoices,
		chosenOptions: chosenOptionalFeatures,
		itemOptions: itemInvocations.filter((entry) => entry.itemNames.length > 0),
		featOptions: itemInvocations.flatMap((entry) => (entry.featNames ? [entry.option] : [])),
		optionOrigin,
		optionClassName: (option) => (singleClass ? null : (multiclassOptionOwner(option, character.fightingStyles ?? [], optionOwners)?.className ?? null)),
		speciesTraits,
		resourceKey,
		feats: chosenFeats.map((instance) => ({
			instance,
			text: featTextEntries.find((f) => f.name === instance.name && f.source === instance.source),
			pending: missingFeatSubChoices(instance, feats),
		})),
		asiChoices: (character.featAsiChoices ?? []).flatMap((choice) => (choice.kind === 'asi' ? [{ level: choice.level, increases: choice.increases }] : [])),
		asiText: featTextEntries.find((f) => f.name === 'Ability Score Improvement' && f.source === 'XPHB')?.entries ?? null,
		pendingInvocationFeats: pendingInvocationFeats(character),
	})
	// D46-style: a class with no spellcasting ability (spellcasting.ts) but slots via a subclass table (spellSlots.ts's EK/AT fallback) still counts as a caster for section visibility, even though its attack/DC entry is empty — see docs/REPORT.md.
	const isCaster = spellcastingEntries.length > 0 || spellSlotsEntries.length > 0 || featSpellcastingEntries.length > 0 || speciesSpellcastingEntries.length > 0
	/* R9a (D208): one Manage Spells section per class that has spell counts; species, feat and option spells stay with their sources. */
	const managedClasses = character.classes.flatMap((c) => {
		const counts = spellCountEntries.find((entry) => entry.className === c.className && entry.classSource === c.classSource)
		if (!counts) return []
		const choicePicks = (character.subclassSpellChoices ?? [])
			.filter(
				(choice) =>
					choice.className === c.className && choice.classSource === c.classSource && choice.subclassName === c.subclass && !isSavantSubclass(choice.subclassName, choice.subclassSource),
			)
			.flatMap((choice) => choice.picks.map((pick) => ({ name: pick.name, source: pick.source })))
		const savant = savantSpellsOf(character.subclassSpellChoices, c.className, c.classSource, c.subclass)
		const choiceKeys = new Set(choicePicks.map((pick) => spellIdentityKey(pick.name, pick.source)))
		const subclassGrants = preparedSubclassGrants(subclassSpellInfo.find((info) => info.subclassName === c.subclass)?.alwaysPrepared ?? [], c.subclass ?? '')
		// subclassSpellInfo merges the fixed grants with the filter-choice picks; the panel shows the two differently.
		const subclassFixed = subclassGrants.filter((spell) => !choiceKeys.has(spellIdentityKey(spell.name, spell.source)))
		const classFixed = classGrantInfo.find((info) => info.className === c.className)?.spells ?? []
		const picks = (character.spellChoices ?? []).find((choice) => choice.className === c.className && choice.classSource === c.classSource)?.spells ?? []
		const alreadyKnown = collectKnownSpells({
			classSpellPicks: picks,
			classAlwaysPrepared: { className: c.className, spells: classFixed },
			subclassName: c.subclass,
			subclassAlwaysPrepared: subclassFixed,
			subclassSpellChoicePicks: choicePicks,
			featGrantedSpells: featSpells,
			optionalFeatureGrantedSpells: optionalFeatureSpells,
			speciesCantrip: character.speciesCantrip,
			speciesGrantedSpells: raceSpells.spells,
		})
		return [{ characterClass: c, counts, alreadyKnown, savant, holdings: { picks, subclassChoicePicks: choicePicks, alwaysPrepared: [...classFixed, ...subclassFixed] } }]
	})
	const preparedGroups = managedClasses.map((managed) => ({ className: managed.characterClass.className, spells: managed.holdings.alwaysPrepared }))
	const canManageSpells = onEditSpellChoices !== undefined && managedClasses.length > 0
	// Finding 8: Manage Feats' spell sub-pickers see what Manage Spells sees, across every class, once per source.
	const featPanelKnown = [
		...new Map(
			[
				...managedClasses.flatMap((managed) => managed.alreadyKnown),
				...collectKnownSpells({
					classSpellPicks: [],
					subclassName: null,
					subclassAlwaysPrepared: [],
					subclassSpellChoicePicks: [],
					featGrantedSpells: featSpells,
					optionalFeatureGrantedSpells: optionalFeatureSpells,
					speciesCantrip: character.speciesCantrip,
					speciesGrantedSpells: raceSpells.spells,
				}),
			].map((spell) => [`${spellIdentityKey(spell.name, spell.source)}|${spell.label}`, spell]),
		).values(),
	]
	// The invocation's eight extra forms are offered only to a character who took it (D68's rule-over-flag reasoning: what the feature says, not what a creature is tagged with).
	const familiarForms = knowsFindFamiliar
		? familiarFormOptions(
				beasts,
				hasPactOfTheChain([...(character.optionalFeatureChoices ?? []), { choices: itemInvocations.map(({ option }) => ({ name: option.name, source: option.source })) }]),
			)
		: []
	/* beasts.json starts as [] and is never empty once loaded, so this is "fetch in flight". */
	const beastsLoading = needsBeasts && beasts.length === 0 && beastsError === null
	const chainMaster: ChainMasterControls | undefined =
		onEditFamiliarChainMaster && holdsChainMaster(character) ? { saveDc: chainMasterSaveDc(spellcastingSources), onChange: onEditFamiliarChainMaster } : undefined
	/* R14d (D220): custom item bonuses for the familiar; the character carries the item, so this reads the whole inventory. */
	const familiarBonuses = familiarItemBonuses(
		character.inventory ?? [],
		itemRefs ?? [],
		totalCharacterLevel(character.classes),
	)
	const familiarExtra = extraRows({
		familiar: character.familiar ?? null,
		familiarForms,
		wildShapeForms: [],
		beasts,
		pending: beastsLoading || beastsError !== null,
		familiarBonuses,
		chainMaster: character.familiar && chainMaster ? chainMasterEffect(character.familiar, chainMaster.saveDc) : null,
	})[0]
	const familiarAttackNote = !familiarForms.some((option) => option.origin === 'pact-of-the-chain')
		? "A familiar can't attack, but it can take other actions."
		: `A familiar attacks only when you forgo one of your own attacks (its Reaction)${chainMaster ? ' or command it as a Bonus Action' : ''}.`
	const grantedFeatureNames = new Set(grantedFeatures.map((feature) => feature.name))
	// D496: the opened form as this druid, null for a familiar or when a number of the druid's own is unknown. D529: computed without items.
	const openedForm =
		drawer?.kind === 'beast' && drawer.wildShape
			? wildShapeStats(
					drawer.beast,
					{
						abilityScores: baseAbilityScores,
						savingThrows: computeSavingThrows(character, savingThrowClassData, feats),
						skills: computeSkills(character, feats),
						proficiencyBonus,
						initiative: computeInitiative(character, feats),
						passivePerception: computePassivePerception(character, feats),
						increasedToughness: grantedFeatureNames.has('Improved Circle Forms'),
					},
					beastInitiative(drawer.beast),
				)
			: null
	const openedFormNotes = openedForm
		? [
				...wildShapeFormNotes(grantedFeatureNames),
				...wildShapeItemNotes(itemFlatBonusGrants, itemAbilityGrants, itemProficiencyGrants),
				...wildShapeAttackNotes(openedForm.beast, [...featureRiders, ...weaponSpellRiders(castableNames, riderCaster, 'If already cast (not included)')], itemAttackNotes),
			]
		: []
	// The Manage Extras button needs a category the character has AND the callback that edits it.
	// R11b (D213): stored extras keep the button too, so a familiar or Wild Shape form left behind by a lost spell/class can still be deleted.
	const canManageExtras =
		(onChooseFamiliar !== undefined && (knowsFindFamiliar || character.familiar !== undefined)) ||
		(onEditWildShapeForms !== undefined && (wildShapeAccess !== null || storedWildShapeForms.some((entry) => entry.forms.length > 0)))
	// Darkvision grants are folded into the traits row above, not shown again here.
	const combinedSenses = combineSenseEntries([
		...grantedSenses.filter((sense) => sense.senseType.toLowerCase() !== 'darkvision'),
		...buildItemSenseGrants(character.inventory ?? [], itemRefs ?? []),
	])

	/* D43: the three grants feeding the spell list each name themselves, so the player can tell which part of the list is short rather than just that something is. */
	const spellLoadErrors: { what: string; message: string }[] = [
		{ what: 'always-prepared subclass spells', message: subclassSpellsError },
		{ what: 'feat-granted spells', message: featSpellsError },
		{ what: 'spells granted by your chosen options', message: optionalFeatureSpellsError },
		{ what: 'species-granted spells', message: raceSpellsError },
	].filter((entry): entry is { what: string; message: string } => entry.message !== null)

	const hasSpellsTab = isCaster || combinedSpells.length > 0 || itemSpells.length > 0 || spellLoadErrors.length > 0 || raceSpells.notes.length > 0
	/* D183: in the Short Rest drawer (moved out of the Hit Points drawer) — same section class, no logic change. */
	const hitDiceLine = (
		<section className="sheet__hit-dice">
			{hitDice.status === 'unknown' ? (
				<UnresolvedValue reason={hitDice.reason} />
			) : (
				<>
					<ul>
						{hitDice.value.map((entry) => {
							const remaining = entry.count - Math.min(spentHitDice[hitDiceKey(entry.className, entry.classSource)] ?? 0, entry.count)
							const constitution = abilityScores.constitution
							return (
								<li key={hitDiceKey(entry.className, entry.classSource)}>
									d{entry.faces} ({entry.className}): {remaining} / {entry.count} remaining
									{/* A hit die adds the Constitution modifier, so an unresolved one leaves nothing to roll (D43). */}
									{constitution.status === 'known' && (
										<>
											{' '}
											<DamageRollButton
												count={1}
												sides={entry.faces}
												modifier={constitution.value.modifier}
												label={`${entry.className} hit die`}
												minimum={1}
												disabled={remaining === 0 || currentHp === 0 || (onEditHitPoints !== undefined && !hitDiceCanHeal)}
												title={currentHp === 0 ? needsHitPointReason : undefined}
												onRoll={(report, roll) => {
													recordRoll(report)
													rollHitDie(entry, roll)
												}}
											/>
										</>
									)}
								</li>
							)
						})}
					</ul>
					{currentHp === 0 && <p className="sheet__hit-dice-note">{needsHitPointReason} to spend a Hit Die.</p>}
					{onEditHitPoints && !hitDiceCanHeal && (
						<p className="sheet__hit-dice-note">Hit dice cannot be rolled: healing needs a current HP and a computable maximum.</p>
					)}
					<ValueBreakdown breakdown={hitDice.breakdown} />
				</>
			)}
		</section>
	)

	const hitPointProps: HitPointProps = {
		currentHp,
		maxHitPoints,
		maxHpOverride: character.maxHpOverride,
		temporaryHitPoints: character.play?.temporaryHitPoints,
		deathSaves: character.play?.deathSaves,
		deathSaveBonuses: [...deathSaveProficiency(character.classes), ...buildDeathSaveBonuses(character.inventory ?? [], itemRefs ?? [])],
		deathSaveRegainsFrom: deathSaveRegainsFrom(character),
		deathSaveMode: deathSaveMode(saveAdvantages),
		onEditHitPoints,
		onDeathSaveRolled: recordDeathSaveRoll,
		onDamaged: (damage) => 
			setConcentrationHit(
				concentratingOn !== null
					? { characterId: character.id, spell: concentratingOn.name, source: concentratingOn.source, damage, dropped: damage >= (currentHp ?? 0) + (character.play?.temporaryHitPoints ?? 0) }
					: null,
			),
	}

	/* D508: only right after the drop; a recorded death save means the player let it happen. */
	const survival =
		currentHp === 0 && character.play?.deathSaves === undefined && onEditHitPoints && onEditResourceUses && maxHitPoints.status === 'known'
			? survivalOptions([...resourceFeatures, ...speciesTraits], character.classes, maxHitPoints.value).filter(({ name }) => (resourceUses[name] ?? 0) < (resourceMaxima.get(name) ?? 0))
			: []
	function stayUp({ name, hitPoints }: SurvivalOption): void {
		onEditHitPoints?.({ currentHp: hitPoints, maxHpOverride: character.maxHpOverride, temporaryHitPoints: character.play?.temporaryHitPoints, deathSaves: undefined })
		spendResource(name, 1)
		// The character never was at 0, so the spell that hit ended (D469) is back and its save is due (D487).
		if (concentrationHit?.dropped && concentrationHit.characterId === character.id) onEditConcentration?.({ name: concentrationHit.spell, source: concentrationHit.source })
	}

	const headerProps: SheetHeaderProps = {
		name: character.name,
		portrait: character.portrait,
		onEditPortrait,
		armourClass,
		armourClassLoading: itemRefs === null,
		acFormulaKeysError,
		initiative,
		speed,
		proficiencyBonus,
		concentratingOn: concentratingOn?.name ?? null,
		onDropConcentration: onEditConcentration ? () => onEditConcentration(null) : undefined,
		onShortRest: onRest ? () => setDrawer({ kind: 'shortRest' }) : undefined,
		onLongRest: onRest ? takeLongRest : undefined,
		longRestBlockedReason,
		onRoll: recordRoll,
		onOpenBreakdown: (stat) => setDrawer({ kind: 'stat', stat }),
		heroicInspiration: character.play?.heroicInspiration ?? false,
		onToggleHeroicInspiration: onEditHeroicInspiration,
		abilities: (
			<AbilityModifierCards
				abilityScores={abilityScores}
				labels={ABILITY_LABELS}
				onRoll={recordRoll}
				onOpenBreakdown={(ability) => setDrawer({ kind: 'ability', ability })}
			/>
		),
		defenses: (
			<DefensesCard
				notChosen={notChosen}
				responses={damageResponses}
				conditionImmunities={conditionImmunities}
				loading={itemRefs === null || damageResponseData === null}
				dataError={damageResponseDataError}
				onOpen={() => setDrawer({ kind: 'defenses' })}
			/>
		),
		conditions: (
			<ConditionsCard
				conditions={character.play?.conditions ?? []}
				exhaustion={character.play?.exhaustion ?? 0}
				onAdd={() => setDrawer({ kind: 'conditions' })}
				onOpen={(name) => setDrawer({ kind: 'condition', name })}
				onRemoveCondition={
					onEditConditions ? (name) => onEditConditions((character.play?.conditions ?? []).filter((active) => active !== name)) : undefined
				}
				onClearExhaustion={onEditExhaustion ? () => onEditExhaustion(0) : undefined}
			/>
		),
	}
	const speciesName = character.species ? formatSpeciesName(character.species.name, character.species.source) : <UnresolvedValue reason="No species chosen yet." />
	const classesLine = (
		<span className="sheet__classes">
			{character.classes.length === 0 ? (
				<UnresolvedValue reason="No class chosen yet." />
			) : (
				character.classes.map((c, index) => (
					<span key={index}>
						{index > 0 ? ' / ' : ''}
						{c.className} {c.level}
						{c.subclass ? ` (${c.subclass})` : ''}
					</span>
				))
			)}
		</span>
	)
	const headerActions = (
		<>
			{onEditCharacter &&
				(editBlockedReason !== null ? (
					<button type="button" className="sheet__edit-character sheet__header-button" disabled title={`Edit unavailable: ${editBlockedReason}`}>
						Edit character
					</button>
				) : (
					<button type="button" className="sheet__edit-character sheet__header-button" onClick={onEditCharacter}>
						Edit character
					</button>
				))}
			{onLevelUp && <LevelUpButton character={character} onLevelUp={onLevelUp} />}
			{onRemoveLevel && <RemoveLevelButton character={character} onRemoveLevel={onRemoveLevel} />}
		</>
	)
	const mobileNavActive: MobileNavId = mobileView === 'stats' ? 'stats' : MORE_TABS.includes(activeTab) ? 'more' : (activeTab as MobileNavId)

	return (
		<RollModeContext.Provider value={{ mode: rollMode, setMode: setRollMode }}>
		<article className="sheet">
			{rollsSlot &&
				createPortal(
					<button type="button" className="tabs__button" onClick={() => setDrawer({ kind: 'rolls' })}>
						Rolls
					</button>,
					rollsSlot,
				)}
			{mobile ? (
				<MobileSheetHeader
					{...headerProps}
					hitPoints={<HitPointsCard {...hitPointProps} controls={false} onOpen={() => setDrawer({ kind: 'hitPoints' })} />}
					damageHealing={hitPointProps.onEditHitPoints ? <DamageHealingColumn {...hitPointProps} /> : null}
					identityLine={
						<p className="sheet__identity">
							<span className="sheet__species">{speciesName}</span>
							{' · '}
							{classesLine}
						</p>
					}
					moreActions={onEditCharacter || onLevelUp || onRemoveLevel ? headerActions : null}
				/>
			) : (
				<SheetHeader
					{...headerProps}
					hitPoints={<HitPointsCard {...hitPointProps} onOpen={() => setDrawer({ kind: 'hitPoints' })} />}
					identity={
						<div className="sheet__header">
							<p className="sheet__identity">
								<span className="sheet__species">
									{speciesName}
									{character.species && (
										<span className="sheet__size">
											{' · '}
											{size.status === 'unknown' ? <UnresolvedValue reason={size.reason} /> : (SIZE_LABELS[size.value] ?? size.value)}
										</span>
									)}
								</span>
								{' · '}
								{classesLine}
								{character.classes.length > 0 && ` · Level ${totalCharacterLevel(character.classes)}`}
								{' · '}
								<span className="sheet__background">
									{character.background ? character.background.name : <UnresolvedValue reason="No background chosen yet." />}
								</span>
							</p>

							{headerActions}
						</div>
					}
				/>
			)}
			{survival.length > 0 && <SurvivalReminder options={survival} onUse={stayUp} />}
			{/* D487: at 0 hit points the spell has already ended (D469), so there is no save to remind of. */}
			{concentrationHit !== null && concentratingOn !== null && concentrationHit.characterId === character.id && concentrationHit.spell === concentratingOn.name && (
				<ConcentrationReminder
					spell={concentrationHit.spell}
					damage={concentrationHit.damage}
					save={savingThrows.constitution}
					advantages={concentrationReminderLines(character, saveAdvantageList)}
					onRoll={recordRoll}
					onDrop={onEditConcentration ? () => onEditConcentration(null) : undefined}
					onDismiss={() => setConcentrationHit(null)}
				/>
			)}

			<div className={mobile ? `sheet__body sheet__body--${mobileView}` : 'sheet__body'}>
			{/* Rework R3 (D123/D147): saves, senses (passive values + darkvision + granted senses) and skills — the dissolved stats tab's content, now always visible beside every other tab. B2 (D170) adds Proficiencies (armor/weapons; tools/languages pending). */}
			<div className="sheet__left-column">
			{mobile && <MobileStatsTop {...headerProps} />}
			<div className="sheet__left-a">

			<section className="sheet__saving-throws">
				<div className="sheet__card-heading">
					<h2>Saving throws</h2>
					<button type="button" className="sheet__icon-button" aria-label="Saving throws details" onClick={() => setDrawer({ kind: 'saves' })}>
						<GearIcon />
					</button>
				</div>
				<ul>
					{ABILITIES.map((ability) => {
						const result = savingThrows[ability]
						return (
							<li key={ability} className="sheet__row">
								<ProfMark mark={result.status === 'known' ? SAVE_STATUS_MARKS[result.value.status] : '?'} status={result.status === 'known' ? result.value.status : 'unknown'} />
								<button
									type="button"
									className="sheet__row-name"
									title={ABILITY_LABELS[ability]}
									aria-label={`${ABILITY_LABELS[ability]} saving throw breakdown`}
									onClick={() => setDrawer({ kind: 'save', ability })}
								>
									{ABILITY_LABELS[ability].slice(0, 3).toUpperCase()}
								</button>
								{result.status === 'unknown' ? (
									<UnresolvedValue reason={result.reason} />
								) : (
									<RollButton modifier={result.value.modifier} label={`${ABILITY_LABELS[ability]} saving throw`} onRoll={recordRoll}>
										{formatModifier(result.value.modifier)}
									</RollButton>
								)}
							</li>
						)
					})}
				</ul>
				{saveAdvantages.length > 0 && (
					<ul className="sheet__save-advantages">
						{saveAdvantages.map((line, index) => (
							<li key={index}>{line}</li>
						))}
					</ul>
				)}
			</section>

			{/*
			 * R4 (D163): the passive values and darkvision are one "Senses" card, and
			 * every breakdown they used to carry inline now lives only in the drawer the
			 * gear opens (D133/D146). The granted-sense list keeps its own class and its
			 * "no empty heading" rule, nested here so the left column has one Senses card
			 * rather than two blocks under the same word.
			 */}
			<section className="sheet__senses-card">
				<div className="sheet__card-heading">
					<h2>Senses</h2>
					<button type="button" className="sheet__icon-button" aria-label="Senses details" onClick={() => setDrawer({ kind: 'senses' })}>
						<GearIcon />
					</button>
				</div>
				<ul>
					<li>
						<span className="sheet__sense-number"><CalculatedValueOnly result={passivePerception} /></span> Passive Perception
					</li>
					<li>
						<span className="sheet__sense-number"><CalculatedValueOnly result={passiveInvestigation} /></span> Passive Investigation
					</li>
					<li>
						<span className="sheet__sense-number"><CalculatedValueOnly result={passiveInsight} /></span> Passive Insight
					</li>
					<li>
						Darkvision:{' '}
						{darkvision.status === 'unknown' ? (
							<UnresolvedValue reason={darkvision.reason} />
						) : (
							<span>{darkvision.value > 0 ? `${darkvision.value} ft.` : 'None'}</span>
						)}
					</li>
				</ul>
				<SensesList entries={combinedSenses} error={grantedSensesError} />
			</section>

			<section className="sheet__proficiencies">
				<div className="sheet__card-heading">
					<h2>Proficiencies</h2>
					<button type="button" className="sheet__icon-button" aria-label="Proficiencies details" onClick={() => setDrawer({ kind: 'proficiencies' })}>
						<GearIcon />
					</button>
				</div>
				{weaponAttackDataError && <p role="alert">{weaponAttackDataError}</p>}
				<ul>
					{PROFICIENCY_ROWS.map(([category, label]) => (
						<li key={category}>
							<span className="sheet__proficiency-label">{label.toUpperCase()}</span>
							<span>{weaponAttackData === null ? 'Loading…' : weaponAttackData.proficiencies[category].map((item) => item.label).join(', ') || 'None'}</span>
						</li>
					))}
				</ul>
			</section>

			</div>
			<div className="sheet__left-b">

			<section className="sheet__skills">
				<div className="sheet__card-heading">
					<h2>Skills</h2>
					<button type="button" className="sheet__icon-button" aria-label="Skills details" onClick={() => setDrawer({ kind: 'skills' })}>
						<GearIcon />
					</button>
				</div>
				<ul>
					{SKILLS.map((skill) => {
						const result = skills[skill]
						return (
							<li key={skill} className="sheet__row">
								<ProfMark mark={result.status === 'known' ? SKILL_STATUS_MARKS[result.value.status] : '?'} status={result.status === 'known' ? result.value.status : 'unknown'} />
								<span className="sheet__row-ability" title={ABILITY_LABELS[SKILL_ABILITIES[skill]]}>
									{ABILITY_LABELS[SKILL_ABILITIES[skill]].slice(0, 3).toUpperCase()}
								</span>
								<button
									type="button"
									className="sheet__row-name sheet__row-name--skill"
									aria-label={`${SKILL_LABELS[skill]} breakdown`}
									onClick={() => setDrawer({ kind: 'skill', skill })}
								>
									{SKILL_LABELS[skill]}
								</button>
								{result.status === 'unknown' ? (
									<UnresolvedValue reason={result.reason} />
								) : (
									<RollButton modifier={result.value.modifier} label={`${SKILL_LABELS[skill]} check`} onRoll={recordRoll}>
										{formatModifier(result.value.modifier)}
									</RollButton>
								)}
							</li>
						)
					})}
				</ul>
			</section>

			</div>
			</div>
			<div className="sheet__right-panel">

			{/*
			 * Sheet rebuild slice 2 — the sections below are split across tabs.
			 * Panels stay mounted and are hidden by the `.sheet__panel` stylesheet
			 * rule, not the `hidden` attribute or an inline display:none: those drop
			 * a panel out of the accessibility tree, and the sheet's tests query
			 * sections by role no matter which tab is open (jsdom loads no
			 * stylesheet, so every panel stays reachable there).
			 */}
			{mobile && MORE_TABS.includes(activeTab) && (
				<div className="sheet__more-pills" role="group" aria-label="More sections">
					{MORE_TABS.map((id) => (
						<button
							key={id}
							type="button"
							className={activeTab === id ? 'pill pill--active' : 'pill'}
							aria-pressed={activeTab === id}
							onClick={() => setActiveTab(id)}
						>
							{SHEET_TABS.find((tab) => tab.id === id)?.label}
						</button>
					))}
				</div>
			)}
			<nav className="sheet__tabs" role="tablist" aria-label="Sekce listu postavy">
				{SHEET_TABS.map((tab) => (
					<button
						key={tab.id}
						type="button"
						role="tab"
						id={`sheet-tab-${tab.id}`}
						aria-controls={`sheet-panel-${tab.id}`}
						aria-selected={activeTab === tab.id}
						className={activeTab === tab.id ? 'sheet__tab sheet__tab--active' : 'sheet__tab'}
						onClick={() => setActiveTab(tab.id)}
					>
						{tab.label}
					</button>
				))}
			</nav>

			<div className="sheet__panels">

			<div
				role="tabpanel"
				id="sheet-panel-spells"
				aria-labelledby="sheet-tab-spells"
				className={activeTab === 'spells' ? 'sheet__panel sheet__panel--active' : 'sheet__panel'}
			>
			{isCaster && (
				<div className="sheet__spell-header">
					{spellcastingSources.length > 0 && (
						<div className="sheet__spell-attacks">
							{spellcastingSources.map((source) => {
								const abilityScore = abilityScores[source.ability]
								return (
									<div key={source.key} className="sheet__spell-source" role="group" aria-label={`${source.name} spellcasting`}>
										{spellcastingSources.length > 1 && (
											<p className="sheet__spell-source-label">
												{source.name} ({ABILITY_LABELS[source.ability].slice(0, 3).toUpperCase()})
											</p>
										)}
										<div className="sheet__spell-stats">
											<div className="sheet__spell-stat">
												<span className="sheet__spell-stat-label">Modifier</span>
												<span className="sheet__spell-stat-value">
													{abilityScore.status === 'known' ? formatModifier(abilityScore.value.modifier) : <UnresolvedValue reason={abilityScore.reason} />}
												</span>
											</div>
											<div className="sheet__spell-stat">
												<span className="sheet__spell-stat-label">Spell Attack</span>
												<button
													type="button"
													className="sheet__spell-stat-value sheet__spell-stat-button"
													aria-label={`${source.name} spell attack breakdown`}
													onClick={() => setDrawer({ kind: 'spellcasting', key: source.key, part: 'attack' })}
												>
													{formatModifier(source.spellAttackBonus)}
												</button>
											</div>
											<div className="sheet__spell-stat">
												<span className="sheet__spell-stat-label">Save DC</span>
												<button
													type="button"
													className="sheet__spell-stat-value sheet__spell-stat-button"
													aria-label={`${source.name} save DC breakdown`}
													onClick={() => setDrawer({ kind: 'spellcasting', key: source.key, part: 'dc' })}
												>
													{source.spellSaveDC}
												</button>
											</div>
										</div>
									</div>
								)
							})}
						</div>
					)}
					{(hasSpellSlots || slotMaximaReason !== null) && (
						<div className="sheet__spell-slots-row">
							<button type="button" className="sheet__actions-per-action-label sheet__spell-slots-button" onClick={() => setDrawer({ kind: 'spellSlots' })}>
								Spell Slots
							</button>
						</div>
					)}
				</div>
			)}

			{/* Once loaded for any version of the character: every edit reloads the grants, and the line must not blink. */}
			{!hasSpellsTab && spellcastingAbilityData !== null && Object.values(spellGrantsSettledFor).every((settledFor) => settledFor !== null) && <p className="sheet__action-group-empty">This character has no spells.</p>}
			{/* The section appears for a failed grant load even with nothing to list — an empty spell list and a spell list that could not be built must not look alike (D43). */}
			{hasSpellsTab && (
				<SpellsSection
					sections={spellSections}
					casterOf={(row) => spellsTabRowCaster(row, spellcastingEntries, featSpellcastingEntries, speciesSpellcastingEntries, subclassSpellcastingEntries)}
					characterLevel={totalCharacterLevel(character.classes)}
					agonizingBlast={agonizingBlast}
					riders={riders}
					castingClassName={spellcastingEntries.length === 1 ? spellcastingEntries[0]!.className : null}
				multiclass={multiclassed}
					spentSpellSlots={spentSpellSlots}
					pactRecharge={pactShortRest !== null ? 'Short Rest' : 'Long Rest'}
					concentratingOn={concentratingOn}
					resolverData={resolverData}
					resourceUses={resourceUses}
					resourceMaxima={resourceMaxima}
					resourceRecharge={resourceRecharge}
					onRoll={recordRoll}
					onSpendOrdinary={onEditSpentSpellSlots ? spendOrdinarySlot : undefined}
					onSpendPact={onEditSpentSpellSlots ? spendPactSlot : undefined}
					onCast={onEditSpentSpellSlots ? castSpell : undefined}
					onUse={onEditResourceUses ? useSpell : undefined}
					onSpendResource={onEditResourceUses ? spendResource : undefined}
					onToggleConcentration={onEditConcentration ? toggleConcentration : undefined}
					onManageSpells={canManageSpells ? () => setDrawer({ kind: 'manageSpells' }) : undefined}
					notices={
				<>
					{unpreparedSavant.length > 0 && !dismissedSavantNotices.includes(character.id) && (
						<div className="sheet__inventory-notice" role="status" aria-label="Savant spells notice">
							<p>
								Savant spells are not prepared: {unpreparedSavant.map((spell) => spell.name).join(', ')}. Since the 2024 rules they are only written into your spellbook. Prepare them in
								Manage Spells.
							</p>
							{canManageSpells && (
								<button type="button" aria-label="Manage Spells for Savant spells" onClick={() => setDrawer({ kind: 'manageSpells' })}>
									Manage Spells
								</button>
							)}{' '}
							<button
								type="button"
								onClick={() => {
									dismissSavantNotice(character.id)
									setDismissedSavantNotices((ids) => [...ids, character.id])
								}}
							>
								Dismiss
							</button>
						</div>
					)}
					{spellLoadErrors.map((error) => (
						<p key={error.what} className="error">
							Could not load {error.what}: {error.message}
						</p>
					))}
					{/* S2: a species cantrip grant with no stored pick (a save from before schema 56) — stated rather than left blank (D43/D58). */}
					{raceSpells.notes.map((note) => (
						<p key={note.text} className="sheet__spells-note">
							<UnresolvedValue reason={note.text} />
						</p>
					))}
					{/* D407: The Genie with no stored kind grants no expanded spells. */}
					{hasGenie(character.classes) && character.genieKind === undefined && (
						<p className="sheet__spells-note">
							<UnresolvedValue reason={GENIE_KIND_NOT_CHOSEN} />
						</p>
					)}
					{/* D460: a Divine Soul with no stored affinity grants no affinity spell. */}
					{hasDivineSoul(character.classes) && character.divineSoulAffinity === undefined && (
						<p className="sheet__spells-note">
							<UnresolvedValue reason={AFFINITY_NOT_CHOSEN} />
						</p>
					)}
					{/* D455: the land is play state (D83) — changed here after a Long Rest, no rest check. */}
					{hasLand(character.classes) && (
						<div className="sheet__circle-land">
							<label>
								Land{' '}
								<select
									value={character.play?.circleLand ?? ''}
									disabled={!onEditCircleLand}
									onChange={(event) => onEditCircleLand?.((CIRCLE_LANDS as readonly string[]).includes(event.target.value) ? (event.target.value as CircleLand) : null)}
								>
									<option value="">—</option>
									{CIRCLE_LANDS.map((land) => (
										<option key={land} value={land}>
											{land.replace(/ Land$/, '')}
										</option>
									))}
								</select>
							</label>
							{character.play?.circleLand === undefined && (
								<p className="sheet__spells-note">
									<UnresolvedValue reason={LAND_NOT_CHOSEN} />
								</p>
							)}
						</div>
					)}
					{/* D324: unknown slot maxima say why instead of showing zero slots. */}
					{slotMaximaReason !== null && (
						<p className="sheet__spell-slots-unknown">
							<UnresolvedValue reason={slotMaximaReason} />
						</p>
					)}
					{/* Slice 8e2 (D106): the "cannot tell" case (D43) — a class this app's data has nothing for — replaces that class's notices below rather than showing a count that would silently ignore the gap. */}
					{spellLimits.map((limit) => (
						<Fragment key={`${limit.className}|${limit.classSource}`}>
							{limit.reason !== null && limit.hasChosenSpells && (
								<p className="sheet__spell-limit-unknown">
									<UnresolvedValue reason={limit.reason} />
								</p>
							)}
							{limit.reason === null && !limit.counts && limit.cantripsStored + limit.leveledSpellsStored > 0 && (
								<p className="sheet__spell-count-over">
									Spells from a subclass this {limit.className} no longer has: {limit.cantripsStored + limit.leveledSpellsStored} kept, 0 allowed.
								</p>
							)}
							{/* The count-only notice (D106): which spell is over the limit is unknowable (freely swapped, D104), so only how many is shown — never a guess at which one. */}
							{limit.counts && limit.cantripsStored > limit.counts.cantripCount && (
								<p className="sheet__spell-count-over">
									{multiclassed ? `${limit.className} cantrips` : 'Cantrips'}: {limit.cantripsStored} known, {limit.counts.cantripCount} allowed.
								</p>
							)}
							{limit.counts && limit.leveledSpellsStored > limit.counts.leveledSpellCount && (
								<p className="sheet__spell-count-over">
									{multiclassed ? `${limit.className} spells` : 'Spells'} {limit.counts.label}: {limit.leveledSpellsStored} {limit.counts.label}, {limit.counts.leveledSpellCount} allowed.
								</p>
							)}
						</Fragment>
					))}
				</>
					}
				/>
			)}
			</div>

			<div
				role="tabpanel"
				id="sheet-panel-inventory"
				aria-labelledby="sheet-tab-inventory"
				className={activeTab === 'inventory' ? 'sheet__panel sheet__panel--active' : 'sheet__panel'}
			>
			<InventoryTab
				inventory={character.inventory ?? []}
				currencyCopper={character.currencyCopper ?? 0}
				itemRefs={itemRefs}
				itemRefsError={itemRefsError}
				itemEntryTemplates={itemEntryTemplates}
				attunementLimit={attunementLimit}
				onEditInventory={onEditInventory}
				onManageInventory={onEditInventory || onEditCurrency ? () => setDrawer({ kind: 'manageInventory' }) : undefined}
			/>
			</div>

			<div
				role="tabpanel"
				id="sheet-panel-features"
				aria-labelledby="sheet-tab-features"
				className={activeTab === 'features' ? 'sheet__panel sheet__panel--active' : 'sheet__panel'}
			>
			<FeaturesSection
				groups={featureGroups}
				errors={
					<>
						{grantedFeaturesError && <p className="error">Could not load class and subclass features: {grantedFeaturesError}</p>}
						{classFeatureChoicesError && <p className="error">Could not load class feature choices: {classFeatureChoicesError}</p>}
						{classOptionalFeaturesError && <p className="error">Could not load the options chosen for your class: {classOptionalFeaturesError}</p>}
						{speciesTraitsError && <p className="error">Could not load species traits: {speciesTraitsError}</p>}
					</>
				}
				resourceMaxima={resourceMaxima}
				resourceRecharge={resourceRecharge}
				resourceUses={resourceUses}
				resolverData={resolverData}
				ownTrackers={ownTrackers}
				slotRegainFor={slotRegainFor}
				onRoll={recordRoll}
				onSpendResource={onEditResourceUses ? spendResource : undefined}
				onManageFeats={onAddManualFeat && onRemoveManualFeat ? () => setDrawer({ kind: 'manageFeats' }) : undefined}
			/>
			</div>

			<div
				role="tabpanel"
				id="sheet-panel-extras"
				aria-labelledby="sheet-tab-extras"
				className={activeTab === 'extras' ? 'sheet__panel sheet__panel--active' : 'sheet__panel'}
			>
			<ExtrasTab
				familiar={character.familiar ?? null}
				familiarForms={familiarForms}
				wildShapeForms={storedWildShapeForms}
				classes={character.classes}
				beasts={beasts}
				beastsError={beastsError}
				beastsLoading={beastsLoading}
				onOpenBeast={(beast) => setDrawer({ kind: 'beast', beast, wildShape: true })}
				onOpenFamiliar={(beast) => setDrawer({ kind: 'beast', beast, familiar: true })}
				familiarBonuses={familiarBonuses}
				onManageExtras={canManageExtras ? () => setDrawer({ kind: 'manageExtras' }) : undefined}
				onOpenFamiliarHitPoints={() => setDrawer({ kind: 'familiarHitPoints' })}
				wildShapeTransform={wildShapeTransform}
				chainMaster={chainMaster}
				circleFormsAc={circleFormsArmourClass(grantedFeatures, baseAbilityScores.wisdom.status === 'known' ? baseAbilityScores.wisdom.value.modifier : null)}
			/>
			</div>

			<div
				role="tabpanel"
				id="sheet-panel-actions"
				aria-labelledby="sheet-tab-actions"
				className={activeTab === 'actions' ? 'sheet__panel sheet__panel--active' : 'sheet__panel'}
			>
			{/* D486: the model is play state (D83), changed here after a rest, no rest check. */}
			{hasArmorModel(character.classes) && (
				<div className="sheet__armor-model">
					<label>
						Armor model{' '}
						<select
							value={character.play?.armorModel ?? ''}
							disabled={!onEditArmorModel}
							onChange={(event) => onEditArmorModel?.(ARMOR_MODELS.find((model) => model === event.target.value) ?? null)}
						>
							<option value="">—</option>
							{ARMOR_MODELS.map((model) => (
								<option key={model} value={model}>
									{model}
								</option>
							))}
						</select>
					</label>
					{(character.play?.armorModel === undefined || (itemRefs !== null && modelWeapon === null)) && (
						<p className="sheet__spells-note">
							<UnresolvedValue reason={character.play?.armorModel === undefined ? ARMOR_MODEL_NOT_CHOSEN : ARMOR_NOT_WORN} />
						</p>
					)}
				</div>
			)}
			<ActionsSection
				multiclass={multiclassed}
				attacks={weaponAttacks}
				attacksPerAction={attacksPerAction}
				/* D520: with a weapon in hand its own True Strike line says more than the spell's. */
				spellActions={trueStrikeLines.length > 0 ? spellActions.filter((spell) => spell.name !== TRUE_STRIKE) : spellActions}
				featureActions={featureActions}
				breathWeapon={computeBreathWeapon(
					totalCharacterLevel(character.classes),
					abilityScores.constitution,
					proficiencyBonus,
					damageResponseData?.speciesGrants ?? null,
				)}
				spellGroups={spellGroupRows(
					// D219: an item's bonus-action/reaction spell is listed once, under the character's own entry when it has one.
					[...new Map([...itemSpells.map((spell) => spell.entry), ...combinedSpells].map((entry) => [`${entry.name.toLowerCase()}|${entry.source.toUpperCase()}`, entry])).values()],
					spellDetails,
				)}
				combatActions={visibleCombatActions(combatActions, holdsTwoLightWeapons(heldWeapons))}
				resourceMaxima={resourceMaxima}
				resourceRecharge={resourceRecharge}
				resourceUses={resourceUses}
				resolverData={resolverData}
				loading={itemRefs === null || weaponAttackData === null}
				dataError={weaponAttackDataError}
				onRoll={recordRoll}
				onOpenBreakdown={(key) => setDrawer({ kind: 'action', key })}
				onOpenAttacksPerAction={() => setDrawer({ kind: 'attacksPerAction' })}
				onChooseAttackAbility={onEditInventory ? chooseAttackAbility : undefined}
				ownTrackers={ownTrackers}
				slotRegainFor={slotRegainFor}
				onSpendResource={onEditResourceUses ? spendResource : undefined}
				ammoFor={(ammoType) => ammoEntriesFor(ammoType, character.inventory ?? [], itemRefs ?? [])}
				onSpendAmmo={onEditInventory ? spendAmmoEntry : undefined}
			/>
			</div>

			<div
				role="tabpanel"
				id="sheet-panel-notes"
				aria-labelledby="sheet-tab-notes"
				className={activeTab === 'notes' ? 'sheet__panel sheet__panel--active' : 'sheet__panel'}
			>
				{TEXT_SECTIONS.map(({ field, label }) => (
					<TextSection
						key={`${character.id}|${field}`}
						label={label}
						stored={character[field]}
						onEdit={onEditText ? (text) => onEditText(field, text) : undefined}
					/>
				))}
			</div>
			</div>
			</div>
			</div>

			{mobile && (
				<nav className="sheet__bottom-nav" role="tablist" aria-label="Sheet views">
					{MOBILE_NAV.map((item) => (
						<button
							key={item.id}
							type="button"
							role="tab"
							aria-selected={mobileNavActive === item.id}
							className={mobileNavActive === item.id ? 'sheet__bottom-tab sheet__bottom-tab--active' : 'sheet__bottom-tab'}
							onClick={() => {
								if (item.id === 'stats') {
									setMobileView('stats')
								} else {
									setMobileView('tabs')
									setActiveTab(item.id === 'more' ? (MORE_TABS.includes(activeTab) ? activeTab : 'features') : item.id)
								}
								window.scrollTo(0, 0)
							}}
						>
							{item.label}
						</button>
					))}
				</nav>
			)}

			{/* D163: fixed to the window, so where it sits in the markup decides nothing about the layout. */}
			{drawer?.kind === 'senses' && (
				<Drawer title="Senses" onClose={() => setDrawer(null)}>
					<RuleTextRow texts={ruleTexts} kind="variantrule" name="Passive Perception" label="Passive Perception rule" />
					<DrawerSection title="Passive Perception">
						<CalculatedNumber result={passivePerception} breakdownOpen />
					</DrawerSection>
					<DrawerSection title="Passive Investigation">
						<CalculatedNumber result={passiveInvestigation} breakdownOpen />
					</DrawerSection>
					<DrawerSection title="Passive Insight">
						<CalculatedNumber result={passiveInsight} breakdownOpen />
					</DrawerSection>
					<DrawerSection title="Darkvision">
						{darkvision.status === 'unknown' ? (
							<UnresolvedValue reason={darkvision.reason} />
						) : (
							<>
								<span>{darkvision.value > 0 ? `${darkvision.value} ft.` : 'None'}</span> <ValueBreakdown breakdown={darkvision.breakdown} open />
								{darkvision.value > 0 && <RuleTextRow texts={ruleTexts} kind="sense" name="Darkvision" label="Darkvision rule" />}
							</>
						)}
					</DrawerSection>
					<GrantedSenseSections entries={combinedSenses} texts={ruleTexts} />
					<CustomItemHint />
				</Drawer>
			)}

			{drawer?.kind === 'hitPoints' && (
				<Drawer title="Hit Points" onClose={() => setDrawer(null)}>
					<HitPointsPanel {...hitPointProps} deathSaveRoll={deathSaveRoll} />
				</Drawer>
			)}

			{drawer?.kind === 'shortRest' && (
				<Drawer title="Short Rest" onClose={() => setDrawer(null)}>
					<DrawerSection title="Hit Dice">{hitDiceLine}</DrawerSection>
					{/* D183: the rest itself happens here; closing the drawer any other way leaves the rolls and skips the recovery. */}
					<button
						type="button"
						className="btn--accent btn--finish-rest"
						disabled={!restDataReady}
						title={restDataReady ? undefined : 'Still loading character data'}
						onClick={() => {
							takeShortRest()
							setDrawer(null)
						}}
					>
						<FireIcon />
						Finish Short Rest
					</button>
				</Drawer>
			)}

			{drawer?.kind === 'defenses' && (
				<Drawer title="Defenses" onClose={() => setDrawer(null)}>
					<DamageTypeChoiceSelects offered={damageTypeChoices} chosen={character.play?.damageTypeChoices} onChange={onEditDamageTypeChoice} />
					{hasEnergyBoon && <EnergyBoonSelects chosen={energyResistances} onChange={onEditEnergyResistances} />}
					<DamageResponsesSection
						responses={damageResponses}
						conditionImmunities={conditionImmunities}
						conditionalConditionImmunities={conditionalConditionImmunities}
						loading={itemRefs === null || damageResponseData === null}
						dataError={damageResponseDataError}
					/>
				</Drawer>
			)}

			{drawer?.kind === 'conditions' && (
				<Drawer title="Conditions" onClose={() => setDrawer(null)}>
					<ConditionsPanel
						rules={conditionRules}
						conditions={character.play?.conditions ?? []}
						exhaustion={character.play?.exhaustion ?? 0}
						immunities={conditionImmunities}
						onEditConditions={onEditConditions}
						onEditExhaustion={onEditExhaustion}
					/>
				</Drawer>
			)}

			{drawer?.kind === 'condition' && (
				<Drawer title={drawer.name} onClose={() => setDrawer(null)}>
					<ConditionRuleText rules={conditionRules} name={drawer.name} />
				</Drawer>
			)}

			{drawer?.kind === 'rolls' && (
				<Drawer title="Roll history" onClose={() => setDrawer(null)}>
					<RollHistory entries={rollHistory} />
				</Drawer>
			)}

			{drawer?.kind === 'ability' && (
				<Drawer title={ABILITY_LABELS[drawer.ability]} onClose={() => setDrawer(null)}>
					<AbilityScorePanel result={abilityScores[drawer.ability]} />
				</Drawer>
			)}

			{drawer?.kind === 'action' && (() => {
				const attack = weaponAttacks.find((candidate) => candidate.key === drawer.key)
				const spell = spellActions.find((candidate) => `spell|${candidate.key}` === drawer.key)
				const title = attack?.name ?? spell?.name
				return (
					title !== undefined && (
						<Drawer title={title} onClose={() => setDrawer(null)}>
							<ActionBreakdown attack={attack} spell={spell} />
						</Drawer>
					)
				)
			})()}

			{drawer?.kind === 'attacksPerAction' && (
				<Drawer title="Attacks per Action" onClose={() => setDrawer(null)}>
					<CalculatedNumber result={attacksPerAction} breakdownOpen />
				</Drawer>
			)}

			{drawer?.kind === 'spellcasting' &&
				(() => {
					const source = spellcastingSources.find((candidate) => candidate.key === drawer.key)
					if (!source) return null
					const label = `${source.name} (${ABILITY_LABELS[source.ability]})`
					return (
						<Drawer title={drawer.part === 'attack' ? 'Spell Attack' : 'Save DC'} onClose={() => setDrawer(null)}>
							<DrawerSection title={label}>
								<p className="drawer__value">{drawer.part === 'attack' ? formatModifier(source.spellAttackBonus) : source.spellSaveDC}</p>
								<ValueBreakdown breakdown={drawer.part === 'attack' ? source.spellAttackBreakdown : source.spellSaveDCBreakdown} open />
							</DrawerSection>
						</Drawer>
					)
				})()}

			{drawer?.kind === 'spellSlots' && (
				<Drawer title="Spell Slots" onClose={() => setDrawer(null)}>
					{slotMaximaReason !== null && (
						<DrawerSection title="Spell slots">
							<UnresolvedValue reason={slotMaximaReason} />
						</DrawerSection>
					)}
					{slotMaxima.casterLevel !== null && (
						<DrawerSection title={`Multiclass Spellcaster (caster level ${slotMaxima.casterLevel})`}>
							<p className="drawer__value">
								{slotMaxima.ordinary.flatMap((count, index) => (count > 0 ? [`${ordinalLevel(index + 1)} ${count}`] : [])).join(' · ')}
							</p>
							<ValueBreakdown breakdown={slotMaxima.ordinaryBreakdown} open />
						</DrawerSection>
					)}
					{spellSlotsEntries.map((entry) => (
						<Fragment key={`${entry.className}|${entry.classSource}`}>
							{entry.ordinarySlots && slotMaxima.casterLevel === null && (
								<DrawerSection title={entry.className}>
									<ValueBreakdown breakdown={entry.ordinarySlotsBreakdown ?? []} open />
								</DrawerSection>
							)}
							{/* D11: Pact Magic under its own heading, never a line of the ordinary list. */}
							{entry.pactSlots && (
								<DrawerSection title="Pact Magic">
									<p className="drawer__value">
										{entry.pactSlots.count} slot{entry.pactSlots.count === 1 ? '' : 's'} (level {entry.pactSlots.slotLevel})
									</p>
									<ValueBreakdown breakdown={entry.pactSlotsBreakdown ?? []} open />
								</DrawerSection>
							)}
						</Fragment>
					))}
				</Drawer>
			)}

			{drawer?.kind === 'manageSpells' && onEditSpellChoices && (
				<Drawer title="Manage Spells" onClose={() => setDrawer(null)}>
					{slotMaxima.ordinary.some((count) => count > 0) && (
						<DrawerSection
							title="Spell Slots"
							summary={slotMaxima.ordinary.flatMap((count, index) => (count > 0 ? [`${ordinalLevel(index + 1)} ${count}`] : [])).join(' · ')}
						>
							{slotMaxima.ordinary.map((count, index) => {
								const level = index + 1
								return (
									count > 0 && (
										<div key={level} className="manage-spells__slot-row">
											<span className="manage-spells__slot-label">{sectionLabel(level)}</span>
											<UseBoxes
												name={`level ${level} spell slots`}
												spent={spentSpellSlots.ordinary?.[level] ?? 0}
												max={count}
												recharge="Long Rest"
												onChange={onEditSpentSpellSlots ? (delta) => spendOrdinarySlot(level, count, delta > 0 ? 1 : -1) : undefined}
											/>
										</div>
									)
								)
							})}
						</DrawerSection>
					)}
					{slotMaxima.pact > 0 && (
						<DrawerSection title="Pact Magic" summary={`${ordinalLevel(pactSlotLevel)} ${slotMaxima.pact}`}>
							<div className="manage-spells__slot-row">
								<span className="manage-spells__slot-label">{sectionLabel(pactSlotLevel)}</span>
								<UseBoxes
									name="Pact Magic slots"
									spent={spentSpellSlots.pact ?? 0}
									max={slotMaxima.pact}
									recharge={pactShortRest !== null ? 'Short Rest' : 'Long Rest'}
									onChange={onEditSpentSpellSlots ? (delta) => spendPactSlot(slotMaxima.pact, delta > 0 ? 1 : -1) : undefined}
								/>
							</div>
						</DrawerSection>
					)}
					{managedClasses.map(({ characterClass, counts, holdings, alreadyKnown, savant }) => (
						<ClassSpellsManager
							key={`${characterClass.className}|${characterClass.classSource}`}
							className={characterClass.className}
							classSource={characterClass.classSource}
							classLevel={characterClass.level}
							subclassName={characterClass.subclass}
							cantripCount={counts.cantripCount}
							leveledSpellCount={counts.leveledSpellCount}
							spellSlots={spellSlotsEntries.find((entry) => entry.className === characterClass.className && entry.classSource === characterClass.classSource)}
							featChoices={chosenFeats.map((feat) => ({ name: feat.name, source: feat.source }))}
							holdings={holdings}
							alreadyKnown={alreadyKnown}
							preparedByOther={preparedByOtherClass(preparedGroups, characterClass.className)}
							details={spellDetails}
							resolverData={resolverData}
							onChange={(picks) => onEditSpellChoices(withClassPicks(character.spellChoices ?? [], characterClass.className, characterClass.classSource, picks))}
							affinitySwap={
								onEditDivineSoulSpell && character.divineSoulAffinity && isDivineSoulClass(characterClass) && characterClass.level >= AFFINITY_SWAP_LEVEL
									? {
											affinity: character.divineSoulAffinity,
											value: affinitySwapFor(characterClass, character.divineSoulAffinity, character.divineSoulSpell),
											onChange: onEditDivineSoulSpell,
										}
									: undefined
							}
							spellbook={
								onEditSpellbooks && hasSpellbook(characterClass.className, characterClass.classSource)
									? {
											spells: spellbookSpellsOf(character.spellbooks, characterClass.className, characterClass.classSource),
											onChange: (spells, picks) =>
												onEditSpellbooks(
													// D425: a spell that leaves the book takes its Mastery or Signature mark with it.
													prunedBookPicks(
														withSpellbookSpells(character.spellbooks ?? [], characterClass.className, characterClass.classSource, spells),
														characterClass.className,
														characterClass.classSource,
														[...spells, ...savant],
														characterClass.level,
													).spellbooks,
													picks && withClassPicks(character.spellChoices ?? [], characterClass.className, characterClass.classSource, picks),
												),
											savant,
											bookPicks: {
												wizardLevel: characterClass.level,
												active: wizardBookPicks,
												onChange: (next) => onEditSpellbooks(withClassBookPicks(character.spellbooks ?? [], characterClass.className, characterClass.classSource, next)),
											},
										}
									: undefined
							}
						/>
					))}
				</Drawer>
			)}

			{drawer?.kind === 'manageInventory' && (
				<Drawer title="Manage Inventory" onClose={() => setDrawer(null)}>
					<ManageInventoryPanel
						inventory={character.inventory ?? []}
						currencyCopper={character.currencyCopper ?? 0}
						itemRefs={itemRefs}
						itemRefsError={itemRefsError}
						itemEntryTemplates={itemEntryTemplates}
						attunementLimit={attunementLimit}
						defaultSpellAbility={spellcastingEntries[0] ? itemSpellAbilityOf(spellcastingEntries[0].ability) : null}
						pactOfTheBlade={pactInvocations.pactOfTheBlade}
						improvedPactWeapon={pactInvocations.improvedPactWeapon}
						onEditInventory={onEditInventory}
						onEditCurrency={onEditCurrency}
					/>
				</Drawer>
			)}

			{drawer?.kind === 'manageExtras' && (
				<Drawer title="Manage Extras" onClose={() => setDrawer(null)}>
					<ManageExtrasPanel
						familiar={character.familiar ?? null}
						familiarAvailable={knowsFindFamiliar}
						familiarForms={familiarForms}
						wildShape={wildShapeAccess}
						wildShapeForms={storedWildShapeForms}
						beasts={beasts}
						beastsError={beastsError}
						beastsLoading={beastsLoading}
						onChooseFamiliar={onChooseFamiliar}
						onEditWildShapeForms={onEditWildShapeForms}
					/>
				</Drawer>
			)}

			{drawer?.kind === 'manageFeats' && onAddManualFeat && onRemoveManualFeat && (
				<Drawer title="Manage Feats" onClose={() => setDrawer(null)}>
					<ManageFeatsPanel
						character={character}
						instances={chosenFeats}
						alreadyKnown={featPanelKnown}
						featRows={featureGroups.find((group) => group.kind === 'feats')?.rows ?? []}
						featTexts={featTextEntries}
						abilityScores={Object.fromEntries(Object.entries(baseAbilityScores).flatMap(([ability, score]) => (score.status === 'known' ? [[ability, score.value.score]] : [])))}
						resolverData={resolverData}
						onAdd={onAddManualFeat}
						onRemove={onRemoveManualFeat}
						onEditFeatChoice={onEditFeatChoice}
						onSetInvocationFeat={onSetInvocationFeat}
						onEditAsiIncreases={onEditAsiIncreases}
					/>
				</Drawer>
			)}

			{drawer?.kind === 'familiarHitPoints' && character.familiar && (
				<Drawer title={`${character.familiar.name} — Hit Points`} onClose={() => setDrawer(null)}>
					<FamiliarHitPointsPanel
						hitPoints={familiarExtra?.hitPoints ?? null}
						unresolved={familiarExtra?.problem ?? "The familiar's stat block is not available."}
						onEdit={onEditFamiliarHitPoints}
					/>
				</Drawer>
			)}

			{drawer?.kind === 'beast' && (
				<Drawer title={drawer.beast.name} onClose={() => setDrawer(null)}>
					{drawer.familiar && familiarBonuses.sources.length > 0 && (
						<p className="beast__line">
							<strong>Bonuses from items</strong> {familiarBonusLines(familiarBonuses).join('; ')}
						</p>
					)}
					{drawer.familiar && <p className="beast__note">{familiarAttackNote}</p>}
					{openedFormNotes.map((note) => <p key={note} className="beast__note">{note}</p>)}
					{drawer.wildShape && !openedForm && <UnresolvedValue reason="Your own scores are not complete, so this is the Beast's stat block without your Intelligence, Wisdom, Charisma and proficiencies." />}
					<BeastStatBody
						beast={openedForm?.beast ?? drawer.beast}
						overrides={drawer.familiar ? { kind: familiarKind(drawer.beast) } : openedForm ? { hitPoints: 'your own', initiative: openedForm.initiative } : {}}
					/>
				</Drawer>
			)}

			{drawer?.kind === 'save' && (
				<Drawer title={`${ABILITY_LABELS[drawer.ability]} saving throw`} onClose={() => setDrawer(null)}>
					<RowBreakdown result={savingThrows[drawer.ability]} />
					<RuleTextRow texts={ruleTexts} kind="variantrule" name="Saving Throw" />
				</Drawer>
			)}

			{drawer?.kind === 'skill' && (
				<Drawer title={SKILL_LABELS[drawer.skill]} onClose={() => setDrawer(null)}>
					<RowBreakdown result={shownSkills[drawer.skill]} />
					<RuleTextRow texts={ruleTexts} kind="skill" name={SKILL_LABELS[drawer.skill]} label={`${SKILL_LABELS[drawer.skill]} description`} />
				</Drawer>
			)}

			{drawer?.kind === 'saves' && (
				<Drawer title="Saving throws" onClose={() => setDrawer(null)}>
					<RuleTextRow texts={ruleTexts} kind="variantrule" name="Saving Throw" />
					{ABILITIES.map((ability) => (
						<DrawerSection key={ability} title={ABILITY_LABELS[ability]}>
							<RowBreakdown result={savingThrows[ability]} />
						</DrawerSection>
					))}
					{saveAdvantages.length > 0 && (
						<ul className="sheet__save-advantages">
							{saveAdvantages.map((line, index) => (
								<li key={index}>{line}</li>
							))}
						</ul>
					)}
					<CustomItemHint />
				</Drawer>
			)}

			{drawer?.kind === 'skills' && (
				<Drawer title="Skills" onClose={() => setDrawer(null)}>
					<RuleTextRow texts={ruleTexts} kind="variantrule" name="Skill" />
					<RuleTextRow texts={ruleTexts} kind="variantrule" name="Expertise" />
					{SKILLS.map((skill) => (
						<DrawerSection key={skill} title={SKILL_LABELS[skill]}>
							<RowBreakdown result={shownSkills[skill]} />
							<RuleTextRow texts={ruleTexts} kind="skill" name={SKILL_LABELS[skill]} label={`${SKILL_LABELS[skill]} description`} />
						</DrawerSection>
					))}
					<CustomItemHint />
				</Drawer>
			)}

			{drawer?.kind === 'proficiencies' && (
				<Drawer title="Proficiencies" onClose={() => setDrawer(null)}>
					<RuleTextRow texts={ruleTexts} kind="variantrule" name="Proficiency" />
					{PROFICIENCY_ROWS.map(([category, label]) => (
						<DrawerSection key={category} title={label}>
							{category === 'armor' && <RuleTextRow texts={ruleTexts} kind="variantrule" name="Armor Training" />}
							{category === 'weapons' && <RuleTextRow texts={ruleTexts} kind="variantrule" name="Weapon" />}
							{weaponAttackData === null ? (
								<p>Loading…</p>
							) : weaponAttackData.proficiencies[category].length === 0 ? (
								<p>None</p>
							) : (
								<ul>
									{weaponAttackData.proficiencies[category].map((item) => (
										<li key={item.key}>
											{item.label} — {item.sources.map((source) => source.name).join(', ')}
										</li>
									))}
								</ul>
							)}
							{category === 'tools' && weaponAttackData !== null && onEditToolChoices && (
								<ClassToolSlots
									grants={[
										...classToolGrantsFor(startingClasses, toolsHeldElsewhere(weaponAttackData.proficiencies.tools, startingClasses[0]?.subclass ?? null)),
										...subclassToolGrantsForAll(
											character.classes.filter((cls) => cls !== startingClass),
											(subclass) => toolsHeldElsewhere(weaponAttackData.proficiencies.tools, subclass),
										),
									]}
									value={character.toolChoices ?? []}
									known={weaponAttackData.proficiencies.tools.filter((item) => !item.pending).map((item) => item.label)}
									onChange={onEditToolChoices}
								/>
							)}
							{category === 'languages' && weaponAttackData !== null && onEditLanguages && (
								<FeatureLanguageSlots
									grants={classFeatureLanguageGrantsFor(character.classes)}
									value={(character.languages ?? []).filter((language) => language.grantedBy !== 'automatic' && language.grantedBy !== 'creation')}
									known={weaponAttackData.proficiencies.languages.filter((item) => !item.pending).map((item) => item.label)}
									onChange={(picks) =>
										onEditLanguages([...(character.languages ?? []).filter((language) => language.grantedBy === 'automatic' || language.grantedBy === 'creation'), ...picks])
									}
								/>
							)}
						</DrawerSection>
					))}
					<CustomItemHint />
				</Drawer>
			)}

			{drawer?.kind === 'stat' && drawer.stat === 'proficiency' && (
				<Drawer title="Proficiency bonus" onClose={() => setDrawer(null)}>
					<CalculatedNumber result={proficiencyBonus} format={formatModifier} breakdownOpen />
				</Drawer>
			)}

			{drawer?.kind === 'stat' && drawer.stat === 'initiative' && (
				<Drawer title="Initiative" onClose={() => setDrawer(null)}>
					<CalculatedNumber result={initiative} format={formatModifier} breakdownOpen />
				</Drawer>
			)}

			{drawer?.kind === 'stat' && drawer.stat === 'speed' && (
				<Drawer title="Speed" onClose={() => setDrawer(null)}>
					{speed.status === 'unknown' ? (
						<UnresolvedValue reason={speed.reason} />
					) : (
						<>
							<p className="drawer__value">{formatSpeed(speed.value)}</p>
							<ValueBreakdown breakdown={speed.breakdown} open />
						</>
					)}
				</Drawer>
			)}

			{drawer?.kind === 'stat' && drawer.stat === 'armour' && (
				<Drawer title="Armour Class" onClose={() => setDrawer(null)}>
					{armourClass.status === 'unknown' ? (
						<UnresolvedValue reason={armourClass.reason} />
					) : (
						<>
							<p className="drawer__value">{armourClass.value.value}</p>
							<ValueBreakdown breakdown={armourClass.breakdown} open />
							<ArmourClassNotes armourClass={armourClass.value} attackersDisadvantage={itemAttackersDisadvantageLines(character.inventory ?? [], itemRefs ?? [], 'you')} formulaError={acFormulaKeysError} />
						</>
					)}
				</Drawer>
			)}
		</article>
		<RollToast showRef={toastRef} />
		</RollModeContext.Provider>
	)
}

export default CharacterSheet
