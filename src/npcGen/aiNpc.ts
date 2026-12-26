import { ABILITIES, type Ability } from '../abilities/abilityScores'
import { loadBackgrounds } from '../backgrounds/backgroundData'
import { loadBaseClasses } from '../classes/classData'
import type { ResponseSchema } from '../ai/provider'
import type { SubclassChoice } from '../creation/wizardState'
import { formatSpeciesName, loadSpeciesOptions } from '../species/speciesData'
import { loadSubclassesFor } from '../subclass/subclassData'
import type { NpcPlan } from './buildNpc'
import { nameKey, type NpcOffer } from './namePicker'

const MAX_NAME = 60
const MAX_APPEARANCE = 1000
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

export function conceptSchema(lists: NpcLists): ResponseSchema {
	const properties: Record<string, ResponseSchema> = {
		name: string,
		level: { type: 'INTEGER' },
		levelStated: { type: 'BOOLEAN' },
		className: { type: 'STRING', enum: lists.classes.map((cls) => cls.name) },
		subclass: string,
		species: string,
		background: string,
		abilityPriority: { type: 'ARRAY', items: { type: 'STRING', enum: [...ABILITIES] } },
	}
	return { type: 'OBJECT', properties, required: Object.keys(properties) }
}

const speciesLabel = (lists: NpcLists, species: { name: string; source: string }): string =>
	lists.species.find((entry) => entry.name === species.name && entry.source === species.source)?.label ?? species.name

export function conceptPrompt(description: string, lists: NpcLists, change?: NpcChange): string {
	return [
		'You design one NPC for a D&D 5e (2024 rules) game from the Dungeon Master\'s description. The NPC is built like a player character with one class. The description can be in any language, Czech included; answer in English.',
		'Rules:',
		'- Copy className, subclass, species and background exactly from the lists below.',
		'- name: a fitting name. Keep a name the description gives, as written.',
		'- level: 1 to 20. When the description states the level of the NPC, use it and answer levelStated true. Otherwise pick a level that fits the description (and the party level, if one is given) and answer levelStated false.',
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
					'The NPC now:',
					`Name: ${change.current.name}`,
					`Level: ${change.current.level}`,
					`Class: ${change.current.className}`,
					`Subclass: ${change.current.subclass?.name ?? 'none yet'}`,
					`Species: ${speciesLabel(lists, change.current.species)}`,
					`Background: ${change.current.background.name}`,
					`Ability priority: ${change.current.abilityPriority.join(', ')}`,
					'',
					'Requested change (answer with every field again; repeat the present value of each field the request does not touch; levelStated is true only when the request states a level):',
					change.request.trim(),
				]
			: ['', 'Description:', description.trim()]),
	].join('\n')
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')

const words = (value: unknown): string => text(value, 200).replace(/\s*\[[^\]]*\]$/, '')

export interface ValidConcept {
	concept: NpcConcept
	levelStated: boolean
	/** One line per answer that is not on the lists. */
	replaced: string[]
}

/** null = no usable class, so there is nothing to build. Every other answer off the lists is replaced and named. */
export function validateConcept(raw: unknown, lists: NpcLists, current?: NpcConcept): ValidConcept | null {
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

	const level = typeof raw.level === 'number' && Number.isInteger(raw.level) && raw.level >= 1 && raw.level <= 20 ? raw.level : null
	const keepsScores = current?.abilityScores && abilityPriority.every((ability, index) => index === 0 || current.abilityScores!.scores[abilityPriority[index - 1]!] >= current.abilityScores!.scores[ability])
	return {
		concept: {
			name: text(raw.name, MAX_NAME).replace(/\s+/g, ' ') || current?.name || cls.name,
			level: level ?? current?.level ?? 5,
			className: cls.name,
			classSource: cls.source,
			subclass,
			species: { name: usedSpecies.name, source: usedSpecies.source },
			background: { name: usedBackground.name, source: usedBackground.source },
			abilityPriority,
			...(keepsScores ? { abilityScores: current.abilityScores } : {}),
		},
		levelStated: level !== null && raw.levelStated === true,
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

export const TEXTS_SCHEMA: ResponseSchema = { type: 'OBJECT', properties: TEXT_PROPERTIES, required: Object.keys(TEXT_PROPERTIES) }

export const PICKS_SCHEMA: ResponseSchema = {
	type: 'OBJECT',
	properties: { picks: { type: 'ARRAY', items: { type: 'OBJECT', properties: pickProperties, required: ['choice', 'names'] } }, ...TEXT_PROPERTIES },
	required: ['picks', ...Object.keys(TEXT_PROPERTIES)],
}

const TEXT_RULES = [
	'- appearance: how the NPC looks, two or three sentences.',
	'- personality: how the NPC behaves, what it wants and how to play it, three to five sentences.',
	'- tactics: how the NPC fights, turn by turn, using what it has.',
	'- remember: three to six short reminders of abilities, spells and items the Dungeon Master must not forget.',
	'- The texts are plain English without markdown and name only what the NPC has. They never state a hit point total, Armor Class, attack bonus, damage or save DC: the sheet computes those.',
]

const conceptLine = (concept: NpcConcept, lists: NpcLists): string =>
	`${concept.name}, level ${concept.level} ${concept.className}${concept.subclass ? ` (${concept.subclass.name})` : ''}, ${speciesLabel(lists, concept.species)}, ${concept.background.name}, best abilities ${concept.abilityPriority.slice(0, 3).join(', ')}`

/** What of an offer the NPC has at the moment. */
export const heldOf = (offer: NpcOffer, held: ReadonlySet<string>): string[] => offer.options.filter((option) => held.has(nameKey(withoutCondition(option))))

/** The options list says who may attune; an answer copies that along. */
const withoutCondition = (name: string): string => name.replace(/\s*\(attunement .*\)$/i, '')

export function picksPrompt(description: string, concept: NpcConcept, lists: NpcLists, offers: readonly NpcOffer[], change?: { request: string; held: ReadonlySet<string>; notes: string; appearance: string }): string {
	return [
		'You finish one NPC for a D&D 5e (2024 rules) game: you make its choices and write its texts. The input can be in any language, Czech included; answer in English.',
		'Rules:',
		'- picks: one entry for every numbered choice below, with its number and exactly as many names as it says, the best first. Copy the names exactly from its options, without the bracket after a name.',
		'- Pick what fits the description and works well together in a fight. Do not name the same spell or skill in two choices, except for Expertise, which takes skills the NPC has.',
		...TEXT_RULES,
		'',
		`NPC: ${conceptLine(concept, lists)}`,
		`Description: ${description.trim() || '(none)'}`,
		...(change
			? [
					'',
					'This NPC already exists. "now" lists what it has. Change only what the request asks for and what follows from it; repeat everything else, in the picks and in the texts.',
					`Requested change: ${change.request.trim()}`,
					`Appearance now: ${change.appearance.trim() || '(none)'}`,
					'Notes now:',
					change.notes.trim() || '(none)',
				]
			: []),
		'',
		'Choices:',
		...offers.map((offer, index) => {
			const now = change ? heldOf(offer, change.held) : []
			return `${index + 1}. ${offer.label}, pick ${offer.count}${now.length > 0 ? ` (now: ${now.join(', ')})` : ''}: ${offer.options.join('; ')}`
		}),
	].join('\n')
}

/** Asked for only when an answer named something the NPC could not get. */
export function textsPrompt(texts: NpcTexts, concept: NpcConcept, lists: NpcLists, missing: readonly string[], has: readonly string[]): string {
	return [
		'You correct the texts of one NPC for a D&D 5e (2024 rules) game. Answer in English.',
		'Rules:',
		'- Remove every mention of what the NPC does not have and use what it has instead. Keep the rest as it is.',
		...TEXT_RULES,
		'',
		`NPC: ${conceptLine(concept, lists)}`,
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
	personality: string
	tactics: string
	remember: string[]
}

/** null = nothing the DM could use. */
export function validateTexts(raw: unknown): NpcTexts | null {
	if (!isRecord(raw)) return null
	const texts: NpcTexts = {
		appearance: text(raw.appearance, MAX_APPEARANCE),
		personality: text(raw.personality, MAX_NOTES / 2),
		tactics: text(raw.tactics, MAX_NOTES / 2),
		remember: (Array.isArray(raw.remember) ? raw.remember : []).map((line) => text(line, 300).replace(/^[-•*]\s*/, '')).filter((line) => line !== ''),
	}
	return texts.personality === '' && texts.tactics === '' && texts.remember.length === 0 ? null : texts
}

export function notesText({ personality, tactics, remember }: NpcTexts): string {
	return [
		...(personality ? [`Personality:\n${personality}`] : []),
		...(tactics ? [`Tactics:\n${tactics}`] : []),
		...(remember.length > 0 ? [`Remember:\n${remember.map((line) => `- ${line}`).join('\n')}`] : []),
	]
		.join('\n\n')
		.slice(0, MAX_NOTES)
}

/** null = no picks at all. `wanted` is what the build may use, `invalid` the names that are on no list. */
export function validatePicks(raw: unknown, offers: readonly NpcOffer[]): { wanted: string[]; invalid: string[] } | null {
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
	const first = (label: string) => label === 'Expertise' || label === 'Weapon masteries'
	const wanted = [...byOffer.filter(({ offer }) => first(offer.label)), ...byOffer.filter(({ offer }) => !first(offer.label))].flatMap(({ names }) => names)
	return { wanted: [...new Set(wanted)], invalid: [...new Set(invalid)] }
}
