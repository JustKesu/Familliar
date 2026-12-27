import { ABILITIES } from '../abilities/abilityScores'
import { loadAiSettings, type AiSettings } from '../ai/aiSettings'
import { geminiProvider } from '../ai/gemini'
import { aiError, type AiError, type ResponseSchema } from '../ai/provider'
import { loadEncounterRules, partyThresholds } from '../encounters/encounterDifficulty'
import { budgetOf, levelForXp, type FittedLevel, type NpcFight } from '../encounters/npcLevel'
import type { Character, CharacterInventoryItem } from '../storage/character'
import { characterUpdateInput, CharacterStore, type CharacterCreateInput } from '../storage/characterStore'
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
import { loadCharacterMaxHp } from '../hitPoints/hpDefault'
import { nameKey, type NpcOffer } from './namePicker'
import { handBonuses, heldEnchantments, mergeInventory } from './npcGear'
import { currentJob, setJob, type CreatedKind, type NpcJob, type NpcResult } from './npcJobState'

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
	return ask(textsPrompt(texts, concept, lists, mentioned, has), textsSchema(concept.forPlayer), validateTexts).then(
		(corrected) => ({
			appearance: corrected.appearance || texts.appearance,
			...(corrected.backstory || texts.backstory ? { backstory: corrected.backstory || texts.backstory } : {}),
			personality: corrected.personality || texts.personality,
			tactics: corrected.tactics || texts.tactics,
			remember: corrected.remember.length > 0 ? corrected.remember : texts.remember,
		}),
		() => texts,
	)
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

/** D483: nothing is made and the description stays in its field. */
const NO_LEVEL = 'The description names no level. Add it, for example “level 5”, or say how strong the character should be, for example “strong enough to fight a young dragon with three friends”.'

const wrongLevel = (level: number) => `A character can have a level from 1 to 20, not ${level}. Change the level in the text and try again.`

async function create(description: string, settings: AiSettings, kind: CreatedKind, fight: NpcFight | null): Promise<NpcResult> {
	const { ask, used } = asker(settings)
	const forPlayer = kind === 'character'
	const lists = await loadNpcLists()
	const answered = await ask<ValidConcept>(conceptPrompt(description, lists, undefined, forPlayer), conceptSchema(lists, forPlayer, !forPlayer), (value) => validateConcept(value, lists, undefined, forPlayer))
	const { levelStated, replaced } = answered
	if (answered.levelMissing) throw new Error(NO_LEVEL)
	if (forPlayer && answered.levelRefused !== null) throw new Error(wrongLevel(answered.levelRefused))
	const fittedLevel = fight && !forPlayer && !levelStated ? await fitLevel(fight, answered.party) : null
	const concept = fittedLevel ? { ...answered.concept, level: fittedLevel.level } : answered.concept
	setJob({ step: 'Choosing spells, feats and gear…' })
	const { offers } = await buildNpc({ ...concept, wanted: [] })
	const pictures = await portraitsFor(concept.species.name)
	const answer = await ask(picksPrompt(description, concept, lists, offers, undefined, pictures.map(({ name }) => name)), picksSchema(forPlayer, pictures.length > 0), (value) => {
		const picks = validatePicks(value, offers)
		return picks && { picks, texts: validateTexts(value), raw: value }
	})
	const build = await buildNpc({ ...concept, wanted: answer.picks.wanted, asked: answer.picks.asked })
	const refused = [...answer.picks.invalid, ...build.unused]
	const texts = await correctTexts(answer.texts, refused, ask, concept, lists, heldLines(build.offers, keysOf({ ...build.input, id: '' } as Character)))
	const portrait = await drawPortrait(answer.raw, pictures)
	const store = new CharacterStore()
	const { id } = store.create({ ...build.input, ...(portrait ? { portrait } : {}), ...(texts ? { notes: notesText(texts, forPlayer), appearance: texts.appearance, ...(texts.backstory ? { backstory: texts.backstory } : {}) } : {}) })
	if (!forPlayer) store.markNpc(id)
	return { id, levelGuessed: !levelStated, levelReason: answered.levelReason, fittedLevel, magicItems: build.magicItems, replaced: [...replaced, ...refused], textsMissing: !texts, plannedSubclass: concept.subclass, fallbackModel: used.fallbackModel, previous: null }
}

/** What a rebuild starts from: the names the stored character has, what was added by hand, and the same character built again. */
async function rebuildBase(stored: Character, current: NpcConcept) {
	const heldBy = async (owner: Character) => [...storedNames(owner), ...(await heldEnchantments(owner)), ...(await heldEquipmentText(owner))]
	const bookSpells = stored.spellbooks?.flatMap((book) => book.spells.map((spell) => spell.name))
	const plain = await buildNpc({ ...current, bookSpells, previous: stored, wanted: await heldBy(stored) })
	const bonuses = handBonuses(stored.inventory ?? [], plain.input.inventory ?? [])
	// A bonus typed by hand comes back on its own row, so it must not also ask for a "+2 Weapon".
	const typed = (row: CharacterInventoryItem) => bonuses.some((bonus) => bonus.name === row.name && bonus.source === row.source && bonus.magicBonus === row.magicBonus)
	const held = await heldBy({ ...stored, inventory: stored.inventory?.map((row) => (typed(row) ? { ...row, magicBonus: undefined } : row)) })
	const kept = {
		items: itemsAddedByHand(stored.inventory ?? [], plain.input.inventory ?? []),
		feats: (stored.grantedFeats ?? []).filter((feat) => feat.origin === 'manual'),
		bonuses,
	}
	const plan = { bookSpells, previous: stored, kept }
	return { held, plan, same: await buildNpc({ ...current, ...plan, wanted: held }) }
}

const EDITED = 'The level or class was changed on the sheet while AI was working, so nothing else was changed. Try again.'

/** An answer that leaves out a part the notes have would delete it. */
function keepsNotes(texts: NpcTexts, notes: string): boolean {
	const has = (...headings: string[]) => headings.some((heading) => notes.split('\n').includes(`${heading}:`))
	return (texts.personality !== '' || !has('Personality')) && (texts.tactics !== '' || !has('Tactics', 'How to play')) && (texts.remember.length > 0 || !has('Remember'))
}

async function change(id: string, request: string, settings: AiSettings, last: NpcResult | null): Promise<NpcResult> {
	const { ask, used } = asker(settings)
	const lists = await loadNpcLists()
	const find = () => {
		const found = new CharacterStore().list().find((entry) => entry.id === id)
		if (!found) throw new Error('The character no longer exists.')
		return found
	}
	const conceptNow = (stored: Character) => {
		const found = conceptOf(stored, lists, last?.plannedSubclass)
		if (typeof found === 'string') throw new Error(found)
		return found
	}
	const character = find()
	const current = conceptNow(character)
	const { concept, levelStated, levelReason, levelRefused, replaced } = await ask<ValidConcept>(conceptPrompt('', lists, { current, request }), conceptSchema(lists, current.forPlayer), (value) => validateConcept(value, lists, current))
	if (current.forPlayer && levelRefused !== null) throw new Error(wrongLevel(levelRefused))
	setJob({ step: 'Choosing what to change…' })

	const start = await rebuildBase(character, current)
	const { offers } = await buildNpc({ ...concept, ...start.plan, wanted: start.held })
	const answer = await ask(
		picksPrompt('', concept, lists, offers, { request, held: new Set(start.held.map(nameKey)), notes: character.notes ?? '', appearance: character.appearance ?? '', backstory: character.backstory ?? '' }),
		picksSchema(concept.forPlayer),
		(value) => {
			const picks = validatePicks(value, offers)
			return picks && { picks, texts: validateTexts(value) }
		},
	)
	const { asked, wanted, invalid } = answer.picks
	const buildOn = async (base: typeof start) => ({ base, build: await buildNpc({ ...concept, ...base.plan, asked, wanted: [...wanted, ...base.held] }) })
	let done = await buildOn(start)
	const askedKeys = new Set(wanted.map(nameKey))
	const refused = [...invalid, ...done.build.unused.filter((name) => askedKeys.has(nameKey(name)))]
	const texts = await correctTexts(answer.texts, refused, ask, concept, lists, heldLines(done.build.offers, keysOf({ ...done.build.input, id } as Character)))

	// Read again: the DM may have edited the sheet while the AI was answering.
	const latest = find()
	if (JSON.stringify(latest) !== JSON.stringify(character)) {
		const now = conceptNow(latest)
		if (now.level !== current.level || now.className !== current.className || now.subclass?.name !== current.subclass?.name) throw new Error(EDITED)
		done = await buildOn(await rebuildBase(latest, now))
	}
	const { build, base } = done
	const builtKeys = keysOf({ ...build.input, id } as Character)
	const sameLevel = concept.className === current.className && concept.level === current.level
	const newNotes = texts && keepsNotes(texts, latest.notes ?? '') ? notesText(texts, concept.forPlayer) : null
	/** A text written by hand in the meantime wins over the AI's. */
	const textOf = (field: 'notes' | 'appearance' | 'backstory', written: string | null | undefined) => (latest[field] === character[field] && written) || latest[field]
	const swapped = latest.divineSoulSpell
	const keepsSwap = swapped && build.input.divineSoulAffinity === latest.divineSoulAffinity && !build.input.spellChoices?.some((choice) => choice.spells.some((spell) => spell.name === swapped.name))
	const input: CharacterCreateInput = {
		...build.input,
		name: latest.name === character.name ? build.input.name : latest.name,
		inventory: mergeInventory(latest.inventory ?? [], base.same.input.inventory ?? [], build.input.inventory ?? []),
		...(keepsSwap ? { divineSoulSpell: swapped } : {}),
		notes: textOf('notes', newNotes),
		appearance: textOf('appearance', texts?.appearance),
		backstory: textOf('backstory', concept.forPlayer ? texts?.backstory : null),
		portrait: latest.portrait,
		// A new level moves a player character's money by what the book gives there; what was spent or found stays.
		currencyCopper: concept.forPlayer ? Math.max(0, (latest.currencyCopper ?? 0) + (build.input.currencyCopper ?? 0) - (base.same.input.currencyCopper ?? 0)) : latest.currencyCopper,
		...(latest.familiar && (builtKeys.has('findfamiliar') || builtKeys.has('pactofthechain')) ? { familiar: latest.familiar } : {}),
	}
	const maxHp = await loadCharacterMaxHp({ ...input, id } as Character)
	const hitPoints = sameLevel && latest.maxHpOverride !== undefined ? { maxHpOverride: latest.maxHpOverride, currentHp: latest.maxHpOverride } : maxHp.status === 'known' ? { currentHp: maxHp.value } : {}
	new CharacterStore().update(id, { ...input, ...hitPoints })
	const levelKept = last?.levelGuessed === true && !levelStated && concept.level === current.level
	const levelGuessed = levelReason !== '' || levelKept
	return {
		id,
		levelGuessed,
		levelReason: levelReason || (levelKept ? last.levelReason : ''),
		fittedLevel: levelKept ? last.fittedLevel : null,
		magicItems: build.magicItems,
		replaced: [...replaced, ...refused],
		textsMissing: !newNotes,
		plannedSubclass: concept.subclass,
		fallbackModel: used.fallbackModel,
		previous: latest,
	}
}

async function run(asked: NpcJob['asked'], kind: CreatedKind, step: string, work: () => Promise<NpcResult>): Promise<boolean> {
	if (currentJob().step !== null) return false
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
	run('change', kind, 'Reading the change…', () => change(id, request, settings, currentJob().result?.id === id ? currentJob().result : null))

export function undoNpcChange(): void {
	const { result } = currentJob()
	if (currentJob().step !== null || !result?.previous) return
	try {
		new CharacterStore().update(result.id, characterUpdateInput(result.previous))
		setJob({ error: null, result: { ...result, magicItems: [], replaced: [], textsMissing: false, levelGuessed: false, levelReason: '', fittedLevel: null, previous: null } })
	} catch (error) {
		setJob({ asked: 'change', error: { kind: 'server', message: error instanceof Error ? error.message : String(error) } })
	}
}
