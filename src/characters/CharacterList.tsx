import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../app/ConfirmDialog'
import { lazyView } from '../app/lazyView'
import { useNpcJob } from '../npcGen/npcJobState'
import type { Character } from '../storage/character'
import type { UnreadableCharacter } from '../storage/characterStore'
import { CharacterCard } from './CharacterCard'
import { UnreadableCharacterCard } from './UnreadableCharacterCard'

const CharacterGenerator = lazyView(() => import('../npcGen/CharacterGenerator').then((module) => module.CharacterGenerator))

export function CharacterList({
	characters,
	unreadable,
	loadError,
	actionError,
	onNew,
	onOpen,
	onRename,
	onExport,
	onDelete,
	onExportUnreadable,
	onDeleteUnreadable,
	onImportFile,
}: {
	characters: Character[]
	unreadable: UnreadableCharacter[]
	loadError: string | null
	actionError: string | null
	onNew: () => void
	onOpen: (id: string) => void
	onRename: (id: string, name: string) => void
	onExport: (id: string) => void
	onDelete: (id: string) => void
	onExportUnreadable: (key: string) => void
	onDeleteUnreadable: (key: string) => void
	onImportFile: (file: File) => void
}): ReactNode {
	const [deletingId, setDeletingId] = useState<string | null>(null)
	const job = useNpcJob()
	// Back from the sheet of a character AI has just made, its change field is still there.
	const [aiOpen, setAiOpen] = useState(() => job.kind === 'character' && (job.step !== null || job.error !== null || characters.some((character) => character.id === job.result?.id)))
	const fileInputRef = useRef<HTMLInputElement>(null)
	const newRef = useRef<HTMLButtonElement>(null)
	const focusNewAfterRender = useRef(false)
	const [deletingUnreadableKey, setDeletingUnreadableKey] = useState<string | null>(null)
	const deleting = characters.find((character) => character.id === deletingId)
	const deletingUnreadable = unreadable.find((entry) => entry.key === deletingUnreadableKey)

	// Runs after the dialog's own focus-restore (it points at a card that is gone by then).
	useEffect(() => {
		if (!focusNewAfterRender.current) return
		focusNewAfterRender.current = false
		newRef.current?.focus()
	})

	return (
		<main className="char-list-page">
			<div className="char-list-head">
				<h2>Your characters</h2>
				<div className="char-list-head__actions">
					<button type="button" className="char-import-btn" aria-expanded={aiOpen} onClick={() => setAiOpen(!aiOpen)}>
						Create with AI
					</button>
					<button type="button" className="char-import-btn" onClick={() => fileInputRef.current?.click()}>
						Import character
					</button>
				</div>
				<input
					ref={fileInputRef}
					type="file"
					accept=".json,application/json"
					hidden
					onChange={(event) => {
						const file = event.target.files?.[0]
						if (file) onImportFile(file)
						event.target.value = ''
					}}
				/>
			</div>

			{loadError && (
				<p className="error">
					Could not read saved characters: {loadError}
					<br />
					Delete or fix the saved data in this browser&apos;s storage, or import a character file once the underlying problem is resolved.
				</p>
			)}
			{actionError && <p className="error">{actionError}</p>}

			{aiOpen && <CharacterGenerator kind="character" characters={characters} onOpen={onOpen} />}

			<ul className="char-grid">
				<li>
					<button ref={newRef} type="button" className="char-new" aria-label="New character" onClick={onNew}>
						<span className="char-new__plus" aria-hidden="true">
							+
						</span>
						<span className="char-new__label" aria-hidden="true">
							New character
						</span>
					</button>
				</li>
				{!loadError &&
					characters.map((character) => (
						<CharacterCard key={character.id} character={character} onOpen={onOpen} onRename={onRename} onExport={onExport} onRequestDelete={setDeletingId} />
					))}
				{!loadError &&
					unreadable.map((entry) => (
						<UnreadableCharacterCard key={entry.key} entry={entry} onExport={onExportUnreadable} onRequestDelete={setDeletingUnreadableKey} />
					))}
			</ul>
			{!loadError && characters.length === 0 && unreadable.length === 0 && <p className="char-empty">No characters yet.</p>}

			{deleting && (
				<ConfirmDialog
					title={`Delete ${deleting.name}?`}
					body="This removes the character from this browser. It cannot be undone."
					safeLabel="Keep"
					destructiveLabel="Delete"
					onSafe={() => setDeletingId(null)}
					onDestructive={() => {
						focusNewAfterRender.current = true
						setDeletingId(null)
						onDelete(deleting.id)
					}}
				/>
			)}
			{deletingUnreadable && (
				<ConfirmDialog
					title={`Delete ${deletingUnreadable.name ?? 'Unnamed character'}?`}
					body="This removes the damaged entry from this browser. It cannot be undone."
					safeLabel="Keep"
					destructiveLabel="Delete"
					onSafe={() => setDeletingUnreadableKey(null)}
					onDestructive={() => {
						focusNewAfterRender.current = true
						setDeletingUnreadableKey(null)
						onDeleteUnreadable(deletingUnreadable.key)
					}}
				/>
			)}
		</main>
	)
}
