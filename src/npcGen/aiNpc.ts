import { ABILITIES, type Ability } from '../abilities/abilityScores'
import { loadBackgrounds } from '../backgrounds/backgroundData'
import { loadBaseClasses } from '../classes/classData'
import type { ResponseSchema } from '../ai/provider'
import type { EncounterParty } from '../encounters/encounterStore'
import type { SubclassChoice } from '../creation/wizardState'
import { formatSpeciesName, loadSpeciesOptions } from '../species/speciesData'
import { loadSubclassesFor } from '../subclass/subclassData'
import type { NpcPlan } from './buildNpc'
import { nameKey, WEAPON_MASTER_LABEL, type NpcOffer } from './namePicker'

const MAX_NAME = 60
const MAX_APPEARANCE = 1000
const MAX_BACKSTORY = 5000
const MAX_NOTES = 5000

/** Everything the AI may choose the concept from. */
export interface NpcLists {
	classes: { name: string; source: string; subclasses: SubclassChoice[] }[]
	species: { label: string; name: string; source: string }[]
	backgrounds: { name: string; source: string; abilities: readonly Ability[] }[]
}

export async function loadNpcLists(): Promise<NpcLists> {
	const [classes, species, backgrounds] = await Promise.all([loadBaseClasses(), loadSpeciesOptions(), loadBackgrounds()])
	return {
		classes: await Promise.all(
			classes.map(async ({ name, source }) => ({
				name,
				source,
				subclasses: (await loadSubclassesFor(name, source)).map((option) => ({ name: option.name, source: option.source, featureType: option.featureType })),
			})),
		),
		species: species.flatMap((option) =>
			option.variants.length > 0
				? option.variants.map(({ name, source, optionName }) => ({ label: `${formatSpeciesName(option.displayName)}: ${optionName}`, name, source }))
				: [{ label: formatSpeciesName(option.displayName), name: option.name, source: option.source }],
		),
		backgrounds: backgrounds.map(({ name, source, abilityChoices }) => ({ name, source, abilities: abilityChoices })),
	}
}

export type NpcConcept = Omit<NpcPlan, 'wanted' | 'kept'>

/** "Change it": the NPC as it is and what the DM wants different. */
export interface NpcChange {
	current: NpcConcept
	request: string
}

const string: ResponseSchema = { type: 'STRING' }

/** `withParty`: a new NPC's description can name the party it will fight (D475). */
/** D483: where a player character's level comes from; its reason comes first so the model commits to one before the number. */
const LEVEL_FROM = ['stated', 'described', 'missing']

export function conceptSchema(lists: NpcLists, forPlayer: boolean | undefined, withParty = false): ResponseSchema {
	const properties: Record<string, ResponseSchema> = {
		name: string,
		...(forPlayer ? { levelFrom: { type: 'STRING', enum: LEVEL_FROM }, levelReason: string, level: { type: 'INTEGER' } } : { level: { type: 'INTEGER' }, levelStated: { type: 'BOOLEAN' } }),
		className: { type: 'STRING', enum: lists.classes.map((cls) => cls.name) },
		subclass: string,
		species: string,
		background: string,
		abilityPriority: { type: 'ARRAY', items: { type: 'STRING', enum: [...ABILITIES] } },
		...(withParty ? { partySize: { type: 'INTEGER' }, partyLevel: { type: 'INTEGER' } } : {}),
	}
	return { type: 'OBJECT', properties, required: Object.keys(properties) }
}

const speciesLabel = (lists: NpcLists, species: { name: string; source: string }): string =>
	lists.species.find((entry) => entry.name === species.name && entry.source === species.source)?.label ?? species.name

/** Who the prompts talk about and to. */
const wordsFor = (forPlayer: boolean | undefined) => (forPlayer ? { who: 'player character', reader: 'player' } : { who: 'NPC', reader: 'Dungeon Master' })

const PLAYER_LEVEL_RULES = [
	'- levelFrom: "stated" when the text gives the level of the character as a number. "described" when it gives no number but says how strong or experienced the character should be, what it should be able to do or defeat, or how strong its party is. "missing" when it says none of that. A class, species, theme, look or personality alone says nothing about strength: "fire mage" or "a grumpy dwarf who loves axes" is "missing".',
	'- level: 1 to 20. For "stated" that number. For "described" the lowest level at which the character can really do what the text expects: 1 to 4 a beginner or local hero, 5 to 10 a hero of the realm (level 5 brings Extra Attack and level 3 spells), 11 to 16 a master known across the realm, 17 to 20 a legend with level 9 spells. A named spell or feature needs the level that grants it. A character that plays in a party has the level of that party, unless the text wants it stronger or weaker. For "missing" 1.',
	'- levelReason: for "described" one short sentence saying which words of the text lead to that level. Otherwise empty.',
]

export function conceptPrompt(description: string, lists: NpcLists, change?: NpcChange, forPlayer = change?.current.forPlayer): string {
	const { who, reader } = wordsFor(forPlayer)
	return [
		`You design one ${who} for a D&D 5e (2024 rules) game from the ${reader}'s description. ${forPlayer ? 'It has' : 'The NPC is built like a player character with'} one class. The description can be in any language, Czech included; answer in English.`,
		'Rules:',
		'- Copy className, subclass, species and background exactly from the lists below.',
		'- name: a fitting name. Keep a name the description gives, as written.',
		...(forPlayer
			? PLAYER_LEVEL_RULES
			: ['- level: 1 to 20. When the description states the level of the NPC, use it and answer levelStated true. Otherwise pick a level that fits the description (and the party level, if one is given) and answer levelStated false.']),
		...(change || forPlayer ? [] : ['- partySize, partyLevel: how many player characters the description says there are and their level; 0 for what it does not say. The level of the party is never the level of the NPC.']),
		'- subclass: always one of the subclasses of the chosen class.',
		'- abilityPriority: all six abilities, the most important first.',
		'- background: one that raises the most important ability; its three abilities are in brackets.',
		'',
		'Classes and their subclasses:',
		...lists.classes.map((cls) => `${cls.name}: ${cls.subclasses.map((subclass) => subclass.name).join(', ')}`),
		`Species: ${lists.species.map((species) => species.label).join('; ')}`,
		`Backgrounds: ${lists.backgrounds.map((background) => `${background.name} [${background.abilities.join(', ')}]`).join('; ')}`,
		...(change
			? [
					'',
					`The ${who} now:`,
					`Name: ${change.current.name}`,
					`Level: ${change.current.level}`,
					`Class: ${change.current.className}`,
					`Subclass: ${change.current.subclass?.name ?? 'none yet'}`,
					`Species: ${speciesLabel(lists, change.current.species)}`,
					`Background: ${change.current.background.name}`,
					`Ability priority: ${change.current.abilityPriority.join(', ')}`,
					'',
					`Requested change (answer with every field again; repeat the present value of each field the request does not touch; ${forPlayer ? 'levelFrom is about the request alone: "missing" when it does not touch how strong the character is' : 'levelStated is true only when the request states a level'}):`,
					change.request.trim(),
				]
			: ['', 'Description:', description.trim()]),
	].join('\n')
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const isUpTo20 = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 20

const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')

const words = (value: unknown): string => text(value, 200).replace(/\s*\[[^\]]*\]$/, '')

export interface ValidConcept {
	concept: NpcConcept
	levelStated: boolean
	/** A player character only: nothing in the text says how strong it is. */
	levelMissing: boolean
	/** The stated level when it is outside 1 to 20. */
	levelRefused: number | null
	/** Why the AI proposes this level; empty when it did not have to. */
	levelReason: string
	/** What the description says about the party. */
	party: Partial<EncounterParty>
	/** One line per answer that is not on the lists. */
	replaced: string[]
}

/** null = no usable class, so there is nothing to build. Every other answer off the lists is replaced and named. */
export function validateConcept(raw: unknown, lists: NpcLists, current?: NpcConcept, forPlayer = current?.forPlayer): ValidConcept | null {
	if (!isRecord(raw)) return null
	const cls = lists.classes.find((entry) => nameKey(entry.name) === nameKey(words(raw.className)))
	if (!cls) return null
	const replaced: string[] = []
	const replace = (asked: string, used: string) => {
		if (asked !== '') replaced.push(`${asked} is not available, used ${used}`)
	}

	const given = Array.isArray(raw.abilityPriority) ? raw.abilityPriority : []
	const abilityPriority = [...given.filter((ability): ability is Ability => ABILITIES.includes(ability as Ability)), ...(current?.abilityPriority ?? ABILITIES)].filter((ability, index, all) => all.indexOf(ability) === index)

	const askedSubclass = words(raw.subclass)
	const ownSubclass = current?.className === cls.name ? cls.subclasses.find((entry) => entry.name === current.subclass?.name) : undefined
	const subclass = cls.subclasses.find((entry) => nameKey(entry.name) === nameKey(askedSubclass)) ?? ownSubclass ?? cls.subclasses[0] ?? null
	if (subclass && nameKey(subclass.name) !== nameKey(askedSubclass) && !/^none/i.test(askedSubclass)) replace(askedSubclass, subclass.name)

	const askedSpecies = words(raw.species)
	const key = nameKey(askedSpecies)
	const species =
		lists.species.find((entry) => nameKey(entry.label) === key || nameKey(entry.name) === key) ??
		// "Elf" without its lineage.
		(key !== '' ? lists.species.find((entry) => nameKey(entry.label.split(':')[0]!) === key) : undefined)
	const usedSpecies = species ?? current?.species ?? lists.species.find((entry) => entry.name === 'Human') ?? lists.species[0]!
	if (!species) replace(askedSpecies, speciesLabel(lists, usedSpecies))

	const askedBackground = words(raw.background)
	const background = lists.backgrounds.find((entry) => nameKey(entry.name) === nameKey(askedBackground))
	const [first, second, third] = abilityPriority
	const fit = (entry: NpcLists['backgrounds'][number]) => (entry.abilities.includes(first!) ? 4 : 0) + (entry.abilities.includes(second!) ? 2 : 0) + (entry.abilities.includes(third!) ? 1 : 0)
	const usedBackground = background ?? current?.background ?? [...lists.backgrounds].sort((a, b) => fit(b) - fit(a))[0]!
	if (!background) replace(askedBackground, usedBackground.name)

	// "level 25" is a level the text states, not a missing one: an NPC gets the nearest legal level and the screen names it, a player character is not made (D483).
	const wholeLevel = typeof raw.level === 'number' && Number.isInteger(raw.level) && (raw.levelStated === true || raw.levelFrom === 'stated') ? Math.min(20, Math.max(1, raw.level)) : null
	const legalLevel = isUpTo20(raw.level) ? raw.level : wholeLevel
	const levelRefused = legalLevel !== null && legalLevel !== raw.level ? (raw.level as number) : null
	if (levelRefused !== null) replace(`Level ${levelRefused}`, `level ${legalLevel}`)
	// D483: the AI proposes a player character's level only from words about its strength.
	const levelFrom = LEVEL_FROM.includes(raw.levelFrom as string) && legalLevel !== null ? raw.levelFrom : 'missing'
	const level = forPlayer && levelFrom === 'missing' ? null : legalLevel
	const keepsScores = current?.abilityScores && abilityPriority.every((ability, index) => index === 0 || current.abilityScores!.scores[abilityPriority[index - 1]!] >= current.abilityScores!.scores[ability])
	return {
		concept: {
			name: text(raw.name, MAX_NAME).replace(/\s+/g, ' ') || current?.name || cls.name,
			level: level ?? current?.level ?? (forPlayer ? 1 : 5),
			className: cls.name,
			classSource: cls.source,
			subclass,
			species: { name: usedSpecies.name, source: usedSpecies.source },
			background: { name: usedBackground.name, source: usedBackground.source },
			abilityPriority,
			...(forPlayer ? { forPlayer } : {}),
			...(keepsScores ? { abilityScores: current.abilityScores } : {}),
			...(keepsScores && usedBackground.name === current.background.name && usedBackground.source === current.background.source ? { abilityBonus: current.abilityBonus } : {}),
			...(current?.className === cls.name ? { hitPointLevels: current.hitPointLevels } : {}),
		},
		levelStated: level !== null && (forPlayer ? levelFrom === 'stated' : raw.levelStated === true),
		levelMissing: forPlayer === true && levelFrom === 'missing',
		levelRefused,
		levelReason: forPlayer && levelFrom === 'described' ? text(raw.levelReason, 300) : '',
		party: { ...(isUpTo20(raw.partySize) ? { size: raw.partySize } : {}), ...(isUpTo20(raw.partyLevel) ? { level: raw.partyLevel } : {}) },
		replaced,
	}
}

const TEXT_PROPERTIES: Record<string, ResponseSchema> = {
	appearance: string,
	personality: string,
	tactics: string,
	remember: { type: 'ARRAY', items: string },
}

const pickProperties: Record<string, ResponseSchema> = { choice: { type: 'INTEGER' }, names: { type: 'ARRAY', items: string } }

export function textsSchema(forPlayer: boolean | undefined): ResponseSchema {
	const properties = forPlayer ? { ...TEXT_PROPERTIES, backstory: string } : TEXT_PROPERTIES
	return { type: 'OBJECT', properties, required: Object.keys(properties) }
}

export function picksSchema(forPlayer: boolean | undefined, withPortrait = false): ResponseSchema {
	const texts = textsSchema(forPlayer)
	return {
		type: 'OBJECT',
		properties: { picks: { type: 'ARRAY', items: { type: 'OBJECT', properties: pickProperties, required: ['choice', 'names'] } }, ...(withPortrait ? { portrait: string } : {}), ...texts.properties },
		required: ['picks', ...(withPortrait ? ['portrait'] : []), ...texts.required!],
	}
}

const textRules = (forPlayer: boolean | undefined): string[] => [...(forPlayer ? PLAYER_TEXT_RULES : NPC_TEXT_RULES), ...SHARED_TEXT_RULES]

const NPC_TEXT_RULES = [
	'- appearance: how the NPC looks, two or three sentences.',
	'- personality: how the NPC behaves, what it wants and how to play it, three to five sentences.',
	'- tactics: how the NPC fights, turn by turn, using what it has.',
	'- remember: three to six short reminders of abilities, spells and items the Dungeon Master must not forget.',
]

const PLAYER_TEXT_RULES = [
	'- appearance: how the character looks, two or three sentences.',
	'- personality: how the character behaves, what it wants and how to roleplay it, three to five sentences.',
	'- backstory: where the character comes from and why it adventures, four to six sentences that fit its species and background and name no published setting unless the description does.',
	'- tactics: advice to a player who is new to this character: what to do in a fight, turn by turn, and what it is good at outside one, using what it has.',
	'- remember: three to six short reminders of abilities, spells and items the player must not forget.',
]

const SHARED_TEXT_RULES = [
	'- The texts are plain English without markdown and name only what the character has. They never state a hit point total, Armor Class, attack bonus, damage or save DC: the sheet computes those.',
]

/** Every 2024 class; below it the texts must not promise subclass features. */
export const SUBCLASS_LEVEL = 3

const conceptLine = (concept: NpcConcept, lists: NpcLists): string =>
	`${concept.name}, level ${concept.level} ${concept.className}${concept.subclass && concept.level >= SUBCLASS_LEVEL ? ` (${concept.subclass.name})` : ''}, ${speciesLabel(lists, concept.species)}, ${concept.background.name}, best abilities ${concept.abilityPriority.slice(0, 3).join(', ')}`

/** What of an offer the NPC has at the moment. */
export const heldOf = (offer: NpcOffer, held: ReadonlySet<string>): string[] => offer.options.filter((option) => held.has(nameKey(withoutCondition(option))))

/** What the choice took before a change, the prepared spells of a book first; a choice the build cannot tell apart falls back to `heldOf`. */
const nowOf = (offer: NpcOffer, held: ReadonlySet<string>): string[] =>
	offer.had ? [...new Set(offer.had.flatMap((name) => offer.options.find((option) => nameKey(option) === nameKey(name)) ?? []))] : heldOf(offer, held)

/** The options list says who may attune; an answer copies that along. */
const withoutCondition = (name: string): string => name.replace(/\s*\(attunement .*\)$/i, '')

export function picksPrompt(description: string, concept: NpcConcept, lists: NpcLists, offers: readonly NpcOffer[], change?: { request: string; held: ReadonlySet<string>; notes: string; appearance: string; backstory: string }, portraits: readonly string[] = []): string {
	const { who } = wordsFor(concept.forPlayer)
	return [
		`You finish one ${who} for a D&D 5e (2024 rules) game: you make its choices and write its texts. The input can be in any language, Czech included; answer in English.`,
		'Rules:',
		'- picks: one entry for every numbered choice below, with its number and exactly as many names as it says, the best first. Copy the names exactly from its options, without the bracket after a name.',
		'- Pick what fits the description and works well together in a fight. Do not name the same spell or skill in two choices, except for Expertise, which takes skills it already has.',
		...(portraits.length > 0 ? [`- portrait: the picture that fits the class, the gear and the description best, copied exactly, or "none" when nothing fits. The appearance must agree with it. Pictures: ${portraits.join('; ')}`] : []),
		...textRules(concept.forPlayer),
		'',
		`The ${who}: ${conceptLine(concept, lists)}`,
		`Description: ${description.trim() || '(none)'}`,
		...(change
			? [
					'',
					'It already exists. "now" lists what it has. Change only what the request asks for and what follows from it; repeat everything else, in the picks and in the texts.',
					`Requested change: ${change.request.trim()}`,
					`Appearance now: ${change.appearance.trim() || '(none)'}`,
					...(concept.forPlayer ? [`Backstory now: ${change.backstory.trim() || '(none)'}`] : []),
					'Notes now:',
					change.notes.trim() || '(none)',
				]
			: []),
		'',
		'Choices:',
		...offers.map((offer, index) => {
			const now = change ? nowOf(offer, change.held) : []
			return `${index + 1}. ${offer.label}, pick ${offer.count}${now.length > 0 ? ` (now: ${now.join(', ')})` : ''}: ${offer.options.join('; ')}`
		}),
	].join('\n')
}

/** Asked for only when an answer named something the NPC could not get. */
export function textsPrompt(texts: NpcTexts, concept: NpcConcept, lists: NpcLists, missing: readonly string[], has: readonly string[]): string {
	const { who } = wordsFor(concept.forPlayer)
	return [
		`You correct the texts of one ${who} for a D&D 5e (2024 rules) game. Answer in English.`,
		'Rules:',
		'- Remove every mention of what it does not have and use what it has instead. Keep the rest as it is.',
		...textRules(concept.forPlayer),
		'',
		`The ${who}: ${conceptLine(concept, lists)}`,
		`Does not have: ${missing.join(', ')}`,
		'Has:',
		...has,
		'',
		'Texts now:',
		JSON.stringify(texts),
	].join('\n')
}

export interface NpcTexts {
	appearance: string
	/** Player characters only; an NPC's Backstory stays the DM's own. */
	backstory?: string
	personality: string
	tactics: string
	remember: string[]
}

/** null = nothing worth saving. */
export function validateTexts(raw: unknown): NpcTexts | null {
	if (!isRecord(raw)) return null
	const texts: NpcTexts = {
		appearance: text(raw.appearance, MAX_APPEARANCE),
		...(text(raw.backstory, MAX_BACKSTORY) ? { backstory: text(raw.backstory, MAX_BACKSTORY) } : {}),
		personality: text(raw.personality, MAX_NOTES / 2),
		tactics: text(raw.tactics, MAX_NOTES / 2),
		remember: (Array.isArray(raw.remember) ? raw.remember : []).map((line) => text(line, 300).replace(/^[-•*]\s*/, '')).filter((line) => line !== ''),
	}
	return texts.personality === '' && texts.tactics === '' && texts.remember.length === 0 ? null : texts
}

export function notesText({ personality, tactics, remember }: NpcTexts, forPlayer?: boolean): string {
	return [
		...(personality ? [`Personality:\n${personality}`] : []),
		...(tactics ? [`${forPlayer ? 'How to play' : 'Tactics'}:\n${tactics}`] : []),
		...(remember.length > 0 ? [`Remember:\n${remember.map((line) => `- ${line}`).join('\n')}`] : []),
	]
		.join('\n\n')
		.slice(0, MAX_NOTES)
}

/** null = no picks at all. `wanted` is what the build may use, `asked` the same by the choice it answers, `invalid` the names that are on no list. */
export function validatePicks(raw: unknown, offers: readonly NpcOffer[]): { wanted: string[]; asked: Map<string, string[]>; invalid: string[] } | null {
	if (!isRecord(raw) || !Array.isArray(raw.picks)) return null
	const known = new Set(offers.flatMap((offer) => offer.options.map((option) => nameKey(withoutCondition(option)))))
	const invalid: string[] = []
	const byOffer = raw.picks.flatMap((entry) => {
		if (!isRecord(entry) || typeof entry.choice !== 'number' || !Array.isArray(entry.names)) return []
		const offer = offers[entry.choice - 1]
		if (!offer) return []
		const names = entry.names.flatMap((name) => (typeof name === 'string' && name.trim() !== '' ? [withoutCondition(name.trim())] : []))
		invalid.push(...names.filter((name) => !known.has(nameKey(name))))
		return [{ offer, names: names.filter((name) => known.has(nameKey(name))).slice(0, offer.count) }]
	})
	// The build ranks one flat list, so a skill meant for Expertise or a weapon meant for a mastery has to come before the same names elsewhere.
	const first = (label: string) => label === 'Expertise' || label === 'Weapon masteries' || label === WEAPON_MASTER_LABEL
	const wanted = [...byOffer.filter(({ offer }) => first(offer.label)), ...byOffer.filter(({ offer }) => !first(offer.label))].flatMap(({ names }) => names)
	const asked = new Map<string, string[]>()
	for (const { offer, names } of byOffer) asked.set(offer.label, [...(asked.get(offer.label) ?? []), ...names])
	return { wanted: [...new Set(wanted)], asked, invalid: [...new Set(invalid)] }
}
