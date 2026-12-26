/*
 * D70 hand table: the damage responses a class or subclass feature grants.
 *
 * class-features.json and subclass-features.json carry NO structured field for
 * this — not `resist`, not `immune`, not anything (this slice's survey,
 * scripts/investigate-damage-responses.js, found zero matching keys across all
 * 302 class features and all 786 subclass features). Every one of them states
 * it in a sentence, and D21 does not parse prose, so the ones below are
 * transcribed by hand with the feature's own words quoted beside them.
 *
 * SCOPE, settled with Daniel this session: Rage plus the grants that apply
 * UNCONDITIONALLY. The survey found 35 prose entries; the ones here are
 * unambiguous. Four groups are deliberately left out, because
 * transcribing them would state something the app cannot stand behind:
 *
 *  - The damage type depends on a choice nothing stores — Storm Herald's
 *    Desert/Sea/Tundra (aura environment), The Genie's Elemental Gift (patron
 *    kind). Listing all of a feature's
 *    branches would claim resistances the character does not have. Nature's
 *    Ward left this group once the land was stored (D455): see damageTypesByLand.
 *    The features in damageTypeChoices.ts left it with D473: see chosenType.
 *  - The text describes an OBJECT's immunity, not the character's — Eldritch
 *    Cannon, Genie's Vessel, and the 11 items whose prose is a summoned
 *    object's statblock.
 *  - Rage of the Wilds — its resistance depends on a Bear/Eagle/Wolf pick that
 *    nothing stores (D198). The other conditional ones (Superior Defense, Umbral
 *    Form, Full of Stars, Aura of Warding, Rage of the Gods) are below, shown
 *    with a condition and never counted (D76). Boon of the Night Spirit is a
 *    feat, so it lives in FEAT_DAMAGE_RESPONSES.
 *  - Rules that IGNORE resistance rather than grant it — Poisoner, Envenom
 *    Weapons, Magic Arrow, Boon of Irresistible Offense.
 *
 * Matched by feature NAME against the names the character has actually reached
 * (src/sheet/weaponAttackData.ts's featureNamesFor), the same way
 * src/attacks/extraAttackData.ts matches Extra Attack.
 */

import { DAMAGE_TYPES, type DamageResponseKind } from '../calculation/damageResponses'
import type { CircleLand } from '../storage/character'

/** "All damage except X" as the explicit list the grant model needs. */
export function allDamageExcept(...excluded: string[]): string[] {
	return DAMAGE_TYPES.filter((type) => !excluded.includes(type))
}

export interface FeatureDamageResponse {
	/** Exactly as class-features.json / subclass-features.json spell it. */
	feature: string
	/** Shown beside the feature name so the sheet says where it came from. */
	origin: string
	kind: DamageResponseKind
	damageTypes: string[]
	/** Read instead of `damageTypes` when the type follows the Circle of the Land's current land (D455). */
	damageTypesByLand?: Record<CircleLand, string[]>
	/** Read instead of `damageTypes` when the player picks the type (D473, damageTypeChoices.ts). */
	chosenType?: true
	/** Set only for a response the app cannot see the state of; shown, never counted (D76). */
	condition?: string
	/** The feature's own sentence, PHB 2024 — the authority for the row above it. */
	quote: string
}

export const FEATURE_DAMAGE_RESPONSES: readonly FeatureDamageResponse[] = [
	{
		feature: 'Rage',
		origin: 'Barbarian',
		kind: 'resistance',
		damageTypes: ['bludgeoning', 'piercing', 'slashing'],
		condition: 'while your Rage is active',
		quote: 'Damage Resistance. You have Resistance to Bludgeoning, Piercing, and Slashing damage.',
	},
	{
		feature: 'Superior Defense',
			origin: 'Monk',
			kind: 'resistance',
			damageTypes: allDamageExcept('force'),
			condition: 'while Superior Defense is active (3 Focus Points, 1 minute or until Incapacitated)',
			quote: 'During that time, you have Resistance to all damage except Force damage.',
		},
		{
			feature: 'Umbral Form',
			origin: 'Sorcerer (Shadow Sorcery)',
			kind: 'resistance',
			damageTypes: allDamageExcept('force', 'radiant'),
			condition: 'while Umbral Form is active (requires Innate Sorcery)',
			quote: 'You have Resistance to all damage except Force and Radiant damage.',
		},
		{
			feature: 'Full of Stars',
			origin: 'Druid (Circle of the Stars)',
			kind: 'resistance',
			damageTypes: ['bludgeoning', 'piercing', 'slashing'],
			condition: 'while in your Starry Form',
			quote: 'While in your Starry Form, you become partially incorporeal, giving you Resistance to Bludgeoning, Piercing, and Slashing damage.',
		},
		{
			feature: 'Aura of Warding',
			origin: 'Paladin (Oath of the Ancients)',
			kind: 'resistance',
			damageTypes: ['necrotic', 'psychic', 'radiant'],
			condition: 'while in your Aura of Protection',
			quote: 'you and your allies have Resistance to Necrotic, Psychic, and Radiant damage while in your Aura of Protection.',
		},
		{
			feature: 'Rage of the Gods',
			origin: 'Barbarian (Path of the Zealot)',
			kind: 'resistance',
			damageTypes: ['necrotic', 'psychic', 'radiant'],
			condition: 'while in Rage of the Gods form (1/Long Rest, only while raging)',
			quote: 'You have Resistance to Necrotic, Psychic, and Radiant damage.',
		},
		{
			feature: 'Chemical Mastery',
		origin: 'Artificer (Alchemist)',
		kind: 'resistance',
		damageTypes: ['acid', 'poison'],
		quote: 'Chemical Resistance. You gain Resistance to Acid damage and Poison damage.',
	},
	{
		feature: 'Soul of the Forge',
		origin: 'Cleric (Forge Domain)',
		kind: 'resistance',
		damageTypes: ['fire'],
		quote: 'You gain resistance to fire damage.',
	},
	{
		feature: 'Saint of Forge and Fire',
		origin: 'Cleric (Forge Domain)',
		kind: 'immunity',
		damageTypes: ['fire'],
		quote: 'You gain immunity to fire damage.',
	},
	{
		feature: 'Avatar of Battle',
		origin: 'Cleric (War Domain)',
		kind: 'resistance',
		damageTypes: ['bludgeoning', 'piercing', 'slashing'],
		quote: 'You gain Resistance to Bludgeoning, Piercing, and Slashing damage.',
	},
	{
		feature: 'Stormborn',
		origin: 'Druid (Circle of the Sea)',
		kind: 'resistance',
		damageTypes: ['cold', 'lightning', 'thunder'],
		quote: 'Resistance. You have Resistance to Cold, Lightning, and Thunder damage.',
		condition: 'while your Wrath of the Sea is active',
	},
	{
		feature: "Nature's Ward",
		origin: 'Druid (Circle of the Land)',
		kind: 'resistance',
		damageTypes: [],
		damageTypesByLand: { 'Arid Land': ['fire'], 'Polar Land': ['cold'], 'Temperate Land': ['lightning'], 'Tropical Land': ['poison'] },
		quote: "you have Resistance to a damage type associated with your current land choice in the Circle Spells feature, as shown in the Nature's Ward table.",
	},
	{
		feature: 'Guarded Mind',
		origin: 'Fighter (Psi Warrior)',
		kind: 'resistance',
		damageTypes: ['psychic'],
		quote: 'You have Resistance to Psychic damage.',
	},
	{
		feature: 'Psychic Defenses',
		origin: 'Sorcerer (Aberrant Mind)',
		kind: 'resistance',
		damageTypes: ['psychic'],
		quote: 'You have Resistance to Psychic damage, and you have Advantage on saving throws to avoid or end the Charmed or Frightened condition.',
	},
	{
		feature: 'Heart of the Storm',
		origin: 'Sorcerer (Storm Sorcery)',
		kind: 'resistance',
		damageTypes: ['lightning', 'thunder'],
		quote: 'You gain resistance to lightning and thunder damage.',
	},
	{
		feature: 'Wind Soul',
		origin: 'Sorcerer (Storm Sorcery)',
		kind: 'immunity',
		damageTypes: ['lightning', 'thunder'],
		quote: 'You gain immunity to lightning and thunder damage.',
	},
	{
		feature: 'Oceanic Soul',
		origin: 'Warlock (The Fathomless)',
		kind: 'resistance',
		damageTypes: ['cold'],
		quote: 'You gain resistance to cold damage.',
	},
	{
		feature: 'Radiant Soul',
		origin: 'Warlock (The Celestial)',
		kind: 'resistance',
		damageTypes: ['radiant'],
		quote: 'You have Resistance to Radiant damage.',
	},
	{
		feature: 'Thought Shield',
		origin: 'Warlock (Great Old One)',
		kind: 'resistance',
		damageTypes: ['psychic'],
		quote: 'You also have Resistance to Psychic damage.',
	},
	{
		feature: 'Frozen Haunt',
		origin: 'Ranger (Winter Walker)',
		kind: 'immunity',
		damageTypes: ['cold'],
		condition: "while in your Frozen Haunt form (cast with Hunter's Mark)",
		quote: 'while you are in this form, you gain the following benefits. [...] You have Immunity to Cold damage.',
	},
	{
		feature: "Djinni's Escape",
		origin: 'Paladin (Oath of the Noble Genies)',
		kind: 'resistance',
		damageTypes: ['bludgeoning', 'piercing', 'slashing'],
		condition: "while in the form of Djinni's Escape (until the end of your next turn)",
		quote: 'While in this form, you have Resistance to Bludgeoning, Piercing, and Slashing damage',
	},
	{
		feature: 'Invincible Conqueror',
		origin: 'Paladin (Oath of Conquest)',
		kind: 'resistance',
		damageTypes: allDamageExcept(),
		condition: "while Invincible Conqueror is active (1 minute, 1/Long Rest)",
		quote: 'You have resistance to all damage.',
	},
	{
		feature: 'Emissary of Redemption',
		origin: 'Paladin (Oath of Redemption)',
		kind: 'resistance',
		damageTypes: allDamageExcept(),
		condition: "against damage dealt by other creatures",
		quote: 'You have resistance to all damage dealt by other creatures (their attacks, spells, and other effects).',
	},
	{
		feature: 'Frigid Explorer',
		origin: 'Ranger (Winter Walker)',
		kind: 'resistance',
		damageTypes: ['cold'],
		quote: 'You have Resistance to Cold damage.',
	},
	{
		feature: 'Necrotic Husk',
		origin: 'Warlock (Undead Patron)',
		kind: 'resistance',
		damageTypes: ['necrotic'],
		quote: 'You have Resistance to Necrotic damage.',
	},
	{
		feature: 'Necrotic Husk',
		origin: 'Warlock (Undead Patron)',
		kind: 'immunity',
		damageTypes: ['necrotic'],
		condition: "while using your Form of Dread",
		quote: 'While using your Form of Dread, you have Immunity to Necrotic damage.',
	},
	{
		feature: 'Superior Dread',
		origin: 'Warlock (Undead Patron)',
		kind: 'resistance',
		damageTypes: ['bludgeoning', 'piercing', 'slashing'],
		condition: "while using your Form of Dread",
		quote: 'You have Resistance to Bludgeoning, Piercing, and Slashing damage.',
	},
	{
		feature: 'Spell Resistance',
		origin: 'Wizard (Abjurer)',
		kind: 'resistance',
		damageTypes: allDamageExcept(),
		condition: "against damage from spells",
		quote: 'you have Resistance to the damage of spells.',
	},
	{
		feature: 'Arcane Conduit',
		origin: 'Paladin (Oath of the Spelldrinker)',
		kind: 'resistance',
		damageTypes: allDamageExcept(),
		condition: "against damage from spells, while Arcane Conduit is active (1 minute)",
		quote: 'You have resistance to damage from spells',
	},
	{
		feature: 'Elemental Affinity',
		origin: 'Sorcerer (Draconic Sorcery)',
		kind: 'resistance',
		damageTypes: [],
		chosenType: true,
		quote: 'Choose one of those types: Acid, Cold, Fire, Lightning, or Poison. You have Resistance to that damage type',
	},
	{
		feature: 'Fiendish Resilience',
		origin: 'Warlock (Fiend Patron)',
		kind: 'resistance',
		damageTypes: [],
		chosenType: true,
		quote: 'Choose one damage type, other than Force, whenever you finish a Short Rest or Long Rest. You have Resistance to that damage type until you choose a different one with this feature.',
	},
	{
		feature: 'Aura of Elemental Shielding',
		origin: 'Paladin (Oath of the Noble Genies)',
		kind: 'resistance',
		damageTypes: [],
		chosenType: true,
		condition: 'while in your Aura of Protection',
		quote: 'You and your allies have Resistance to that damage type while in your Aura of Protection.',
	},
	{
		feature: 'Dread Allegiance',
		origin: 'Rogue (Scion of the Three)',
		kind: 'resistance',
		damageTypes: [],
		chosenType: true,
		quote: 'Choose one of the Dead Three: Bane, Bhaal, or Myrkul. You gain Resistance to one type of damage and the ability to cast a cantrip',
	},
	{
		feature: 'Elemental Epitome',
		origin: 'Monk (Warrior of the Elements)',
		kind: 'resistance',
		damageTypes: [],
		chosenType: true,
		condition: 'while your Elemental Attunement is active',
		quote: 'You gain Resistance to one of the following damage types of your choice: Acid, Cold, Fire, Lightning, or Thunder.',
	},
	// D369: homebrew TGS2, same unconditional rule as the rest of the table.
	{
		feature: 'Infernal Warrior',
		origin: 'Barbarian (Path of the Infernal)',
		kind: 'resistance',
		damageTypes: ['fire'],
		quote: 'You gain resistance to fire damage.',
	},
	{
		feature: 'Windswept',
		origin: 'Ranger (Rocborne)',
		kind: 'resistance',
		damageTypes: ['cold'],
		quote: "In addition, you have resistance to cold damage, and you're acclimated to high altitudes, including elevations above 20,000 feet.",
	},
]

/**
 * D198: feats whose damage response is prose-only. feats.json carries a
 * structured `resist` on Boon of Energy Resistance alone; scripts/investigate-
 * conditional-responses.js found Boon of the Night Spirit the only other feat
 * granting one (Elemental Adept, Poisoner, Touch of Death, Boon of Irresistible
 * Offense ignore resistance instead). Matched by feat name against featInstances.
 */
export interface FeatDamageResponse {
	feat: string
	kind: DamageResponseKind
	damageTypes: string[]
	condition?: string
	quote: string
}

export const FEAT_DAMAGE_RESPONSES: readonly FeatDamageResponse[] = [
	{
		feat: 'Boon of the Night Spirit',
		kind: 'resistance',
		damageTypes: allDamageExcept('psychic', 'radiant'),
		condition: 'while within Dim Light or Darkness',
		quote: 'While within Dim Light or Darkness, you have Resistance to all damage except Psychic and Radiant damage.',
	},
]

/** The table's entries for the feature names a character has reached. A name the table does not record grants nothing — never a guess. */
export function featureDamageResponsesAmong(featureNames: readonly string[]): FeatureDamageResponse[] {
	const reached = new Set(featureNames)
	return FEATURE_DAMAGE_RESPONSES.filter((entry) => reached.has(entry.feature))
}

/** Condition immunities a feature states only in prose, matched by feature name like the table above. `onlyWhile` marks one the sheet cannot see the state of; shown, never counted (D76). Conditions are spelled as CUSTOM_CONDITION_NAMES has them. */
export const FEATURE_CONDITION_IMMUNITIES: readonly { feature: string; origin: string; conditions: string[]; onlyWhile?: string; quote: string }[] = [
	{ feature: "Nature's Ward", origin: 'Druid (Circle of the Land)', conditions: ['Poisoned'], quote: 'You are immune to the Poisoned condition' },
	{ feature: 'Beguiling Defenses', origin: 'Warlock (Archfey Patron)', conditions: ['Charmed'], quote: 'You are immune to the Charmed condition.' },
	{ feature: 'Chemical Mastery', origin: 'Artificer (Alchemist)', conditions: ['Poisoned'], quote: 'You also gain Immunity to the Poisoned condition.' },
	{ feature: 'Inspiring Commander', origin: 'Fighter (Banneret)', conditions: ['Charmed', 'Frightened'], quote: 'You have Immunity to the Charmed and Frightened conditions.' },
	{ feature: 'Ancient Might', origin: 'Ranger (Hollow Warden)', conditions: ['Exhaustion'], quote: 'You have Immunity to the Exhaustion condition.' },
	{ feature: 'Aura of Courage', origin: 'Paladin', conditions: ['Frightened'], onlyWhile: 'while in your Aura of Protection', quote: 'You and your allies have Immunity to the Frightened condition while in your Aura of Protection.' },
	{ feature: 'Aura of Devotion', origin: 'Paladin (Oath of Devotion)', conditions: ['Charmed'], onlyWhile: 'while in your Aura of Protection', quote: 'You and your allies have Immunity to the Charmed condition while in your Aura of Protection.' },
	{ feature: 'Mindless Rage', origin: 'Barbarian (Path of the Berserker)', conditions: ['Charmed', 'Frightened'], onlyWhile: 'while your Rage is active', quote: 'You have Immunity to the Charmed and Frightened conditions while your Rage is active.' },
	{ feature: 'Form of Dread', origin: 'Warlock (Undead Patron)', conditions: ['Frightened'], onlyWhile: 'while using your Form of Dread', quote: 'You have Immunity to the Frightened condition.' },
	{ feature: "Djinni's Escape", origin: 'Paladin (Oath of the Noble Genies)', conditions: ['Grappled', 'Prone', 'Restrained'], onlyWhile: "while in the form of Djinni's Escape (until the end of your next turn)", quote: 'While in this form, [...] you have Immunity to the Grappled, Prone, and Restrained conditions.' },
	{ feature: 'Frozen Haunt', origin: 'Ranger (Winter Walker)', conditions: ['Grappled', 'Prone', 'Restrained'], onlyWhile: "while in your Frozen Haunt form (cast with Hunter's Mark)", quote: 'You have Immunity to the Grappled, Prone, and Restrained conditions.' },
]
