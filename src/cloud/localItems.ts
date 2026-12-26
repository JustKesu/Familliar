import { ENCOUNTER_SCHEMA_VERSION, EncounterStore, migrateEncounter } from '../encounters/encounterStore'
import { isMonsterLibraryEntry, MONSTER_LIBRARY_SCHEMA_VERSION, MonsterLibraryStore } from '../monsters/monsterLibrary'
import { CURRENT_SCHEMA_VERSION } from '../storage/character'
import { CharacterStore, storedCharacterOrNull } from '../storage/characterStore'
import { applyFlame, applyTheme, hasStoredSettings, loadSettings, saveSettings, type AppSettings } from '../storage/settingsStore'
import type { SyncKind, SyncRead, SyncWrite } from '../storage/syncItems'

/** Settings are one item; the AI key is not among them and never leaves the browser (D448, D472). */
export const SETTINGS_ID = 'app'

export interface LocalKind {
	schema: number
	read(): SyncRead
	write(change: SyncWrite): void
	/** Cloud data saved at `schema`, brought to this app's schema; null when it does not validate. */
	migrate(data: unknown, schema: number): unknown
}

function readSettings(): SyncRead {
	if (!hasStoredSettings()) return { present: false, items: [], unreadable: [] }
	const data = loadSettings()
	return { present: true, items: [{ id: SETTINGS_ID, data, raw: data }], unreadable: [] }
}

function isSettings(value: unknown): value is AppSettings {
	const { theme, flame, dismissedSavantNotices } = (value ?? {}) as Partial<AppSettings>
	return (theme === 'dark' || theme === 'light') && typeof flame === 'boolean' && Array.isArray(dismissedSavantNotices)
}

export const LOCAL_KINDS: Record<SyncKind, LocalKind> = {
	character: {
		schema: CURRENT_SCHEMA_VERSION,
		read: () => new CharacterStore().readForSync(),
		write: (change) => new CharacterStore().applySync(change),
		migrate: (data) => storedCharacterOrNull(data),
	},
	encounter: {
		schema: ENCOUNTER_SCHEMA_VERSION,
		read: () => new EncounterStore().readForSync(),
		write: (change) => new EncounterStore().applySync(change),
		migrate: migrateEncounter,
	},
	monster: {
		schema: MONSTER_LIBRARY_SCHEMA_VERSION,
		read: () => new MonsterLibraryStore().readForSync(),
		write: (change) => new MonsterLibraryStore().applySync(change),
		migrate: (data) => (isMonsterLibraryEntry(data) ? data : null),
	},
	settings: {
		schema: 1,
		read: readSettings,
		write: ({ put }) => {
			const settings = put[0]?.data
			if (!isSettings(settings)) return
			saveSettings(settings)
			applyTheme(settings.theme)
			applyFlame(settings.flame)
		},
		migrate: (data) => (isSettings(data) ? data : null),
	},
}
