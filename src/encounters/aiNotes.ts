import { useSyncExternalStore } from 'react'
import { loadAiSettings, type AiSettings } from '../ai/aiSettings'
import { geminiProvider } from '../ai/gemini'
import { aiError, type ResponseSchema } from '../ai/provider'
import { formatAc, formatMonsterSpeed } from '../monsters/monsterFormat'
import type { Monster, MonsterEntryBlock } from '../monsters/monsterData'
import { CharacterStore } from '../storage/characterStore'
import { resolveCreature } from './aiFill'
import { summonableCount } from './aiSummon'
import { monsterIndex } from './encounterDifficulty'
import { EncounterStore, groupName, MAX_AI_TRAITS, MAX_SUMMON_COUNT, type AiSummon, type AiTrait, type Encounter, type EncounterGroup } from './encounterStore'
import { classLine } from './npcStats'
import { groupMonster, loadScaledMonsterData } from './scaleMonster'
import { plainName } from './trackedUses'

const MAX_TRAIT_NAME = 40
const MAX_TRAIT_TEXT = 300
const MAX_NOTES = 5000

/** What the generator knows and the encounter does not keep. */
export interface AiNotesContext {
	description: string
	environment: string
}

const traitProperties: Record<string, ResponseSchema> = { name: { type: 'STRING' }, text: { type: 'STRING' } }
const summonProperties: Record<string, ResponseSchema> = { name: { type: 'STRING' }, text: { type: 'STRING' }, creature: { type: 'STRING' }, count: { type: 'INTEGER' } }
const groupProperties: Record<string, ResponseSchema> = {
	group: { type: 'INTEGER' },
	traits: { type: 'ARRAY', items: { type: 'OBJECT', properties: traitProperties, required: ['name', 'text'] } },
	summon: { type: 'OBJECT', nullable: true, properties: summonProperties, required: ['name', 'text', 'creature', 'count'] },
}

export const AI_NOTES_SCHEMA: ResponseSchema = {
	type: 'OBJECT',
	properties: { notes: { type: 'STRING' }, groups: { type: 'ARRAY', items: { type: 'OBJECT', properties: groupProperties, required: ['group', 'traits'] } } },
	required: ['notes', 'groups'],
}

/** The recharge tag carries the limit the DM must remember, so it is spelled out before the markup is stripped. */
const abilityName = (name: string): string => plainName(name.replace(/\{@recharge ?(\d?)\}/g, (_, from: string) => ` (Recharge ${from && from !== '6' ? `${from}-6` : '6'})`))

function names(label: string, blocks: MonsterEntryBlock[] | undefined): string | null {
	const list = (blocks ?? []).flatMap((block) => (block.name ? [abilityName(block.name)] : []))
	return list.length > 0 ? `${label}: ${list.join(', ')}` : null
}

/** D468: only a creature that is alone in its group gets the action, and only when something in the bestiary is weak enough. */
function summonable(group: EncounterGroup, monster: Monster | undefined, bestiary: Monster[]): Monster[] {
	return monster && group.members.length === 1 ? bestiary.filter((creature) => summonableCount(monster, creature) > 0) : []
}

function groupLine(group: EncounterGroup, monster: Monster | undefined, number: number, creatures: Monster[]): string {
	return [
		`${number}. ${groupName(group)} x${group.members.length}`,
		`base ${group.monster.name}`,
		...(monster
			? [
					`CR ${monster.cr}`,
					`AC ${plainName(formatAc(monster.ac))}`,
					`HP ${monster.hp.average ?? 'unknown'}`,
					`Speed ${plainName(formatMonsterSpeed(monster.speed))}`,
					names('Traits', monster.trait),
					names('Actions', [...(monster.action ?? []), ...(monster.spellcasting ?? [])]),
					names('Bonus actions', monster.bonus),
					names('Reactions', monster.reaction),
					names('Legendary actions', monster.legendary),
					creatures.length > 0 ? `Can summon up to CR ${creatures.reduce((best, creature) => (creature.crNumber > best.crNumber ? creature : best)).cr}` : null,
				]
			: []),
	]
		.filter(Boolean)
		.join(' | ')
}

export function aiNotesPrompt(encounter: Pick<Encounter, 'name' | 'party' | 'notes' | 'groups'>, context: AiNotesContext, sheets: string[], monsterOf: (group: EncounterGroup) => Monster | undefined, bestiary: Monster[] = []): string {
	const creatures = encounter.groups.map((group) => summonable(group, monsterOf(group), bestiary))
	const offered = bestiary.filter((creature) => creatures.some((list) => list.includes(creature)))
	const party = [
		encounter.party ? `${encounter.party.size} player characters of level ${encounter.party.level}` : '',
		sheets.length > 0 ? `character sheets: ${sheets.join('; ')}` : '',
	]
		.filter(Boolean)
		.join('; ')
	return [
		'You help a Dungeon Master run a D&D 5e (2024 rules) encounter. The input can be in any language, Czech included; answer in English.',
		'Rules:',
		`- notes: how to run the fight, plain text without markdown, at most ${MAX_NOTES / 2} characters, in three parts:`,
		'  - "Tactics:" how the enemies use the terrain and the environment.',
		'  - "Enemies:" the personality and goal of each enemy.',
		'  - "Remember:" a short list of the abilities and limited uses the DM must not forget, one per line starting with "- ".',
		'- Never change a number of a creature and never give it attacks it does not have.',
		'- groups: one entry for every group below, with its number and 0 to 2 terrain traits that fit the described terrain; an empty array when none fits.',
		'  - A trait may only give advantage or disadvantage, movement, hiding, cover or terrain effects.',
		'  - A trait never has dice, "DC", an attack bonus, damage, hit points or any number. The only numbers allowed are distances written like "10 ft".',
		`  - name: at most ${MAX_TRAIT_NAME} characters. text: at most ${MAX_TRAIT_TEXT} characters.`,
		...(offered.length > 0
			? [
					'- summon: null for almost every group. At most one group in the whole encounter gets a summoning action, only when calling creatures clearly fits its theme (a necromancer raising skeletons) or the description asks for it, only a group whose line says "Can summon", and never one that already summons creatures.',
					'  - creature: a name copied exactly from the "Creatures to summon" list, not above the CR in the group\'s line.',
					`  - count: how many appear, 1 to ${MAX_SUMMON_COUNT}. The app may lower it, so never write the count in the notes.`,
					'  - name: a short name of the action. text: one sentence on how the summoning looks, without any number and without rules; the app writes the rules.',
				]
			: ['- summon: null for every group.']),
		'',
		...(offered.length > 0 ? ['Creatures to summon (name | CR):', ...offered.map((creature) => `${creature.name} | ${creature.cr}`), ''] : []),
		`Encounter: ${encounter.name}`,
		`Description: ${context.description.trim() || '(none)'}`,
		`Environment: ${context.environment || 'not set'}`,
		`Party: ${party || 'not set'}`,
		...(encounter.notes.trim() ? ['The DM\'s notes so far:', encounter.notes.trim()] : []),
		'Groups:',
		...(encounter.groups.length > 0 ? encounter.groups.map((group, index) => groupLine(group, monsterOf(group), index + 1, creatures[index]!)) : ['(none)']),
	].join('\n')
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const DISTANCE = /\b\d+[\s-]*(?:ft|feet)\b/gi
const FORBIDDEN = /\d*d\d+|\bdc(?![a-z])|\bhit points?\b|\bhp\b|\battack bonus|\bbonus (?:to|on) (?:its |their |the )?(?:hit|attack)/i

/** D451: null = the trait breaks the rules (dice, DC, attack bonus, hit points, a number that is not a distance, too long). */
export function allowedTrait(raw: unknown): AiTrait | null {
	if (!isRecord(raw) || typeof raw.name !== 'string' || typeof raw.text !== 'string') return null
	const name = raw.name.replace(/\s+/g, ' ').trim()
	const text = raw.text.replace(/\s+/g, ' ').trim()
	if (name === '' || text === '' || name.length > MAX_TRAIT_NAME || text.length > MAX_TRAIT_TEXT) return null
	const all = `${name}\n${text}`
	return FORBIDDEN.test(all) || /\p{N}/u.test(all.replace(DISTANCE, '')) ? null : { name, text }
}

/** D468: null = no known creature, one too strong for this summoner, or wording that breaks the trait rules. */
export function allowedSummon(raw: unknown, group: EncounterGroup, monster: Monster | undefined, bestiary: Monster[]): AiSummon | null {
	const words = allowedTrait(raw)
	if (!words || !monster || group.members.length !== 1 || !isRecord(raw) || typeof raw.creature !== 'string') return null
	const wanted = typeof raw.count === 'number' && Number.isInteger(raw.count) ? Math.max(1, raw.count) : 1
	const name = resolveCreature(raw.creature, raw.creature, bestiary)
	const creature = bestiary.find((other) => other.name === name)
	const count = creature ? Math.min(wanted, summonableCount(monster, creature)) : 0
	return creature && count > 0 ? { ...words, monster: { name: creature.name, source: creature.source }, count } : null
}

export interface AiNotes {
	notes: string
	/** By group id; a group the answer leaves out has no entry and keeps its traits. */
	traits: Record<string, AiTrait[]>
	dropped: number
	/** D468: by group id, at most one; a group without an entry cannot summon. */
	summons: Record<string, AiSummon>
	/** The AI offered a summoning action and none could be used. */
	summonDropped: boolean
}

/** null = no usable notes. */
export function validateAiNotes(raw: unknown, groupIds: string[], summonOf: (raw: unknown, groupIndex: number) => AiSummon | null = () => null): AiNotes | null {
	if (!isRecord(raw) || typeof raw.notes !== 'string' || raw.notes.trim() === '') return null
	const traits: Record<string, AiTrait[]> = {}
	let dropped = 0
	const summons: Record<string, AiSummon> = {}
	let offered = false
	for (const entry of Array.isArray(raw.groups) ? raw.groups : []) {
		if (!isRecord(entry)) continue
		const id = typeof entry.group === 'number' ? groupIds[entry.group - 1] : undefined
		if (id === undefined) continue
		if (isRecord(entry.summon)) {
			offered = true
			const summon = Object.keys(summons).length === 0 ? summonOf(entry.summon, (entry.group as number) - 1) : null
			if (summon) summons[id] = summon
		}
		const kept = (traits[id] ??= [])
		for (const value of Array.isArray(entry.traits) ? entry.traits : []) {
			const trait = allowedTrait(value)
			if (trait && kept.length < MAX_AI_TRAITS) kept.push(trait)
			else dropped++
		}
	}
	return { notes: raw.notes.trim().slice(0, MAX_NOTES), traits, dropped, summons, summonDropped: offered && Object.keys(summons).length === 0 }
}

export type AiNotesJob =
	| { status: 'writing' }
	| ({ status: 'done'; fallbackModel?: string } & AiNotes)
	| { status: 'failed'; message: string; detail?: string }

/* The call outlives the screen that started it, so its state lives outside React. A page reload drops it. */
const jobs = new Map<string, AiNotesJob>()
const listeners = new Set<() => void>()
/** The newest call per encounter; an older answer describes monsters that may have been replaced since (D452). */
const newest = new Map<string, symbol>()

function setJob(id: string, job: AiNotesJob): void {
	jobs.set(id, job)
	for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

export function useAiNotesJob(id: string | null): AiNotesJob | undefined {
	return useSyncExternalStore(subscribe, () => (id === null ? undefined : jobs.get(id)))
}

function sheetLines(ids: string[]): string[] {
	try {
		return new CharacterStore()
			.list()
			.filter((character) => ids.includes(character.id))
			.map(classLine)
	} catch {
		return []
	}
}

/** null = a newer call took over, so nothing was saved. */
async function run(id: string, context: AiNotesContext, settings: AiSettings, isNewest: () => boolean): Promise<AiNotesJob | null> {
	const data = await loadScaledMonsterData()
	const store = new EncounterStore()
	const encounter = store.get(id)
	if (!encounter) return { status: 'failed', message: 'The encounter no longer exists.' }
	const index = monsterIndex(data.monsters)
	const monsterOf = (group: EncounterGroup) => groupMonster(group, index, data.scaling)
	const prompt = aiNotesPrompt(encounter, context, sheetLines(encounter.partySheets ?? []), monsterOf, data.monsters)
	const answer = await geminiProvider(settings).generateJson(prompt, AI_NOTES_SCHEMA)
	if (!isNewest()) return null
	if (!answer.ok) return { status: 'failed', message: answer.error.message, detail: answer.error.detail }
	const values = validateAiNotes(
		answer.value,
		encounter.groups.map((group) => group.id),
		(raw, position) => allowedSummon(raw, encounter.groups[position]!, monsterOf(encounter.groups[position]!), data.monsters),
	)
	if (!values) {
		const error = aiError('invalid-answer', JSON.stringify(answer.value).slice(0, 300))
		return { status: 'failed', message: error.message, detail: error.detail }
	}
	store.setAiNotes(id, values.notes, values.traits, values.summons)
	return { status: 'done', fallbackModel: answer.fallbackModel, ...values }
}

/** D451: the second AI call; the answer is saved to the encounter whether or not its screen is still open. */
export async function writeAiNotes(id: string, context: AiNotesContext, settings: AiSettings = loadAiSettings()): Promise<void> {
	const call = Symbol(id)
	const isNewest = () => newest.get(id) === call
	newest.set(id, call)
	setJob(id, { status: 'writing' })
	try {
		const job = await run(id, context, settings, isNewest)
		if (job && isNewest()) setJob(id, job)
	} catch (error) {
		if (isNewest()) setJob(id, { status: 'failed', message: error instanceof Error ? error.message : String(error) })
	}
}

/** Drops a running call: its monsters were replaced and no new notes are asked for. */
export function cancelAiNotes(id: string): void {
	if (!newest.delete(id)) return
	jobs.delete(id)
	for (const listener of listeners) listener()
}
