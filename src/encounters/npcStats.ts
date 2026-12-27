import { ABILITIES } from '../abilities/abilityScores'
import { computeArmourClass } from '../calculation/armourClass'
import { computeInitiative } from '../calculation/initiative'
import { flatBonusesByTarget } from '../calculation/itemFlatBonuses'
import { totalCharacterLevel } from '../calculation/characterLevel'
import { computeSavingThrows } from '../calculation/savingThrows'
import { characterSpellSlotMaxima, spentSpellSlotsWithinMaxima, type CharacterSpellSlotMaxima } from '../calculation/spellSlots'
import { loadCharacterMaxHp } from '../hitPoints/hpDefault'
import { loadItemRefs } from '../inventory/inventoryData'
import type { AbilityKey } from '../monsters/monsterData'
import { buildEquippedGear, hasMageArmor, loadAcFormulaKeys } from '../sheet/armourClassData'
import { loadCombinedSpells } from '../sheet/combinedSpells'
import { buildItemAbilityGrants } from '../sheet/itemAbilityScoreData'
import { buildItemFlatBonusGrants } from '../sheet/itemFlatBonusData'
import { buildItemProficiencyGrants, itemAttackersDisadvantageLines } from '../sheet/itemProficiencyData'
import { characterConditionImmunities, concentrationReminderLines, saveAdvantages, saveAdvantagesFor } from '../sheet/saveAdvantages'
import type { SaveAdvantage } from '../sheet/saveAdvantageTypes'
import { loadGrantedClassFeatures } from '../sheet/grantedClassFeatures'
import { loadFeatEffectEntries, loadSavingThrowClassData } from '../sheet/sheetData'
import { loadWeaponAttackData } from '../sheet/weaponAttackData'
import { loadSpellSlotsClassData } from '../spells/spellSlotsClassData'
import type { Character } from '../storage/character'
import { SAVE_ABILITIES } from './combat'

export interface NpcSave {
	bonus: number | null
	proficient: boolean
}

/** D438: the sheet's own numbers, from the same calculation calls CharacterSheet makes. null = the sheet cannot compute it either. */
export interface NpcStats {
	ac: number | null
	initiative: number | null
	/** The sheet only notes it; the fight rolls two d20, as for a monster (D489). */
	initiativeAdvantage: boolean
	saves: Record<AbilityKey, NpcSave>
	maxHp: number | null
	slots: CharacterSpellSlotMaxima | null
	/** What the sheet lists under Saving Throws. */
	saveAdvantages: SaveAdvantage[]
	/** The lines of the sheet's Concentration reminder. */
	concentrationLines: string[]
	conditionImmunities: string[]
	/** What the sheet lists under Armour Class (D526). */
	attackersDisadvantage: string[]
	/** Evasion from Monk 7 or Rogue 7. */
	evasion: boolean
}

export async function loadNpcStats(character: Character): Promise<NpcStats> {
	const [itemRefs, classData, feats, spells, maxHp, slotData, weaponData, features] = await Promise.all([
		loadItemRefs(),
		loadSavingThrowClassData(),
		loadFeatEffectEntries(),
		loadCombinedSpells(character),
		loadCharacterMaxHp(character),
		loadSpellSlotsClassData(),
		loadWeaponAttackData(character),
		loadGrantedClassFeatures(character),
	])
	const inventory = character.inventory ?? []
	const acFormulaKeys = await loadAcFormulaKeys(character, hasMageArmor(spells))
	const itemAbilityGrants = buildItemAbilityGrants(inventory, itemRefs)
	const itemFlatBonuses = flatBonusesByTarget(buildItemFlatBonusGrants(inventory, itemRefs), totalCharacterLevel(character.classes))
	const savingThrows = computeSavingThrows(
		character,
		classData,
		feats,
		itemFlatBonuses.savingThrow,
		itemFlatBonuses.savingThrowFor,
		buildItemProficiencyGrants(inventory, itemRefs),
		itemAbilityGrants,
	)
	const initiative = computeInitiative(character, feats, [...itemFlatBonuses.abilityCheck, ...itemFlatBonuses.initiative], itemAbilityGrants)
	const ac = computeArmourClass(character, buildEquippedGear(inventory, itemRefs, weaponData.proficiencies.armor.map((entry) => entry.key)), acFormulaKeys, feats, itemFlatBonuses.armourClass, itemAbilityGrants)
	const saves = Object.fromEntries(
		SAVE_ABILITIES.map((key, index) => {
			const save = savingThrows[ABILITIES[index]]
			return [key, save.status === 'known' ? { bonus: save.value.modifier, proficient: save.value.status === 'proficient' } : { bonus: null, proficient: false }]
		}),
	) as Record<AbilityKey, NpcSave>
	const slots = characterSpellSlotMaxima(character, slotData)
	const advantages = saveAdvantages(character, itemRefs, feats)
	return {
		ac: ac.status === 'known' ? ac.value.value : null,
		initiative: initiative.status === 'known' ? initiative.value : null,
		initiativeAdvantage: initiative.status === 'known' && initiative.breakdown.some((row) => row.note === 'Advantage on Initiative rolls'),
		saves,
		maxHp: maxHp.status === 'known' ? maxHp.value : null,
		slots: slots.status === 'known' ? slots.value : null,
		saveAdvantages: advantages,
		concentrationLines: concentrationReminderLines(character, advantages),
		conditionImmunities: characterConditionImmunities(character, itemRefs, feats, weaponData.featureNames).map(({ condition }) => condition),
		attackersDisadvantage: itemAttackersDisadvantageLines(inventory, itemRefs, 'this NPC'),
		evasion: features.some((feature) => feature.name === 'Evasion'),
	}
}

/** How the sheet's advantages change one save of an NPC (D517). `cancelled`: a Restrained creature has Disadvantage on Dexterity saves, so one d20 is rolled. */
export function npcSaveMode(stats: Pick<NpcStats, 'saveAdvantages'> | undefined, ability: AbilityKey, conditions: readonly string[]): { mode: 'normal' | 'advantage' | 'cancelled' | 'ask'; lines: string[] } {
	const { certain, sometimes } = saveAdvantagesFor(stats?.saveAdvantages ?? [], ABILITIES[SAVE_ABILITIES.indexOf(ability)], conditions)
	const restrained = ability === 'dex' && conditions.includes('Restrained')
	if (certain.length > 0) return { mode: restrained ? 'cancelled' : 'advantage', lines: certain.map(({ line }) => line) }
	return sometimes.length > 0 && !restrained ? { mode: 'ask', lines: sometimes.map(({ line }) => line) } : { mode: 'normal', lines: [] }
}

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th']

/** "Slots used: 1st 1/4 · 2nd 0/3 · Pact 3rd 0/2" (D470); null = no slots, or the sheet cannot work them out. */
export function slotLine(character: Character, slots: CharacterSpellSlotMaxima | null): string | null {
	if (!slots) return null
	const spent = spentSpellSlotsWithinMaxima(character.play?.spentSpellSlots, slots)
	const parts = slots.ordinary.flatMap((max, index) => (max > 0 ? [`${ORDINALS[index]} ${spent?.ordinary?.[index + 1] ?? 0}/${max}`] : []))
	if (slots.pact > 0) parts.push(`Pact ${ORDINALS[slots.pactSlotLevel - 1]} ${spent?.pact ?? 0}/${slots.pact}`)
	return parts.length > 0 ? `Slots used: ${parts.join(' · ')}` : null
}

/** "Fighter 3 / Wizard 2". */
export function classLine(character: Character): string {
	return character.classes.map((c) => `${c.className} ${c.level}`).join(' / ')
}
