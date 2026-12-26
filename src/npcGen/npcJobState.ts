import { useSyncExternalStore } from 'react'
import type { AiError } from '../ai/provider'
import type { FittedLevel } from '../encounters/npcLevel'
import type { Character } from '../storage/character'
import type { NpcConcept } from './aiNpc'

/** D471: the same run makes a player character on the home screen. */
export type CreatedKind = 'npc' | 'character'

export interface NpcResult {
	id: string
	/** The sentence named no level: the AI chose it. */
	levelGuessed: boolean
	/** D483: the words that led to a player character's level; empty when the AI gave none. */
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

export function setJob(next: Partial<NpcJob>): void {
	job = { ...job, ...next }
	for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** The run as it stands; `setJob` replaces the object, so read it again after a call. */
export function currentJob(): NpcJob {
	return job
}

export function useNpcJob(): NpcJob {
	return useSyncExternalStore(subscribe, () => job)
}

/** Opens the change field for an NPC the last answer was not about. */
export function selectNpc(id: string): void {
	if (job.step !== null || job.result?.id === id) return
	setJob({ asked: 'change', kind: 'npc', error: null, result: { id, levelGuessed: false, levelReason: '', fittedLevel: null, magicItems: [], replaced: [], textsMissing: false, plannedSubclass: null, fallbackModel: null, previous: null } })
}
