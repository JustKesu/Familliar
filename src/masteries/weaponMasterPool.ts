import { itemWeaponGrants } from '../calculation/itemProficiencies'
import { loadDataFile } from '../dataLoader/dataLoader'
import { backgroundOriginFeatFrom, loadBackgroundOriginFeatLinks } from '../featAsi/featInstances'
import { loadItemRefs } from '../inventory/inventoryData'
import { buildItemProficiencyGrants } from '../sheet/itemProficiencyData'
import type { Character } from '../storage/character'
import { extractFeatWeaponProficiencyEntries, weaponProficiencyGrantsFor } from '../weapons/weaponProficiency'
import { proficientMasteryWeapons, type MasteryWeapon } from './masteryData'

export type WeaponMasterPool = (character: Character) => MasteryWeapon[]

/** The weapons Weapon Master may name, by the same proficiency grants the sheet's attacks use (loadWeaponAttackData). */
export async function loadWeaponMasterPool(): Promise<WeaponMasterPool> {
	const [items, classes, feats, links, itemRefs] = await Promise.all([
		loadDataFile('data/items.json'),
		loadDataFile('data/classes.json'),
		loadDataFile('data/feats.json'),
		loadBackgroundOriginFeatLinks(),
		loadItemRefs(),
	])
	const featEntries = extractFeatWeaponProficiencyEntries(feats)
	return (character) => {
		const originFeat = character.background?.originFeatOverride ?? backgroundOriginFeatFrom(links, character.background)
		return proficientMasteryWeapons(items, [
			...weaponProficiencyGrantsFor(character, classes, featEntries, originFeat),
			...itemWeaponGrants(buildItemProficiencyGrants(character.inventory ?? [], itemRefs)),
		])
	}
}
