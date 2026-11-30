import type { KeyValueStorage } from '../storage/characterStore'

/** D448: its own key, never part of familliar:settings or of any export. */
export const AI_SETTINGS_KEY = 'familliar:ai'
export const DEFAULT_AI_MODEL = 'gemini-3.5-flash'
/** D450: used once when the default model hits its limit. */
export const FALLBACK_AI_MODEL = 'gemini-3.5-flash-lite'

export interface AiSettings {
	apiKey: string
	model: string
}

function browserStorage(): KeyValueStorage | null {
	try {
		return globalThis.localStorage ?? null
	} catch {
		return null
	}
}

export function loadAiSettings(storage: KeyValueStorage | null = browserStorage()): AiSettings {
	try {
		const raw = storage?.getItem(AI_SETTINGS_KEY)
		const parsed: unknown = raw ? JSON.parse(raw) : null
		const { apiKey, model } = (parsed ?? {}) as { apiKey?: unknown; model?: unknown }
		return {
			apiKey: typeof apiKey === 'string' ? apiKey.trim() : '',
			model: typeof model === 'string' && model.trim() !== '' ? model.trim() : DEFAULT_AI_MODEL,
		}
	} catch {
		return { apiKey: '', model: DEFAULT_AI_MODEL }
	}
}

/** false = the browser refused to store it. */
export function saveAiSettings(settings: AiSettings, storage: KeyValueStorage | null = browserStorage()): boolean {
	try {
		if (!storage) return false
		storage.setItem(AI_SETTINGS_KEY, JSON.stringify({ apiKey: settings.apiKey.trim(), model: settings.model.trim() || DEFAULT_AI_MODEL }))
		return true
	} catch {
		return false
	}
}

export function removeAiSettings(storage: KeyValueStorage | null = browserStorage()): void {
	try {
		storage?.removeItem(AI_SETTINGS_KEY)
	} catch {
		// Blocked storage holds nothing to remove.
	}
}
