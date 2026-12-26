import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../app/ConfirmDialog'
import { download } from '../app/download'
import { monsterIndex } from '../encounters/encounterDifficulty'
import { EncounterStore } from '../encounters/encounterStore'
import { libraryMonster, loadScalingTables, type ScalingTables } from '../encounters/scaleMonster'
import { useMobileLayout } from '../sheet/useMobileLayout'
import { titleCase } from '../sheet/BeastStatBlock'
import { EMPTY_FILTER, filterLibrary, filterMonsters, filterOptions, type BestiaryFilter, type LibraryRow } from '../monsters/bestiaryFilter'
import { MonsterStatBlock } from '../monsters/MonsterStatBlock'
import { formatMonsterType } from '../monsters/monsterFormat'
import { findLegendaryGroup, loadMonsterData, type Monster, type MonsterData } from '../monsters/monsterData'
import { MonsterLibraryStore, useMonsterLibrary, type MonsterLibraryEntry } from '../monsters/monsterLibrary'

const SOURCE_LABELS: Record<string, string> = {
	XMM: 'Monster Manual (2024)',
	XDMG: "Dungeon Master's Guide (2024)",
	EFA: 'Eberron: Forge of the Artificer',
	SCC: 'Strixhaven: A Curriculum of Chaos',
	RHW: 'Ravenloft: The Horror Within',
}

export type LoadState<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string }

export function useLoaded<T>(load: () => Promise<T>): LoadState<T> {
	const [state, setState] = useState<LoadState<T>>({ status: 'loading' })
	useEffect(() => {
		let cancelled = false
		load()
			.then((data) => {
				if (!cancelled) setState({ status: 'ready', data })
			})
			.catch((error: unknown) => {
				if (!cancelled) setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
			})
		return () => {
			cancelled = true
		}
	}, [load])
	return state
}

const monsterKey = (monster: Monster): string => `${monster.name}|${monster.source}`

function crValue(value: string): number | null {
	return value === '' ? null : Number(value)
}

export function monsterCountText(count: number): string {
	return count === 1 ? '1 monster' : `${count} monsters`
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** D446: the card subtitle names the base monster, and its CR only when scaled. */
export function libraryOrigin(entry: MonsterLibraryEntry, monster: Monster): string {
	return monster.scaledFrom === undefined ? entry.base.name : `${entry.base.name}, scaled to CR ${entry.cr}`
}

/** Names of saved encounters with a group added from this library entry. */
function encountersUsing(id: string): string[] {
	try {
		return new EncounterStore()
			.list()
			.filter((encounter) => encounter.groups.some((group) => group.libraryId === id))
			.map((encounter) => encounter.name)
	} catch {
		return []
	}
}

type LibraryDialog = { kind: 'rename'; entry: MonsterLibraryEntry; name: string } | { kind: 'delete'; entry: MonsterLibraryEntry; usedIn: string[] }

export function Bestiary(): ReactNode {
	const state = useLoaded(loadMonsterData)
	const scaling = useLoaded(loadScalingTables)
	if (state.status === 'loading') return <p className="dm__status">Loading bestiary…</p>
	if (state.status === 'error') {
		return (
			<div className="dm__error" role="alert">
				<strong>The bestiary could not be loaded.</strong> {state.message}
			</div>
		)
	}
	return <BestiaryBrowser data={state.data} tables={scaling.status === 'ready' ? scaling.data : null} />
}

/** With `onPick` the list is a picker (D433): each row gets "+ Add" and no stat block opens. */
export function BestiaryBrowser({
	data,
	tables,
	onPick,
	onPickLibrary,
}: {
	data: MonsterData
	/** D446: library rows need the CR tables to show their scaled stat block. */
	tables: ScalingTables | null
	onPick?: (monster: Monster) => void
	onPickLibrary?: (entry: MonsterLibraryEntry) => void
}): ReactNode {
	const [filter, setFilter] = useState<BestiaryFilter>(EMPTY_FILTER)
	const [selectedKey, setSelectedKey] = useState<string | null>(null)
	const [dialog, setDialog] = useState<LibraryDialog | null>(null)
	const [libraryMessage, setLibraryMessage] = useState<{ text: string; error: boolean } | null>(null)
	const fileInputRef = useRef<HTMLInputElement>(null)
	const mobile = useMobileLayout()
	const library = useMonsterLibrary()

	const monsters = data.monsters
	const index = useMemo(() => monsterIndex(monsters), [monsters])
	const options = useMemo(() => filterOptions(monsters), [monsters])
	const visible = useMemo(() => (filter.mine ? [] : filterMonsters(monsters, filter)), [monsters, filter])
	const libraryRows = useMemo<LibraryRow<MonsterLibraryEntry>[]>(
		() => library.entries.map((entry) => ({ entry, monster: tables ? libraryMonster(entry, index, tables) : undefined })),
		[library.entries, index, tables],
	)
	const visibleLibrary = useMemo(() => (filter.mine ? filterLibrary(libraryRows, filter) : []), [libraryRows, filter])

	const selectedRow = onPick || selectedKey === null ? undefined : libraryRows.find((row) => `mine:${row.entry.id}` === selectedKey)
	const selected = onPick || selectedKey === null || selectedRow ? undefined : monsters.find((monster) => monsterKey(monster) === selectedKey)
	const update = (patch: Partial<BestiaryFilter>): void => setFilter((current) => ({ ...current, ...patch }))
	const card = selectedRow ? (
		selectedRow.monster ? (
			<MonsterStatBlock monster={selectedRow.monster} group={findLegendaryGroup(selectedRow.monster, data.legendaryGroups)} origin={libraryOrigin(selectedRow.entry, selectedRow.monster)} />
		) : (
			<p className="dm__status">“{selectedRow.entry.base.name}” is not in the bestiary.</p>
		)
	) : selected ? (
		<MonsterStatBlock monster={selected} group={findLegendaryGroup(selected, data.legendaryGroups)} />
	) : (
		<p className="dm__status">Select a monster to see its stat block.</p>
	)

	const runLibrary = (action: () => string | null): void => {
		try {
			const text = action()
			setLibraryMessage(text === null ? null : { text, error: false })
		} catch (error) {
			setLibraryMessage({ text: errorText(error), error: true })
		}
	}
	const importFile = (file: File): void => {
		file
			.text()
			.then((text) =>
				runLibrary(() => {
					const result = new MonsterLibraryStore().importJson(text)
					return `Imported ${result.added === 1 ? '1 monster' : `${result.added} monsters`}, skipped ${result.skipped}.`
				}),
			)
			.catch((error: unknown) => setLibraryMessage({ text: errorText(error), error: true }))
	}

	const dialogs = dialog && (
		<>
			{dialog.kind === 'rename' && (
				<ConfirmDialog
					title={`Rename ${dialog.entry.name}`}
					body="Encounters that already use it keep the name they were added with."
					safeLabel="Cancel"
					destructiveLabel="Rename"
					destructiveDisabled={!dialog.name.trim()}
					actionIsPrimary
					onSafe={() => setDialog(null)}
					onDestructive={() => {
						if (!dialog.name.trim()) return
						setDialog(null)
						runLibrary(() => {
							new MonsterLibraryStore().rename(dialog.entry.id, dialog.name)
							return null
						})
					}}
				>
					<label className="npcs__name">
						Name
						<input value={dialog.name} onChange={(event) => setDialog({ ...dialog, name: event.target.value })} />
					</label>
				</ConfirmDialog>
			)}
			{dialog.kind === 'delete' && (
				<ConfirmDialog
					title={`Delete ${dialog.entry.name}?`}
					body={dialog.usedIn.length > 0 ? `Used in: ${dialog.usedIn.join(', ')}. The encounters keep their copy.` : 'It is removed from your monsters.'}
					safeLabel="Cancel"
					destructiveLabel="Delete"
					onSafe={() => setDialog(null)}
					onDestructive={() => {
						setDialog(null)
						if (selectedKey === `mine:${dialog.entry.id}`) setSelectedKey(null)
						runLibrary(() => {
							new MonsterLibraryStore().delete(dialog.entry.id)
							return null
						})
					}}
				/>
			)}
		</>
	)

	if (mobile && (selected || selectedRow)) {
		return (
			<div className="bestiary bestiary--card-only">
				<button type="button" className="bestiary__back" onClick={() => setSelectedKey(null)}>
					← Back to list
				</button>
				{card}
			</div>
		)
	}

	const typeText = (monster: Monster) => formatMonsterType(typeof monster.type === 'string' ? monster.type : { type: monster.type.type })
	const rowCells = (monster: Monster) => (
		<>
			<span className="bestiary__name">{monster.name}</span>
			<span>{monster.cr}</span>
			<span className="bestiary__type">{typeText(monster)}</span>
		</>
	)
	const mineName = (entry: MonsterLibraryEntry) => (
		<span className="bestiary__name">
			{entry.name} <span className="bestiary__badge">Mine</span>
		</span>
	)
	const mineCells = ({ entry, monster }: LibraryRow<MonsterLibraryEntry>) => (
		<>
			<span>{entry.cr}</span>
			<span className="bestiary__type">{monster ? typeText(monster) : '—'}</span>
		</>
	)
	const libraryItems = visibleLibrary.map((row) => {
		const { entry } = row
		const key = `mine:${entry.id}`
		return (
			<li key={key}>
				{onPick ? (
					<div className="bestiary__row bestiary__row--pick">
						{mineName(entry)}
						{mineCells(row)}
						<button type="button" className="bestiary__add" aria-label={`Add ${entry.name}`} disabled={!row.monster} onClick={() => onPickLibrary?.(entry)}>
							+ Add
						</button>
					</div>
				) : (
					<div className={key === selectedKey ? 'bestiary__row bestiary__row--mine bestiary__row--selected' : 'bestiary__row bestiary__row--mine'}>
						<button type="button" className="bestiary__select" aria-current={key === selectedKey ? 'true' : undefined} onClick={() => setSelectedKey(key)}>
							{mineName(entry)}
						</button>
						{mineCells(row)}
						<span className="bestiary__row-actions">
							<button type="button" aria-label={`Rename ${entry.name}`} onClick={() => setDialog({ kind: 'rename', entry, name: entry.name })}>
								Rename
							</button>
							<button type="button" aria-label={`Delete ${entry.name}`} onClick={() => setDialog({ kind: 'delete', entry, usedIn: encountersUsing(entry.id) })}>
								Delete
							</button>
						</span>
					</div>
				)}
			</li>
		)
	})

	const list = (
		<div className="bestiary__list-column">
			<div className="bestiary__filters">
				<input
					type="search"
					className="bestiary__search"
					aria-label="Search monsters"
					placeholder="Search by name"
					value={filter.query}
					onChange={(event) => update({ query: event.target.value })}
				/>
				<label>
					CR from{' '}
					<select value={filter.crMin ?? ''} onChange={(event) => update({ crMin: crValue(event.target.value) })}>
						<option value="">Any</option>
						{options.cr.map((cr) => (
							<option key={cr.value} value={cr.value}>
								{cr.label}
							</option>
						))}
					</select>
				</label>
				<label>
					to{' '}
					<select aria-label="CR to" value={filter.crMax ?? ''} onChange={(event) => update({ crMax: crValue(event.target.value) })}>
						<option value="">Any</option>
						{options.cr.map((cr) => (
							<option key={cr.value} value={cr.value}>
								{cr.label}
							</option>
						))}
					</select>
				</label>
				<label>
					Type{' '}
					<select value={filter.type} onChange={(event) => update({ type: event.target.value })}>
						<option value="">All</option>
						{options.types.map((type) => (
							<option key={type} value={type}>
								{titleCase(type)}
							</option>
						))}
					</select>
				</label>
				<label>
					Environment{' '}
					<select value={filter.environment} onChange={(event) => update({ environment: event.target.value })}>
						<option value="">All</option>
						{options.environments.map((environment) => (
							<option key={environment} value={environment}>
								{titleCase(environment)}
							</option>
						))}
					</select>
				</label>
				<label className="bestiary__filter--wide">
					Book{' '}
					<select value={filter.source} onChange={(event) => update({ source: event.target.value })}>
						<option value="">All</option>
						{options.sources.map((source) => (
							<option key={source} value={source}>
								{SOURCE_LABELS[source] ?? source}
							</option>
						))}
					</select>
				</label>
				<label>
					<input type="checkbox" checked={filter.mine} onChange={(event) => update({ mine: event.target.checked })} /> My monsters
				</label>
			</div>
			{filter.mine && !onPick && (
				<div className="bestiary__library-bar">
					<button type="button" disabled={library.entries.length === 0} 						onClick={() =>
							runLibrary(() => {
								download('my-monsters.json', new MonsterLibraryStore().exportJson())
								return null
							})
						}
					>
						Export
					</button>
					<button type="button" onClick={() => fileInputRef.current?.click()}>
						Import
					</button>
					<input
						ref={fileInputRef}
						type="file"
						accept=".json,application/json"
						aria-label="Import monsters file"
						hidden
						onChange={(event) => {
							const file = event.target.files?.[0]
							if (file) importFile(file)
							event.target.value = ''
						}}
					/>
				</div>
			)}
			{filter.mine && library.error && (
				<div className="dm__error" role="alert">
					{library.error}
				</div>
			)}
			{libraryMessage && (
				<p className={libraryMessage.error ? 'dm__error' : 'dm__status'} role={libraryMessage.error ? 'alert' : 'status'}>
					{libraryMessage.text}
				</p>
			)}
			<p className="bestiary__count" aria-live="polite">
				{monsterCountText(filter.mine ? visibleLibrary.length : visible.length)}
			</p>
			<div className={onPick || filter.mine ? 'bestiary__row bestiary__row--head bestiary__row--pick' : 'bestiary__row bestiary__row--head'} aria-hidden="true">
				<span>Name</span>
				<span>CR</span>
				<span>Type</span>
				{(onPick || filter.mine) && <span />}
			</div>
			{filter.mine
				? visibleLibrary.length === 0 && <p className="dm__status">{library.entries.length === 0 ? 'No monsters saved yet - save one from an encounter.' : 'No monsters match these filters.'}</p>
				: visible.length === 0 && <p className="dm__status">No monsters match these filters.</p>}
			<ul className="bestiary__table" aria-label="Monsters">
				{libraryItems}
				{visible.map((monster) => {
					const key = monsterKey(monster)
					return (
						<li key={key}>
							{onPick ? (
								<div className="bestiary__row bestiary__row--pick">
									{rowCells(monster)}
									<button type="button" className="bestiary__add" aria-label={`Add ${monster.name}`} onClick={() => onPick(monster)}>
										+ Add
									</button>
								</div>
							) : (
								<button
									type="button"
									className={key === selectedKey ? 'bestiary__row bestiary__row--selected' : 'bestiary__row'}
									aria-current={key === selectedKey ? 'true' : undefined}
									onClick={() => setSelectedKey(key)}
								>
									{rowCells(monster)}
								</button>
							)}
						</li>
					)
				})}
			</ul>
		</div>
	)

	if (onPick) return list

	return (
		<div className="bestiary">
			{list}
			{!mobile && <div className="bestiary__card-column">{card}</div>}
			{dialogs}
		</div>
	)
}
