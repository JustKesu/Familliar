import type { FeatChoiceDetails } from '../storage/character'

/** D495. XPHB Weapon Master: "the mastery property of one kind of Simple or Martial weapon of your choice, provided you have proficiency with it". Prose only in the data. */
export function isWeaponMasterFeat(feat: { name: string; source: string }): boolean {
	return feat.name === 'Weapon Master' && feat.source === 'XPHB'
}

/** The weapon kinds the character's feats let them use the mastery property of. */
export function featMasteryWeapons(instances: readonly ({ name: string; source: string } & FeatChoiceDetails)[]): string[] {
	return instances.flatMap((instance) => (isWeaponMasterFeat(instance) && instance.masteryWeapon ? [instance.masteryWeapon] : []))
}
