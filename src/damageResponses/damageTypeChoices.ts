import type { CharacterClass } from '../storage/character'

/** D473: the features that resist one damage type the player picks. By hand, the choice is prose in the data. */
export interface DamageTypeChoice {
	feature: string
	className: string
	subclass: string
	level: number
	/** What the player picks, to the damage type it resists. */
	options: Readonly<Record<string, string>>
	/** When the rules let the choice change. */
	changes: string
}

const SHIELDING = { Acid: 'acid', Cold: 'cold', Fire: 'fire', Lightning: 'lightning', Thunder: 'thunder' }

export const DAMAGE_TYPE_CHOICES: readonly DamageTypeChoice[] = [
	{
		feature: 'Elemental Affinity',
		className: 'Sorcerer',
		subclass: 'Draconic Sorcery',
		level: 6,
		options: { Acid: 'acid', Cold: 'cold', Fire: 'fire', Lightning: 'lightning', Poison: 'poison' },
		changes: 'Chosen once, at Sorcerer level 6.',
	},
	{
		feature: 'Fiendish Resilience',
		className: 'Warlock',
		subclass: 'Fiend Patron',
		level: 10,
		options: {
			Acid: 'acid',
			Bludgeoning: 'bludgeoning',
			Cold: 'cold',
			Fire: 'fire',
			Lightning: 'lightning',
			Necrotic: 'necrotic',
			Piercing: 'piercing',
			Poison: 'poison',
			Psychic: 'psychic',
			Radiant: 'radiant',
			Slashing: 'slashing',
			Thunder: 'thunder',
		},
		changes: 'Can change after a Short or Long Rest.',
	},
	{
		feature: 'Aura of Elemental Shielding',
		className: 'Paladin',
		subclass: 'Oath of the Noble Genies',
		level: 7,
		options: SHIELDING,
		changes: 'Can change at the start of each of your turns.',
	},
	{
		feature: 'Dread Allegiance',
		className: 'Rogue',
		subclass: 'Scion of the Three',
		level: 3,
		options: { Bane: 'psychic', Bhaal: 'poison', Myrkul: 'necrotic' },
		changes: 'Can change after a Long Rest. The cantrip follows the choice.',
	},
	{
		feature: 'Elemental Epitome',
		className: 'Monk',
		subclass: 'Warrior of the Elements',
		level: 17,
		options: SHIELDING,
		changes: 'Can change at the start of each of your turns.',
	},
]

export const DAMAGE_TYPE_NOT_CHOSEN = 'choose its damage type above to get its resistance'

/** The cantrip each of the Dead Three grants (Dread Allegiance's table). */
export const ALLEGIANCE_CANTRIPS: Readonly<Record<string, string>> = { Bane: 'Minor Illusion', Bhaal: 'Blade Ward', Myrkul: 'Chill Touch' }

/** Feature name to the picked option. */
export type DamageTypeChoices = Record<string, string>

/** All five are subclasses of the XPHB classes. */
export function damageTypeChoicesFor(classes: readonly CharacterClass[]): DamageTypeChoice[] {
	return DAMAGE_TYPE_CHOICES.filter((choice) =>
		classes.some((cls) => cls.className === choice.className && cls.classSource === 'XPHB' && cls.subclass === choice.subclass && cls.level >= choice.level),
	)
}

/** What a save may keep: only features the classes still give, only options they offer. */
export function damageTypeChoicesWithin(choices: DamageTypeChoices | undefined, classes: readonly CharacterClass[]): DamageTypeChoices | undefined {
	const kept = damageTypeChoicesFor(classes).flatMap(({ feature, options }) => {
		const picked = choices?.[feature]
		return picked !== undefined && Object.hasOwn(options, picked) ? [[feature, picked] as const] : []
	})
	return kept.length > 0 ? Object.fromEntries(kept) : undefined
}

export function chosenDamageType(feature: string, choices: DamageTypeChoices | undefined): string | null {
	const picked = choices?.[feature]
	return (picked !== undefined && DAMAGE_TYPE_CHOICES.find((choice) => choice.feature === feature)?.options[picked]) || null
}

/** "Bane (Psychic)" where the option is not the damage type itself. */
export function damageTypeOptionLabel(choice: DamageTypeChoice, option: string): string {
	const type = choice.options[option]!
	return option.toLowerCase() === type ? option : `${option} (${type.charAt(0).toUpperCase()}${type.slice(1)})`
}
