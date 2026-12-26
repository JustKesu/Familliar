import type { KeyValueStorage } from './characterStore'
import { notifyStored } from './syncItems'

/*
 * App settings (D150): a separate key, never part of a character, so no
 * schema version. A missing, corrupt or unreadable value falls back to the
 * defaults instead of throwing — a lost preference is not worth an error.
 */

export type Theme = 'dark' | 'light'

export interface AppSettings {
	theme: Theme
	flame: boolean
	/** D426: ids of the characters whose Savant notice was dismissed. */
	dismissedSavantNotices: string[]
}

export const SETTINGS_KEY = 'familliar:settings'

export const DEFAULT_SETTINGS: AppSettings = { theme: 'dark', flame: true, dismissedSavantNotices: [] }

/** False until the user changes a setting: defaults are never worth uploading. */
export function hasStoredSettings(storage: KeyValueStorage | null = browserStorage()): boolean {
	try {
		return storage?.getItem(SETTINGS_KEY) != null
	} catch {
		return false
	}
}

function browserStorage(): KeyValueStorage | null {
	try {
		return globalThis.localStorage ?? null
	} catch {
		return null
	}
}

export function loadSettings(storage: KeyValueStorage | null = browserStorage()): AppSettings {
	try {
		const raw = storage?.getItem(SETTINGS_KEY)
		if (!raw) return { ...DEFAULT_SETTINGS, dismissedSavantNotices: [] }
		const parsed: unknown = JSON.parse(raw)
		const { theme, flame, dismissedSavantNotices } = (parsed ?? {}) as { theme?: unknown; flame?: unknown; dismissedSavantNotices?: unknown }
		return {
			theme: theme === 'light' || theme === 'dark' ? theme : DEFAULT_SETTINGS.theme,
			flame: typeof flame === 'boolean' ? flame : DEFAULT_SETTINGS.flame,
			dismissedSavantNotices: Array.isArray(dismissedSavantNotices) ? dismissedSavantNotices.filter((id): id is string => typeof id === 'string') : [],
		}
	} catch {
		return { ...DEFAULT_SETTINGS, dismissedSavantNotices: [] }
	}
}

/** D426: remembers for good that this character's Savant notice was dismissed. */
export function dismissSavantNotice(characterId: string, storage: KeyValueStorage | null = browserStorage()): void {
	const settings = loadSettings(storage)
	if (settings.dismissedSavantNotices.includes(characterId)) return
	saveSettings({ ...settings, dismissedSavantNotices: [...settings.dismissedSavantNotices, characterId] }, storage)
}

export function saveSettings(settings: AppSettings, storage: KeyValueStorage | null = browserStorage()): void {
	try {
		storage?.setItem(SETTINGS_KEY, JSON.stringify(settings))
	} catch {
		// Storage full or blocked: the theme still applies for this session.
		return
	}
	notifyStored()
}

export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
	root.dataset.theme = theme
}

/** D224: the flame canvas watches this attribute, so a toggle never re-renders the app tree. */
export function applyFlame(flame: boolean, root: HTMLElement = document.documentElement): void {
	root.dataset.flame = flame ? 'on' : 'off'
}
