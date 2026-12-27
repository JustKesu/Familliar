import type { Ability } from '../abilities/abilityScores'
import type { Character } from '../storage/character'
import { hasClassFeatureChoice } from './featureGrants'
import { plainText } from './resources'

/** What the rows below read; the level is always the level in the row's own class, never the total. */
export interface FeatureValueContext {
	level: number
	modifiers: Partial<Record<Ability, number>>
	martialArtsDie: string | null
	bardicDie: string | null
}

export interface FeatureValue {
	/** "2d6 + 3 radiant": a leading dice expression is rollable, anything else is text. */
	line: string
	/** The word the roll is named with: "Sneak Attack damage", "Second Wind healing". */
	roll: string
}

interface FeatureValueRow {
	name: string
	className: string
	/** The subclass's short name, as the feature records carry it. */
	subclass?: string
	/** The rule in the record's own text; a record that does not say it (another edition) gets no value. */
	says: RegExp
	value: (context: FeatureValueContext) => FeatureValue | null
}

/** The last step reached, from [level, value] pairs. */
function stepped<T>(level: number, steps: readonly (readonly [number, T])[]): T | null {
	return steps.filter(([from]) => level >= from).pop()?.[1] ?? null
}

function dice(expression: string | null, flat: number | undefined, label: string, roll: string): FeatureValue | null {
	if (expression === null || flat === undefined) return null
	const modifier = flat === 0 ? '' : ` ${flat < 0 ? '−' : '+'} ${Math.abs(flat)}`
	return { line: `${expression}${modifier}${label ? ` ${label}` : ''}`, roll }
}

const rageDamage = (level: number): number => (level >= 16 ? 4 : level >= 9 ? 3 : 2)
const sneakDice = (level: number): string => `${Math.ceil(level / 2)}d6`
// Psi Warrior's and Soulknife's tables hold the same sizes.
const energyDie = (level: number): string | null => stepped(level, [[3, '1d6'], [5, '1d8'], [11, '1d10'], [17, '1d12']])
const steps = (label: string, table: readonly (readonly [number, string])[], roll = 'damage') => ({ level }: FeatureValueContext) => dice(stepped(level, table), 0, label, roll)

/**
 * D505: dice and numbers that grow with a class level and stand in prose or a class table.
 * featureValues.test.ts checks every row against the generated data.
 */
export const FEATURE_VALUES: readonly FeatureValueRow[] = [
	{ name: 'Rage', className: 'Barbarian', says: /shown in the Rage Damage column/, value: ({ level }) => ({ line: `+${rageDamage(level)} damage`, roll: 'damage' }) },
	{ name: 'Brutal Strike', className: 'Barbarian', says: /takes an extra 1d10 damage/, value: steps('extra damage', [[9, '1d10'], [17, '2d10']]) },
	{ name: 'Frenzy', className: 'Barbarian', subclass: 'Berserker', says: /number of d6s equal to your Rage Damage bonus/, value: ({ level }) => dice(`${rageDamage(level)}d6`, 0, 'extra damage', 'damage') },
	{ name: 'Divine Fury', className: 'Barbarian', subclass: 'Zealot', says: /1d6 plus half your Barbarian level \(round down\)/, value: ({ level }) => dice('1d6', Math.floor(level / 2), 'necrotic or radiant', 'damage') },
	{ name: 'Warrior of the Gods', className: 'Barbarian', subclass: 'Zealot', says: /pool of four d12s/, value: () => dice('1d12', 0, 'healing per die', 'healing') },
	{ name: 'Spirit Shield', className: 'Barbarian', subclass: 'Ancestral Guardian', says: /reduce that damage by 2d6/, value: steps('less damage', [[6, '2d6'], [10, '3d6'], [14, '4d6']], 'reduction') },
	{ name: 'Hellfire Claw', className: 'Barbarian', subclass: 'Infernal', says: /increasing to 1d8 at 6th level, 1d10 at 10th level, and 1d12 at 14th level/, value: steps('fire', [[3, '1d6'], [6, '1d8'], [10, '1d10'], [14, '1d12']]) },
	{ name: 'Bardic Inspiration', className: 'Bard', says: /Bardic Inspiration die, which is a d6/, value: ({ bardicDie }) => dice(bardicDie, 0, '', 'die') },
	{ name: 'Psychic Blades', className: 'Bard', subclass: 'Whispers', says: /increasing to 3d6 at 5th level, 5d6 at 10th level, and 8d6 at 15th level/, value: steps('psychic', [[3, '2d6'], [5, '3d6'], [10, '5d6'], [15, '8d6']]) },
	{ name: 'Divine Spark', className: 'Cleric', says: /levels 7 \(2d8\), 13 \(3d8\), and 18 \(4d8\)/, value: ({ level, modifiers }) => dice(stepped(level, [[2, '1d8'], [7, '2d8'], [13, '3d8'], [18, '4d8']]), modifiers.wisdom, 'healing or damage', 'roll') },
	{ name: 'Sear Undead', className: 'Cleric', says: /number of d8s equal to your Wisdom modifier/, value: ({ modifiers }) => dice(modifiers.wisdom === undefined ? null : `${Math.max(1, modifiers.wisdom)}d8`, 0, 'radiant', 'damage') },
	{ name: 'Preserve Life', className: 'Cleric', subclass: 'Life', says: /equal to five times your Cleric level/, value: ({ level }) => ({ line: `${5 * level} Hit Points to divide`, roll: 'healing' }) },
	{ name: 'Radiance of the Dawn', className: 'Cleric', subclass: 'Light', says: /2d10 plus your Cleric level/, value: ({ level }) => dice('2d10', level, 'radiant', 'damage') },
	{ name: "Land's Aid", className: 'Druid', subclass: 'Land', says: /levels 10 \(3d6\) and 14 \(4d6\)/, value: steps('necrotic and healing', [[3, '2d6'], [10, '3d6'], [14, '4d6']], 'roll') },
	{ name: 'Natural Recovery', className: 'Druid', subclass: 'Land', says: /half your Druid level \(round up\)/, value: ({ level }) => ({ line: `slots of ${Math.ceil(level / 2)} levels in total`, roll: 'roll' }) },
	{ name: 'Chalice', className: 'Druid', subclass: 'Stars', says: /1d8 plus your Wisdom modifier/, value: ({ level, modifiers }) => dice(level >= 10 ? '2d8' : '1d8', modifiers.wisdom, 'healing', 'healing') },
	{ name: 'Halo of Spores', className: 'Druid', subclass: 'Spores', says: /1d6 at 6th level, 1d8 at 10th level, and 1d10 at 14th level/, value: steps('necrotic', [[3, '1d4'], [6, '1d6'], [10, '1d8'], [14, '1d10']]) },
	{ name: 'Balm of the Summer Court', className: 'Druid', subclass: 'Dreams', says: /number of d6s equal to your druid level/, value: ({ level }) => ({ line: `d6 per die, up to ${Math.max(1, Math.floor(level / 2))} at once`, roll: 'healing' }) },
	{ name: 'Second Wind', className: 'Fighter', says: /1d10 plus your Fighter level/, value: ({ level }) => dice('1d10', level, 'healing', 'healing') },
	{ name: 'Combat Superiority', className: 'Fighter', subclass: 'Battle Master', says: /four Superiority Dice, which are d8/, value: steps('Superiority Die', [[3, '1d8'], [10, '1d10'], [18, '1d12']], 'die') },
	{ name: 'Psionic Power', className: 'Fighter', subclass: 'Psi Warrior', says: /Energy Dice table shows the die size/, value: ({ level }) => dice(energyDie(level), 0, 'Psionic Energy Die', 'die') },
	{ name: "Giant's Might", className: 'Fighter', subclass: 'Rune Knight', says: /deal an extra 1d6 damage/, value: steps('extra damage', [[3, '1d6'], [10, '1d8'], [18, '1d10']]) },
	{ name: 'Launch', className: 'Fighter', subclass: 'Steel Hawk', says: /10th level, this extra damage becomes 1d10, and at 18th level, it becomes 1d12/, value: steps('extra damage', [[3, '1d8'], [10, '1d10'], [18, '1d12']]) },
	{ name: 'Uncanny Metabolism', className: 'Monk', says: /equal to your Monk level plus the number rolled/, value: ({ level, martialArtsDie }) => dice(martialArtsDie, level, 'healing', 'healing') },
	{ name: 'Deflect Attacks', className: 'Monk', says: /1d10 plus your Dexterity modifier and Monk level/, value: ({ level, modifiers }) => dice('1d10', modifiers.dexterity === undefined ? undefined : modifiers.dexterity + level, 'less damage', 'reduction') },
	{ name: 'Hand of Healing', className: 'Monk', subclass: 'Mercy', says: /Martial Arts die plus your Wisdom modifier/, value: ({ modifiers, martialArtsDie }) => dice(martialArtsDie, modifiers.wisdom, 'healing', 'healing') },
	{ name: 'Hand of Harm', className: 'Monk', subclass: 'Mercy', says: /Martial Arts die plus your Wisdom modifier/, value: ({ modifiers, martialArtsDie }) => dice(martialArtsDie, modifiers.wisdom, 'necrotic', 'damage') },
	{ name: 'Wholeness of Body', className: 'Monk', subclass: 'Open Hand', says: /number rolled plus your Wisdom modifier/, value: ({ modifiers, martialArtsDie }) => dice(martialArtsDie, modifiers.wisdom, 'healing', 'healing') },
	{ name: 'Radiant Strikes', className: 'Paladin', says: /takes an extra 1d8 Radiant damage/, value: () => dice('1d8', 0, 'radiant', 'damage') },
	{
		name: 'Absorb Magic',
		className: 'Paladin',
		subclass: 'Spelldrinker',
		says: /1 \+ your paladin level divided by 3 \(rounded up\), to a maximum of 6th-level spells/,
		value: ({ level, modifiers }) =>
			modifiers.charisma === undefined ? null : { line: `stops spells up to level ${Math.min(6, 1 + Math.ceil(level / 3))}, Temporary Hit Points 5 × spell level ${modifiers.charisma < 0 ? '−' : '+'} ${Math.abs(modifiers.charisma)}`, roll: 'roll' },
	},
	{ name: 'Tireless', className: 'Ranger', says: /equal to 1d8 plus your Wisdom modifier/, value: ({ modifiers }) => dice('1d8', modifiers.wisdom, 'Temporary Hit Points', 'Temporary Hit Points') },
	{ name: 'Dreadful Strikes', className: 'Ranger', subclass: 'Fey Wanderer', says: /increases to 1d6 when you reach Ranger level 11/, value: steps('psychic', [[3, '1d4'], [11, '1d6']]) },
	{ name: 'Dread Ambusher', className: 'Ranger', subclass: 'Gloom Stalker', says: /extra 2d6 Psychic damage/, value: steps('psychic', [[3, '2d6'], [11, '2d8']]) },
	{ name: 'Frigid Explorer', className: 'Ranger', subclass: 'Winter Walker', says: /Ranger level 11, this extra damage increases to 1d6/, value: steps('cold', [[3, '1d4'], [11, '1d6']]) },
	{ name: 'Planar Warrior', className: 'Ranger', subclass: 'Horizon Walker', says: /11th level in this class, the extra damage increases to 2d8/, value: steps('force', [[3, '1d8'], [11, '2d8']]) },
	{ name: 'Gathered Swarm', className: 'Ranger', subclass: 'Swarmkeeper', says: /takes 1d6 piercing damage from the swarm/, value: steps('piercing', [[3, '1d6'], [11, '1d8']]) },
	{ name: 'Guiding Wind', className: 'Ranger', subclass: 'Rocborne', says: /11th level in this class, the extra damage increases to 1d8/, value: steps('extra damage', [[3, '1d4'], [11, '1d8']]) },
	{ name: 'Hurricane', className: 'Ranger', subclass: 'Rocborne', says: /bludgeoning damage equal to your ranger level/, value: ({ level }) => ({ line: `${level} bludgeoning, half on a save`, roll: 'damage' }) },
	{ name: 'Sneak Attack', className: 'Rogue', says: /deal an extra 1d6 damage to one creature you hit/, value: ({ level }) => dice(sneakDice(level), 0, 'extra damage', 'damage') },
	{ name: 'Psionic Power', className: 'Rogue', subclass: 'Soulknife', says: /the table shows the die size/, value: ({ level }) => dice(energyDie(level), 0, 'Psionic Energy Die', 'die') },
	{ name: 'Field Surgeon', className: 'Rogue', subclass: 'Grim Surgeon', says: /regains a number of hit points equal to the total of your Sneak Attack dice roll/, value: ({ level }) => dice(sneakDice(level), 0, 'healing', 'healing') },
	{
		name: 'Transfusion',
		className: 'Rogue',
		subclass: 'Grim Surgeon',
		says: /13th level, you gain temporary hit points equal to twice your Wisdom modifier/,
		value: ({ level, modifiers }) => (modifiers.wisdom === undefined ? null : { line: `${Math.max(1, modifiers.wisdom * (level >= 13 ? 2 : 1))} Temporary Hit Points`, roll: 'roll' }),
	},
	{ name: 'Healing Light', className: 'Warlock', subclass: 'Celestial', says: /equals your Charisma modifier \(minimum of one die\)/, value: ({ modifiers }) => (modifiers.charisma === undefined ? null : { line: `d6 per die, up to ${Math.max(1, modifiers.charisma)} at once`, roll: 'healing' }) },
	{ name: 'Guardian Coil', className: 'Warlock', subclass: 'Fathomless', says: /damage reduced by the tentacle increases to 2d8/, value: steps('less damage', [[6, '1d8'], [10, '2d8']], 'reduction') },
	{ name: 'Arcane Recovery', className: 'Wizard', says: /half your Wizard level \(round up\)/, value: ({ level }) => ({ line: `slots of ${Math.ceil(level / 2)} levels in total`, roll: 'roll' }) },
	{
		name: 'Arcane Ward',
		className: 'Wizard',
		subclass: 'Abjurer',
		says: /twice your Wizard level plus your Intelligence modifier/,
		value: ({ level, modifiers }) => (modifiers.intelligence === undefined ? null : { line: `${2 * level + modifiers.intelligence} Hit Points`, roll: 'roll' }),
	},
	{ name: 'Arcane Jolt', className: 'Artificer', subclass: 'Battle Smith', says: /extra 2d6 Force damage/, value: steps('force or healing', [[9, '2d6'], [15, '4d6']], 'roll') },
]

export interface ValuedFeature {
	name: string
	className: string
	subclassShortName?: string
	entries: unknown[]
}

export type FeatureValueInputs = Omit<FeatureValueContext, 'level'>

export function featureValue(feature: ValuedFeature, classes: Character['classes'], inputs: FeatureValueInputs): FeatureValue | null {
	const row = FEATURE_VALUES.find((entry) => entry.name === feature.name && entry.className === feature.className && entry.subclass === feature.subclassShortName)
	const level = classes.find((cls) => cls.className === feature.className)?.level
	if (!row || level === undefined || !row.says.test(plainText(feature.entries).join(' '))) return null
	return row.value({ ...inputs, level })
}

/** What an attack is, for deciding which extra dice can ride on it. */
export interface AttackTraits {
	/** An Unarmed Strike or a species' natural weapon. */
	unarmed: boolean
	melee: boolean
	ranged: boolean
	finesse: boolean
	strength: boolean
	ability?: Ability
	/** A magic item, or a weapon the player gave a bonus. */
	magic?: boolean
	/** The item key of the ammunition it fires. */
	ammunition?: string
	/** D525: a spell attack, made with no weapon; `concentration` when the spell that makes it needs Concentration itself. */
	spell?: { concentration: boolean }
	/** D528: a Beast form's attack in Wild Shape, which is neither a weapon nor an Unarmed Strike; Primal Strike (XPHB) names it beside weapons. */
	form?: boolean
}

export interface AttackRider {
	note: string | ((attack: AttackTraits) => string)
	/** D524: riders of one group share one note that starts with these words. */
	group?: string
	applies: (attack: AttackTraits) => boolean
}

export function spellAttackTraits(melee: boolean, ability: Ability | undefined, concentration: boolean): AttackTraits {
	return { unarmed: false, melee, ranged: !melee, finesse: false, strength: false, ...(ability ? { ability } : {}), spell: { concentration } }
}

/** Which ability the form attacks with is prose only, so `strength` and `ability` stay unset (D43). Only the Ape has a ranged attack too. */
export const FORM_ATTACK: AttackTraits = { unarmed: false, melee: true, ranged: false, finesse: false, strength: false, form: true }

const any = (): boolean => true
const weapon = (attack: AttackTraits): boolean => !attack.unarmed && !attack.form
const weaponOrUnarmed = (attack: AttackTraits): boolean => !attack.form
const strength = (attack: AttackTraits): boolean => attack.strength

/** D505: named beside the attack, never in its number, because each has a condition the app does not track (D76). */
const RIDER_FEATURES: Record<string, { applies: AttackRider['applies']; when: string }> = {
	'Sneak Attack': { applies: (attack) => weapon(attack) && (attack.finesse || attack.ranged), when: 'once per turn' },
	Rage: { applies: strength, when: 'while raging' },
	Frenzy: { applies: strength, when: 'first hit on your turn, raging with Reckless Attack' },
	'Divine Fury': { applies: weaponOrUnarmed, when: 'first hit on each of your turns while raging' },
	'Hellfire Claw': { applies: weaponOrUnarmed, when: 'first hit with the claw hand on each of your turns while raging' },
	'Radiant Strikes': { applies: (attack) => attack.unarmed || (weapon(attack) && attack.melee), when: 'on every hit' },
	'Dreadful Strikes': { applies: weapon, when: 'once per turn per target' },
	'Frigid Explorer': { applies: weapon, when: 'once per turn per target' },
	'Gathered Swarm': { applies: any, when: 'one of its options, once per turn' },
	'Guiding Wind': { applies: weapon, when: 'one of its options, once per turn' },
	"Giant's Might": { applies: weaponOrUnarmed, when: 'once per turn while enlarged' },
}

/** The notes of the riders that apply to one attack, a group joined into a single one. */
export function riderNotesFor(attack: AttackTraits, riders: readonly AttackRider[]): string[] {
	const applying = riders.filter((rider) => rider.applies(attack)).map(({ note, group }) => ({ group, text: typeof note === 'string' ? note : note(attack) }))
	const groups = [...new Set(applying.flatMap(({ group }) => (group === undefined ? [] : [group])))]
	return [
		...applying.filter(({ group }) => group === undefined).map(({ text }) => text),
		...groups.map((name) => `${name}: ${applying.filter(({ group }) => group === name).map(({ text }) => text).join('; ')}`),
	]
}

export function attackRiders(character: Character, features: readonly ValuedFeature[], inputs: FeatureValueInputs): AttackRider[] {
	const riders = features.flatMap((feature): AttackRider[] => {
		const rider = RIDER_FEATURES[feature.name]
		const value = rider && featureValue(feature, character.classes, inputs)
		if (!rider || !value) return []
		return [{ applies: rider.applies, note: `${feature.name}: ${value.line.replace(/^(?=\d)/, '+')} ${when(rider.when)}` }]
	})
	const levelIn = (className: string): number => character.classes.find((cls) => cls.className === className)?.level ?? 0
	// The two picks are not granted features (D87 rule 3): "extra 1d8", 2d8 with Improved Blessed Strikes at 14 and Improved Elemental Fury at 15.
	if (levelIn('Cleric') >= 7 && hasClassFeatureChoice(character, 'Cleric', 'Blessed Strikes', 'Divine Strike')) {
		riders.push({ applies: weapon, note: `Divine Strike: +${levelIn('Cleric') >= 14 ? '2d8' : '1d8'} necrotic or radiant ${when('once on your turn')}` })
	}
	if (levelIn('Druid') >= 7 && hasClassFeatureChoice(character, 'Druid', 'Elemental Fury', 'Primal Strike')) {
		riders.push({ applies: (attack) => weapon(attack) || attack.form === true, note: `Primal Strike: +${levelIn('Druid') >= 15 ? '2d8' : '1d8'} cold, fire, lightning or thunder ${when('once on your turn')}` })
	}
	return riders
}

const when = (text: string): string => `(${text}, not included)`
