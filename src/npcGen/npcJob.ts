import { useSyncExternalStore } from 'react'
import { ABILITIES } from '../abilities/abilityScores'
import { loadAiSettings, type AiSettings } from '../ai/aiSettings'
import { geminiProvider } from '../ai/gemini'
import { aiError, type AiError, type ResponseSchema } from '../ai/provider'
import { loadEncounterRules, partyThresholds } from '../encounters/encounterDifficulty'
import { budgetOf, levelForXp, type FittedLevel, type NpcFight } from '../encounters/npcLevel'
import { characterUpdateInput } from '../levelUp/levelRemoval'
import type { Character, CharacterInventoryItem } from '../storage/character'
import { CharacterStore, type CharacterCreateInput } from '../storage/characterStore'
import {
	conceptPrompt,
	conceptSchema,
	heldOf,
	loadNpcLists,
	notesText,
	picksPrompt,
	picksSchema,
	SUBCLASS_LEVEL,
	textsPrompt,
	textsSchema,
	validateConcept,
	validatePicks,
	validateTexts,
	type NpcConcept,
	type NpcLists,
	type NpcTexts,
	type ValidConcept,
} from './aiNpc'
import { drawPortrait, portraitsFor } from './aiPortrait'
import { buildNpc, heldEquipmentText } from './buildNpc'
import { nameKey, type NpcOffer } from './namePicker'
import { handBonuses, heldEnchantments } from './npcGear'

/** D471: the same run makes a player character on the home screen. */
export type CreatedKind = 'npc' | 'character'

export interface NpcResult {
	id: string
	/** The sentence named no level: the AI chose it. */
	levelGuessed: boolean
	/** D482: the words that led to a player character's level; empty when the AI gave none. */
	levelReason: string
	/** D475: the level the app chose for the party instead of the AI's guess. */
	fittedLevel: FittedLevel | null
	magicItems: string[]
	/** What the AI asked for and the rules or the lists refused. */
	replaced: string[]
	textsMissing: boolean
	/** Chosen but not on the sheet yet, below the subclass level; a later "level 5" uses it. */
	plannedSubclass: NpcConcept['subclass']
	fallbackModel: string | null
	/** The NPC before the last change, for Undo. */
	previous: Character | null
}

export interface NpcJob {
	/** What is going on now; null = nothing runs. */
	step: string | null
	asked: 'create' | 'change'
	/** Which screen the run belongs to. */
	kind: CreatedKind
	error: AiError | null
	result: NpcResult | null
}

/* The calls outlive the screen that started them, so their state lives outside React. A page reload drops it. */
let job: NpcJob = { step: null, asked: 'create', kind: 'npc', error: null, result: null }
const listeners = new Set<() => void>()

function setJob(next: Partial<NpcJob>): void {
	job = { ...job, ...next }
	for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

export function useNpcJob(): NpcJob {
	return useSyncExternalStore(subscribe, () => job)
}

/** Opens the change field for an NPC the last answer was not about. */
export function selectNpc(id: string): void {
	if (job.step !== null || job.result?.id === id) return
	setJob({ asked: 'change', kind: 'npc', error: null, result: { id, levelGuessed: false, levelReason: '', fittedLevel: null, magicItems: [], replaced: [], textsMissing: false, plannedSubclass: null, fallbackModel: null, previous: null } })
}

class AiFailure extends Error {
	readonly aiError: AiError
	constructor(error: AiError) {
		super(error.message)
		this.aiError = error
	}
}

/** Every call of one run, so the screen can say which model answered. */
function asker(settings: AiSettings) {
	const provider = geminiProvider(settings)
	const used = { fallbackModel: null as string | null }
	return {
		used,
		async ask<T>(prompt: string, schema: ResponseSchema, validate: (value: unknown) => T | null): Promise<T> {
			const answer = await provider.generateJson(prompt, schema)
			if (!answer.ok) throw new AiFailure(answer.error)
			used.fallbackModel = answer.fallbackModel ?? used.fallbackModel
			const value = validate(answer.value)
			if (value === null) throw new AiFailure(aiError('invalid-answer', JSON.stringify(answer.value).slice(0, 300)))
			return value
		},
	}
}

/** Every string stored on the character, its choices first: whatever a rebuild offers under one of these names, the NPC has. */
export function storedNames(character: Character): string[] {
	const { name: _name, appearance: _appearance, backstory: _backstory, notes: _notes, portrait: _portrait, expertiseSkills, masteries, spellChoices, inventory, ...rest } = character
	const names: string[] = []
	const walk = (value: unknown): void => {
		if (typeof value === 'string') names.push(value)
		// A language's grantedBy reads "creation", which is also a spell.
		else if (typeof value === 'object' && value !== null) Object.entries(value).forEach(([key, entry]) => key !== 'grantedBy' && walk(entry))
	}
	// Expertise and masteries are ranked against the same names elsewhere, prepared spells against the rest of the book.
	// Feats choose their spells before the class does, so their own picks stand first, or they would take the prepared ones.
	const featPicks = [character.grantedFeats, character.featAsiChoices]
	const bookPicks = character.spellbooks?.flatMap((book) => [book.mastery, book.signature])
	;[expertiseSkills, masteries, featPicks, bookPicks, spellChoices, rest, inventory].forEach(walk)
	return [...new Set(names)]
}

/** The build's own words for the NPC as stored; a string = why the AI cannot change it. */
export function conceptOf(character: Character, lists: NpcLists, plannedSubclass: NpcConcept['subclass'] = null): NpcConcept | string {
	const [cls, second] = character.classes
	const { abilityScores, species, background } = character
	const who = character.npc ? 'NPC' : 'character'
	if (second) return `Only ${character.npc ? 'an NPC' : 'a character'} with one class can be changed by AI.`
	if (!cls || !abilityScores || !species || !background) return `This ${who} is not finished. Finish it with Edit first.`
	const known = lists.classes.find((entry) => entry.name === cls.className && entry.source === cls.classSource)
	if (!known || !lists.backgrounds.some((entry) => entry.name === background.name && entry.source === background.source)) return `The class or background of this ${who} is not on the lists the AI works with.`
	return {
		...(character.npc ? {} : { forPlayer: true }),
		name: character.name,
		level: cls.level,
		className: cls.className,
		classSource: cls.classSource,
		subclass: known.subclasses.find((entry) => entry.name === (cls.subclass ?? plannedSubclass?.name)) ?? (cls.level < SUBCLASS_LEVEL ? null : (known.subclasses[0] ?? null)),
		species: { name: species.name, source: species.source },
		background: { name: background.name, source: background.source },
		abilityPriority: [...ABILITIES].sort((a, b) => abilityScores.scores[b] - abilityScores.scores[a]),
		abilityScores,
		abilityBonus: character.abilityBonus,
		hitPointLevels: character.hitPointLevels,
	}
}

/** Items on the sheet that a rebuild of the same NPC does not give: the DM added them by hand. */
export function itemsAddedByHand(inventory: readonly CharacterInventoryItem[], rebuilt: readonly CharacterInventoryItem[]): CharacterInventoryItem[] {
	const key = (row: CharacterInventoryItem) => `${row.name}|${row.source}`
	const given = new Set(rebuilt.map(key))
	return inventory.filter((row) => row.custom || !given.has(key(row)))
}

const heldLines = (offers: readonly NpcOffer[], held: ReadonlySet<string>): string[] =>
	offers.flatMap((offer) => {
		const names = heldOf(offer, held)
		return names.length > 0 ? [`${offer.label}: ${names.join(', ')}`] : []
	})

const keysOf = (character: Character): Set<string> => new Set(storedNames(character).map(nameKey))

/** null texts stay null: the NPC is saved without them and the screen says so. */
async function correctTexts(texts: NpcTexts | null, refused: string[], ask: ReturnType<typeof asker>['ask'], concept: NpcConcept, lists: NpcLists, has: string[]): Promise<NpcTexts | null> {
	if (!texts) return null
	const written = JSON.stringify(texts).toLowerCase()
	const mentioned = refused.filter((name) => written.includes(name.toLowerCase()))
	if (mentioned.length === 0) return texts
	setJob({ step: 'Correcting the notes…' })
	// A limit reached here costs only the correction; the notes then still name a refused pick, which the screen lists.
	return ask(textsPrompt(texts, concept, lists, mentioned, has), textsSchema(concept.forPlayer), validateTexts).catch(() => texts)
}

/** D475: a party in the description wins over the one in the form; null = no whole party is known. */
async function fitLevel(fight: NpcFight, stated: ValidConcept['party']): Promise<FittedLevel | null> {
	const size = stated.size ?? fight.party?.size
	const level = stated.level ?? fight.party?.level
	if (size === undefined || level === undefined) return null
	const party = { size, level }
	const rules = await loadEncounterRules()
	const thresholds = partyThresholds(rules, party)
	const { difficulty, enemies } = fight
	return thresholds && { ...levelForXp(budgetOf(thresholds, difficulty) / enemies, rules.xpByCr), party, difficulty, enemies }
}

/** D482: nothing is made and the description stays in its field. */
const NO_LEVEL = 'The description names no level. Add it, for example “level 5”, or say how strong the character should be, for example “strong enough to fight a young dragon with three friends”.'

async function create(description: string, settings: AiSettings, kind: CreatedKind, fight: NpcFight | null): Promise<NpcResult> {
	const { ask, used } = asker(settings)
	const forPlayer = kind === 'character'
	const lists = await loadNpcLists()
	const answered = await ask<ValidConcept>(conceptPrompt(description, lists, undefined, forPlayer), conceptSchema(lists, forPlayer, !forPlayer), (value) => validateConcept(value, lists, undefined, forPlayer))
	const { levelStated, replaced } = answered
	if (answered.levelMissing) throw new Error(NO_LEVEL)
	const fittedLevel = fight && !forPlayer && !levelStated ? await fitLevel(fight, answered.party) : null
	const concept = fittedLevel ? { ...answered.concept, level: fittedLevel.level } : answered.concept
	setJob({ step: 'Choosing spells, feats and gear…' })
	const { offers } = await buildNpc({ ...concept, wanted: [] })
	const pictures = await portraitsFor(concept.species.name)
	const answer = await ask(picksPrompt(description, concept, lists, offers, undefined, pictures.map(({ name }) => name)), picksSchema(forPlayer, pictures.length > 0), (value) => {
		const picks = validatePicks(value, offers)
		return picks && { picks, texts: validateTexts(value), raw: value }
	})
	const build = await buildNpc({ ...concept, wanted: answer.picks.wanted })
	const refused = [...answer.picks.invalid, ...build.unused]
	const texts = await correctTexts(answer.texts, refused, ask, concept, lists, heldLines(build.offers, keysOf({ ...build.input, id: '' } as Character)))
	const portrait = await drawPortrait(answer.raw, pictures)
	const store = new CharacterStore()
	const { id } = store.create({ ...build.input, ...(portrait ? { portrait } : {}), ...(texts ? { notes: notesText(texts, forPlayer), appearance: texts.appearance, ...(texts.backstory ? { backstory: texts.backstory } : {}) } : {}) })
	if (!forPlayer) store.markNpc(id)
	return { id, levelGuessed: !levelStated, levelReason: answered.levelReason, fittedLevel, magicItems: build.magicItems, replaced: [...replaced, ...refused], textsMissing: !texts, plannedSubclass: concept.subclass, fallbackModel: used.fallbackModel, previous: null }
}

async function change(id: string, request: string, settings: AiSettings, last: NpcResult | null): Promise<NpcResult> {
	const { ask, used } = asker(settings)
	const lists = await loadNpcLists()
	const find = () => new CharacterStore().list().find((entry) => entry.id === id)
	const character = find()
	if (!character) throw new Error('The character no longer exists.')
	const current = conceptOf(character, lists, last?.plannedSubclass)
	if (typeof current === 'string') throw new Error(current)
	const { concept, levelStated, levelReason, replaced } = await ask<ValidConcept>(conceptPrompt('', lists, { current, request }), conceptSchema(lists, current.forPlayer), (value) => validateConcept(value, lists, current))
	setJob({ step: 'Choosing what to change…' })

	const heldBy = async (owner: Character) => [...storedNames(owner), ...(await heldEnchantments(owner)), ...(await heldEquipmentText(owner))]
	const bookSpells = character.spellbooks?.flatMap((book) => book.spells.map((spell) => spell.name))
	const same = await buildNpc({ ...current, bookSpells, wanted: await heldBy(character) })
	const bonuses = handBonuses(character.inventory ?? [], same.input.inventory ?? [])
	// A bonus typed by hand comes back on its own row, so it must not also ask for a "+2 Weapon".
	const typed = (row: CharacterInventoryItem) => bonuses.some((bonus) => bonus.name === row.name && bonus.source === row.source && bonus.magicBonus === row.magicBonus)
	const held = await heldBy({ ...character, inventory: character.inventory?.map((row) => (typed(row) ? { ...row, magicBonus: undefined } : row)) })
	const heldKeys = new Set(held.map(nameKey))
	const kept = {
		items: itemsAddedByHand(character.inventory ?? [], same.input.inventory ?? []),
		feats: (character.grantedFeats ?? []).filter((feat) => feat.origin === 'manual'),
		bonuses,
	}
	const { offers } = await buildNpc({ ...concept, bookSpells, wanted: held })
	const answer = await ask(
		picksPrompt('', concept, lists, offers, { request, held: heldKeys, notes: character.notes ?? '', appearance: character.appearance ?? '', backstory: character.backstory ?? '' }),
		picksSchema(concept.forPlayer),
		(value) => {
			const picks = validatePicks(value, offers)
			return picks && { picks, texts: validateTexts(value) }
		},
	)
	const build = await buildNpc({ ...concept, bookSpells, wanted: [...answer.picks.wanted, ...held], kept })
	const asked = new Set(answer.picks.wanted.map(nameKey))
	const refused = [...answer.picks.invalid, ...build.unused.filter((name) => asked.has(nameKey(name)))]
	const builtKeys = keysOf({ ...build.input, id } as Character)
	const texts = await correctTexts(answer.texts, refused, ask, concept, lists, heldLines(build.offers, builtKeys))

	// Read again: the DM may have edited the sheet while the AI was answering.
	const latest = find()
	if (!latest) throw new Error('The character no longer exists.')
	const sameLevel = concept.className === current.className && concept.level === current.level
	const input: CharacterCreateInput = {
		...build.input,
		notes: texts ? notesText(texts, concept.forPlayer) : latest.notes,
		appearance: texts?.appearance || latest.appearance,
		backstory: (concept.forPlayer && texts?.backstory) || latest.backstory,
		portrait: latest.portrait,
		// A new level moves a player character's money by what the book gives there; what was spent or found stays.
		currencyCopper: concept.forPlayer ? Math.max(0, (latest.currencyCopper ?? 0) + (build.input.currencyCopper ?? 0) - (same.input.currencyCopper ?? 0)) : latest.currencyCopper,
		...(latest.familiar && (builtKeys.has('findfamiliar') || builtKeys.has('pactofthechain')) ? { familiar: latest.familiar } : {}),
		...(sameLevel && latest.maxHpOverride !== undefined ? { maxHpOverride: latest.maxHpOverride, currentHp: latest.maxHpOverride } : {}),
	}
	new CharacterStore().update(id, input)
	const levelKept = last?.levelGuessed === true && !levelStated && concept.level === current.level
	const levelGuessed = levelReason !== '' || levelKept
	return {
		id,
		levelGuessed,
		levelReason: levelReason || (levelKept ? last.levelReason : ''),
		fittedLevel: levelKept ? last.fittedLevel : null,
		magicItems: build.magicItems,
		replaced: [...replaced, ...refused],
		textsMissing: !texts,
		plannedSubclass: concept.subclass,
		fallbackModel: used.fallbackModel,
		previous: latest,
	}
}

async function run(asked: NpcJob['asked'], kind: CreatedKind, step: string, work: () => Promise<NpcResult>): Promise<boolean> {
	if (job.step !== null) return false
	setJob({ step, asked, kind, error: null })
	try {
		const result = await work()
		setJob({ step: null, result })
		return true
	} catch (error) {
		setJob({ step: null, error: error instanceof AiFailure ? error.aiError : { kind: 'server', message: error instanceof Error ? error.message : String(error) } })
		return false
	}
}

/** true = the character is saved. */
export const createNpc = (description: string, settings: AiSettings = loadAiSettings(), kind: CreatedKind = 'npc', fight: NpcFight | null = null): Promise<boolean> =>
	run('create', kind, 'Choosing class and species…', () => create(description, settings, kind, fight))

export const changeNpc = (id: string, request: string, settings: AiSettings = loadAiSettings(), kind: CreatedKind = 'npc'): Promise<boolean> =>
	run('change', kind, 'Reading the change…', () => change(id, request, settings, job.result?.id === id ? job.result : null))

export function undoNpcChange(): void {
	const { result } = job
	if (job.step !== null || !result?.previous) return
	try {
		new CharacterStore().update(result.id, characterUpdateInput(result.previous))
		setJob({ error: null, result: { ...result, magicItems: [], replaced: [], textsMissing: false, levelGuessed: false, levelReason: '', fittedLevel: null, previous: null } })
	} catch (error) {
		setJob({ asked: 'change', error: { kind: 'server', message: error instanceof Error ? error.message : String(error) } })
	}
}
