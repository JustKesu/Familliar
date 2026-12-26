import { useSyncExternalStore } from 'react'
import { loadAiSettings, type AiSettings } from '../ai/aiSettings'
import { geminiProvider } from '../ai/gemini'
import { aiError, type ResponseSchema } from '../ai/provider'
import { formatAc, formatMonsterSpeed } from '../monsters/monsterFormat'
import type { Monster, MonsterEntryBlock } from '../monsters/monsterData'
import { CharacterStore } from '../storage/characterStore'
import { monsterIndex } from './encounterDifficulty'
import { EncounterStore, groupName, MAX_AI_TRAITS, type AiTrait, type Encounter, type EncounterGroup } from './encounterStore'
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
const groupProperties: Record<string, ResponseSchema> = {
	group: { type: 'INTEGER' },
	traits: { type: 'ARRAY', items: { type: 'OBJECT', properties: traitProperties, required: ['name', 'text'] } },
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

function groupLine(group: EncounterGroup, monster: Monster | undefined, number: number): string {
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
				]
			: []),
	]
		.filter(Boolean)
		.join(' | ')
}

export function aiNotesPrompt(encounter: Pick<Encounter, 'name' | 'party' | 'notes' | 'groups'>, context: AiNotesContext, sheets: string[], monsterOf: (group: EncounterGroup) => Monster | undefined): string {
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
		'',
		`Encounter: ${encounter.name}`,
		`Description: ${context.description.trim() || '(none)'}`,
		`Environment: ${context.environment || 'not set'}`,
		`Party: ${party || 'not set'}`,
		...(encounter.notes.trim() ? ['The DM\'s notes so far:', encounter.notes.trim()] : []),
		'Groups:',
		...(encounter.groups.length > 0 ? encounter.groups.map((group, index) => groupLine(group, monsterOf(group), index + 1)) : ['(none)']),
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

export interface AiNotes {
	notes: string
	/** By group id; a group the answer leaves out has no entry and keeps its traits. */
	traits: Record<string, AiTrait[]>
	dropped: number
}

/** null = no usable notes. */
export function validateAiNotes(raw: unknown, groupIds: string[]): AiNotes | null {
	if (!isRecord(raw) || typeof raw.notes !== 'string' || raw.notes.trim() === '') return null
	const traits: Record<string, AiTrait[]> = {}
	let dropped = 0
	for (const entry of Array.isArray(raw.groups) ? raw.groups : []) {
		if (!isRecord(entry)) continue
		const id = typeof entry.group === 'number' ? groupIds[entry.group - 1] : undefined
		if (id === undefined) continue
		const kept = (traits[id] ??= [])
		for (const value of Array.isArray(entry.traits) ? entry.traits : []) {
			const trait = allowedTrait(value)
			if (trait && kept.length < MAX_AI_TRAITS) kept.push(trait)
			else dropped++
		}
	}
	return { notes: raw.notes.trim().slice(0, MAX_NOTES), traits, dropped }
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
	const prompt = aiNotesPrompt(encounter, context, sheetLines(encounter.partySheets ?? []), (group) => groupMonster(group, index, data.scaling))
	const answer = await geminiProvider(settings).generateJson(prompt, AI_NOTES_SCHEMA)
	if (!isNewest()) return null
	if (!answer.ok) return { status: 'failed', message: answer.error.message, detail: answer.error.detail }
	const values = validateAiNotes(
		answer.value,
		encounter.groups.map((group) => group.id),
	)
	if (!values) {
		const error = aiError('invalid-answer', JSON.stringify(answer.value).slice(0, 300))
		return { status: 'failed', message: error.message, detail: error.detail }
	}
	store.setAiNotes(id, values.notes, values.traits)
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
