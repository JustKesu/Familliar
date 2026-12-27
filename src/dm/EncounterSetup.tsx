import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_AI_MODEL, loadAiSettings } from '../ai/aiSettings'
import { ConfirmDialog } from '../app/ConfirmDialog'
import { useAiNotesJob, writeAiNotes } from '../encounters/aiNotes'
import { summonAction, withPossibleSummons } from '../encounters/aiSummon'
import { keepDamageTaken, monsterMaxHp, removeAbsent } from '../encounters/combat'
import { difficultyLabel, encounterXp, loadEncounterRules, monsterIndex, monsterRefKey, partyThresholds, uncountedNpcs, type CrXpRow, type Thresholds } from '../encounters/encounterDifficulty'
import { addLibraryMonster, addMonster, MAX_GROUP_COUNT, setGroupCount } from '../encounters/encounterEdit'
import { EncounterStore, groupName, withAiSummon, withAiTraits, type Encounter, type EncounterGroup, type EncounterInput, type EncounterNpc, type EncounterParty } from '../encounters/encounterStore'
import { estimateDetails, estimateLine, fightEstimate, sheetCombatant, type Combatant } from '../encounters/fightEstimate'
import { loadNpcCr, loadNpcTurns } from '../encounters/npcCr'
import { levelsForFight } from '../encounters/npcLevel'
import { classLine, loadNpcStats } from '../encounters/npcStats'
import { groupMonster, loadScalingTables, type ScalingTables } from '../encounters/scaleMonster'
import { findLegendaryGroup, loadMonsterData, type LegendaryGroup, type Monster } from '../monsters/monsterData'
import { crLabel } from '../monsters/monsterFormat'
import { MonsterLibraryStore, type MonsterLibraryInput } from '../monsters/monsterLibrary'
import { MonsterStatBlock } from '../monsters/MonsterStatBlock'
import type { Navigate } from '../navigation/useRoute'
import type { Character } from '../storage/character'
import { CharacterStore } from '../storage/characterStore'
import { BestiaryBrowser, useLoaded } from './Bestiary'

interface Draft {
	name: string
	size: string
	level: string
	players: string[]
	partySheets: string[]
	groups: EncounterGroup[]
	npcs: EncounterNpc[]
	notes: string
}

/** D441: non-NPC sheets feeding the fight estimate; shared by the setup and the generator (GEN-2). */
export function PartySheetsField({
	sheets,
	characters,
	onAdd,
	onRemove,
	allPickedText = 'Every character is in this encounter.',
}: {
	sheets: string[]
	characters: Character[]
	onAdd: (character: Character) => void
	onRemove: (sheetId: string) => void
	allPickedText?: string
}): ReactNode {
	const options = characters.filter((character) => !sheets.includes(character.id))
	return (
		<>
			<h3 className="encounter-setup__heading">Party sheets</h3>
			<ul className="encounter-setup__chips" aria-label="Party sheets">
				{sheets.map((sheetId) => {
					const name = characters.find((c) => c.id === sheetId)?.name ?? 'Deleted sheet'
					return (
						<li key={sheetId} className="encounter-setup__chip">
							{name}
							<button type="button" aria-label={`Remove party sheet ${name}`} onClick={() => onRemove(sheetId)}>
								×
							</button>
						</li>
					)
				})}
			</ul>
			{options.length > 0 ? (
				<label className="encounter-setup__add-npc">
					<select
						aria-label="Add party sheet"
						value=""
						onChange={(event) => {
							const character = options.find((c) => c.id === event.target.value)
							if (character) onAdd(character)
						}}
					>
						<option value="">Add party sheet…</option>
						{options.map((character) => (
							<option key={character.id} value={character.id}>
								{character.name} · {classLine(character)}
							</option>
						))}
					</select>
				</label>
			) : (
				<p className="dm__status">{characters.length === 0 ? 'No characters yet.' : allPickedText}</p>
			)}
		</>
	)
}

export function storedCharacters(): Character[] {
	try {
		return new CharacterStore().list()
	} catch {
		return []
	}
}

/** D438: NPCs are characters with `npc: true`; an unreadable store just offers none. */
export function storedNpcs(): Character[] {
	return storedCharacters().filter((character) => character.npc)
}

/** D441: a sheet's numbers for the fight estimate; null = it cannot give them or a data file failed. */
export async function loadSheetCombatant(character: Character): Promise<Combatant | null> {
	try {
		const [stats, turns] = await Promise.all([loadNpcStats(character), loadNpcTurns(character)])
		// D476: a player saves slots for later fights, an NPC does not.
		return sheetCombatant(stats, turns.atWill, character.npc ? turns.spells : [])
	} catch {
		return null
	}
}

export function FightEstimateLine({ result }: { result: ReturnType<typeof fightEstimate> }): ReactNode {
	return (
		<section className="encounter-estimate" aria-label="Fight estimate">
			{result.estimate && (
				<>
					<p className="encounter-estimate__line">{estimateLine(result.estimate)}</p>
					<p className="encounter-estimate__details">{estimateDetails(result.estimate)}</p>
				</>
			)}
			{result.notes.map((note) => (
				<p key={note} className="encounter-difficulty__note">
					{note}
				</p>
			))}
		</section>
	)
}

/** A deleted NPC is named as such: the CR it was saved with is still there (D438). */
export function uncountedNote(npcs: EncounterNpc[], crs: CrXpRow[], exists: (characterId: string) => boolean): string | null {
	const deleted = npcs.filter((npc) => !exists(npc.characterId)).length
	const withoutCr = uncountedNpcs(npcs, crs, exists) - deleted
	const line = (count: number, before: string, after: string) => (count === 0 ? [] : [`${count} ${before}NPC${count === 1 ? '' : 's'}${after} not counted`])
	return [...line(withoutCr, '', ' without CR'), ...line(deleted, 'deleted ', '')].join(' · ') || null
}

const NO_CRS: CrXpRow[] = []

function NpcCard({ npc, character, crs, levels, onChange, onRemove }: { npc: EncounterNpc; character: Character | undefined; crs: CrXpRow[]; levels: string | null; onChange: (npc: EncounterNpc) => void; onRemove: () => void }): ReactNode {
	const label = character ? character.name : `${npc.name} (NPC deleted)`
	return (
		<section className="encounter-group encounter-npc" aria-label={`${label} NPC`}>
			<div className="encounter-group__head">
				<div className="encounter-group__title">
					<strong>{label}</strong>
					<span className="encounter-group__meta">{character ? `NPC · ${classLine(character)}` : 'This NPC no longer exists'}</span>
				</div>
				<button type="button" className="encounter-group__remove" aria-label={`Remove ${label}`} onClick={onRemove}>
					Remove
				</button>
			</div>
			{character && (
				<label className="encounter-npc__cr">
					CR
					<select aria-label={`${character.name} CR`} value={npc.cr ?? ''} onChange={(event) => onChange({ ...npc, cr: event.target.value === '' ? null : event.target.value })}>
						<option value="">No CR</option>
						{crs.map((row) => (
							<option key={row.cr} value={row.cr}>
								CR {row.cr} · {row.xp} XP
							</option>
						))}
					</select>
				</label>
			)}
			{character && levels && <p className="encounter-difficulty__note">Level that makes this fight: {levels}</p>}
		</section>
	)
}

export function partyFrom(draft: Pick<Draft, 'size' | 'level'>): EncounterParty | null {
	const size = Number(draft.size)
	const level = Number(draft.level)
	const valid = (value: number, text: string) => text.trim() !== '' && Number.isInteger(value) && value >= 1 && value <= 20
	return valid(size, draft.size) && valid(level, draft.level) ? { size, level } : null
}

function toInput(draft: Draft): EncounterInput {
	return { name: draft.name.trim() || 'Untitled encounter', party: partyFrom(draft), players: draft.players, partySheets: draft.partySheets, groups: draft.groups, npcs: draft.npcs, notes: draft.notes }
}

const EMPTY_DRAFT: Draft = { name: '', size: '', level: '', players: [], partySheets: [], groups: [], npcs: [], notes: '' }

function draftFrom(stored: Encounter): Draft {
	return {
		name: stored.name,
		size: stored.party ? String(stored.party.size) : '',
		level: stored.party ? String(stored.party.level) : '',
		players: stored.players,
		partySheets: stored.partySheets ?? [],
		groups: stored.groups,
		npcs: stored.npcs,
		notes: stored.notes,
	}
}

const setupText = (draft: Draft): string => JSON.stringify(toInput(draft))

function DifficultyBar({ total, thresholds, note }: { total: number; thresholds: Thresholds | null; note: string | null }): ReactNode {
	if (!thresholds) return note && <p className="encounter-difficulty__note">{note}</p>
	const label = difficultyLabel(total, thresholds)
	const scale = thresholds.high * 1.25
	const percent = (value: number) => `${Math.min(100, (value / scale) * 100)}%`
	return (
		<section className="encounter-difficulty" aria-label="Difficulty">
			<p className="encounter-difficulty__head">
				<span className="encounter-difficulty__total">{total} XP</span>
				<strong className="encounter-difficulty__label">{label}</strong>
			</p>
			<div className="encounter-difficulty__track" aria-hidden="true">
				<div className="encounter-difficulty__fill" style={{ width: percent(total) }} />
				{(['low', 'moderate', 'high'] as const).map((key) => (
					<span key={key} className="encounter-difficulty__tick" style={{ left: percent(thresholds[key]) }} />
				))}
			</div>
			<p className="encounter-difficulty__thresholds">
				<span>Low {thresholds.low}</span>
				<span>Moderate {thresholds.moderate}</span>
				<span>High {thresholds.high}</span>
			</p>
			{note && <p className="encounter-difficulty__note">{note}</p>}
		</section>
	)
}

function GroupCr({ group, ownCr, tables, onChange }: { group: EncounterGroup; ownCr: string; tables: ScalingTables; onChange: (group: EncounterGroup) => void }): ReactNode {
	const pick = (cr: string) => {
		const next = { ...group }
		if (cr === ownCr) delete next.cr
		else next.cr = cr
		onChange(next)
	}
	return (
		<label className="encounter-group__cr">
			CR
			<select aria-label={`${groupName(group)} CR`} value={group.cr ?? ownCr} onChange={(event) => pick(event.target.value)}>
				{tables.crStats.map((row) => {
					const xp = tables.xpByCr.find((entry) => entry.cr === row.cr)?.xp
					return (
						<option key={row.cr} value={row.cr}>
							CR {row.cr}
							{xp === undefined ? '' : ` · ${xp} XP`}
							{row.cr === ownCr ? ' (own)' : ''}
						</option>
					)
				})}
			</select>
		</label>
	)
}

function GroupCard({
	group,
	monster,
	ownCr,
	tables,
	legendaryGroups,
	unknown,
	summonCr,
	onChange,
	onRemove,
	onSaveToLibrary,
}: {
	group: EncounterGroup
	monster: Monster | undefined
	ownCr: string | undefined
	tables: ScalingTables | null
	legendaryGroups: LegendaryGroup[]
	unknown: boolean
	/** CR of the creature the group can summon; undefined = none, or not in the bestiary. */
	summonCr: string | undefined
	onChange: (group: EncounterGroup) => void
	onRemove: () => void
	/** Absent while the group's own CR is not known. */
	onSaveToLibrary?: () => void
}): ReactNode {
	const name = groupName(group)
	const count = group.members.length
	const summon = group.aiSummon && summonAction(group.aiSummon, summonCr)
	return (
		<section className="encounter-group" aria-label={`${name} group`}>
			<div className="encounter-group__head">
				<div className="encounter-group__title">
					<strong>{unknown ? 'Unknown monster' : name}</strong>
					<span className="encounter-group__meta">
						{unknown ? `“${group.monster.name}” is not in the bestiary` : monster ? `CR ${crLabel(monster)} · ${monster.xp ?? 0} XP each` : ''}
					</span>
				</div>
				<button type="button" className="encounter-group__remove" aria-label={`Remove ${name}`} onClick={onRemove}>
					Remove
				</button>
			</div>
			<div className="encounter-group__controls">
				<div className="encounter-group__count">
					<button type="button" className="encounter-group__step" aria-label={`Fewer ${name}`} disabled={count <= 1} onClick={() => onChange(setGroupCount(group, count - 1))}>
						−
					</button>
					<output className="encounter-group__count-value" aria-label={`${name} count`}>
						{count}
					</output>
					<button type="button" className="encounter-group__step" aria-label={`More ${name}`} disabled={count >= MAX_GROUP_COUNT} onClick={() => onChange(setGroupCount(group, count + 1))}>
						+
					</button>
				</div>
				{count > 1 && (
					<label className="encounter-group__initiative">
						<input type="checkbox" checked={group.oneInitiative} onChange={(event) => onChange({ ...group, oneInitiative: event.target.checked })} /> One initiative roll
					</label>
				)}
				{tables && ownCr !== undefined && tables.crStats.some((row) => row.cr === ownCr) && <GroupCr group={group} ownCr={ownCr} tables={tables} onChange={onChange} />}
				{onSaveToLibrary && (
					<button type="button" className="encounter-group__save-mine" onClick={onSaveToLibrary}>
						Save to my monsters
					</button>
				)}
			</div>
			<ul className="encounter-group__members">
				{group.members.map((member, index) => (
					<li key={member.id}>
						<input
							type="text"
							aria-label={`${name} name ${index + 1}`}
							value={member.name}
							onChange={(event) => onChange({ ...group, members: group.members.map((m) => (m.id === member.id ? { ...m, name: event.target.value } : m)) })}
						/>
					</li>
				))}
			</ul>
			{group.aiTraits && (
				<ul className="encounter-group__traits" aria-label={`${name} AI traits`}>
					{group.aiTraits.map((trait, index) => (
						<li key={index}>
							<span>
								<strong>{trait.name}.</strong> {trait.text}
							</span>
							<span className="bestiary__badge">AI</span>
							<button
								type="button"
								className="encounter-generator__remove"
								aria-label={`Remove AI trait ${trait.name}`}
								onClick={() => onChange(withAiTraits(group, group.aiTraits!.filter((_, i) => i !== index)))}
							>
								×
							</button>
						</li>
					))}
				</ul>
			)}
			{summon && (
				<ul className="encounter-group__traits" aria-label={`${name} AI actions`}>
					<li>
						<span>
							<strong>{summon.name}.</strong> {summon.text}
						</span>
						<span className="bestiary__badge">AI</span>
						<button type="button" className="encounter-generator__remove" aria-label={`Remove AI action ${group.aiSummon!.name}`} onClick={() => onChange(withAiSummon(group, undefined))}>
							×
						</button>
					</li>
				</ul>
			)}
			{monster && (
				<details className="encounter-group__stats">
					<summary>Stat block</summary>
					<MonsterStatBlock monster={monster} group={findLegendaryGroup(monster, legendaryGroups)} aiTraits={group.aiTraits} aiActions={summon ? [summon] : undefined} />
				</details>
			)}
		</section>
	)
}

export function EncounterSetup({ id, navigate }: { id: string | null; navigate: Navigate }): ReactNode {
	const store = useMemo(() => new EncounterStore(), [])
	const stored = useMemo(() => (id === null ? undefined : store.get(id)), [store, id])
	const initial = useMemo<Draft>(() => (stored ? draftFrom(stored) : EMPTY_DRAFT), [stored])
	const [draft, setDraft] = useState<Draft>(initial)
	const [savedDraft, setSavedDraft] = useState<Draft>(initial)
	const [playerInput, setPlayerInput] = useState('')
	/** Where Discard leads. */
	const [confirmBack, setConfirmBack] = useState<'list' | 'generator' | null>(null)
	const [saveError, setSaveError] = useState<string | null>(null)
	/** D493: the setup another tab saved meanwhile, once the DM was told about it. */
	const [replacedSetup, setReplacedSetup] = useState<string | null>(null)
	const [saving, setSaving] = useState<MonsterLibraryInput | null>(null)
	const [libraryNote, setLibraryNote] = useState<{ text: string; error: boolean } | null>(null)
	const monsters = useLoaded(loadMonsterData)
	const rules = useLoaded(loadEncounterRules)
	const index = useMemo(() => (monsters.status === 'ready' ? monsterIndex(monsters.data.monsters) : null), [monsters])
	const crs = rules.status === 'ready' ? rules.data.xpByCr : NO_CRS
	const allCharacters = useMemo(storedCharacters, [])
	const npcCharacters = useMemo(() => allCharacters.filter((character) => character.npc), [allCharacters])
	const homeCharacters = useMemo(() => allCharacters.filter((character) => !character.npc), [allCharacters])
	const exists = (characterId: string) => npcCharacters.some((character) => character.id === characterId)
	const [npcPick, setNpcPick] = useState('')
	const scaling = useLoaded(loadScalingTables)
	const tables = scaling.status === 'ready' ? scaling.data : null
	// D445: groups resolve only once the bestiary and the CR tables are both in, so a scaled group never shows unscaled.
	const monsterOf = index && tables ? (group: EncounterGroup) => groupMonster(group, index, tables) : null
	const [combatants, setCombatants] = useState<Record<string, Combatant | null>>({})
	const sheetIds = [...draft.partySheets, ...draft.npcs.map((npc) => npc.characterId)].join('\n')
	useEffect(() => {
		for (const characterId of sheetIds.split('\n')) {
			const character = allCharacters.find((c) => c.id === characterId)
			if (!character) continue
			void loadSheetCombatant(character).then((combatant) => setCombatants((current) => (characterId in current ? current : { ...current, [characterId]: combatant })))
		}
	}, [sheetIds, allCharacters])

	const [hasAiKey] = useState(() => loadAiSettings().apiKey !== '')
	const [confirmRewrite, setConfirmRewrite] = useState(false)
	const job = useAiNotesJob(id)
	const writing = job?.status === 'writing'
	// D451: only a job that finishes while this screen is open is merged; an older one is already in the stored encounter.
	const seenJob = useRef(job)
	useEffect(() => {
		if (job === seenJob.current) return
		seenJob.current = job
		if (job?.status !== 'done') return
		const merge = (current: Draft): Draft => ({ ...current, notes: job.notes, groups: current.groups.map((group) => withAiSummon(withAiTraits(group, job.traits[group.id]), job.summons[group.id])) })
		setDraft(merge)
		setSavedDraft(merge)
	}, [job])

	const toList = () => navigate({ view: 'dm', tab: 'encounters' })
	const toGenerator = () => {
		if (id !== null) navigate({ view: 'dm', tab: 'encounters', generate: { id } })
	}
	// D452: replacing the monsters mid-fight would orphan the fight's entries.
	const fighting = stored?.combat != null

	if (id !== null && !stored) {
		return (
			<div className="encounter-setup__missing">
				<p className="dm__error" role="alert">
					This encounter was not found.
				</p>
				<button type="button" onClick={toList}>
					Back
				</button>
			</div>
		)
	}

	const dirty = setupText(draft) !== setupText(savedDraft)
	const update = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }))
	const setGroups = (change: (groups: EncounterGroup[]) => EncounterGroup[]) => setDraft((current) => ({ ...current, groups: change(current.groups) }))
	// D468: creatures a group can summon count from the start, so the fight does not turn harder than shown here.
	const allGroups = withPossibleSummons(draft.groups)
	const total = monsterOf ? encounterXp(allGroups, monsterOf, draft.npcs, crs, exists) : 0
	const thresholds = rules.status === 'ready' ? partyThresholds(rules.data, partyFrom(draft)) : null
	const note = rules.status === 'ready' ? uncountedNote(draft.npcs, crs, exists) : null
	const addable = npcCharacters.filter((character) => !draft.npcs.some((npc) => npc.characterId === character.id))
	const addNpc = (characterId: string) => {
		setNpcPick('')
		const character = addable.find((c) => c.id === characterId)
		if (!character) return
		const id = crypto.randomUUID()
		update({ npcs: [...draft.npcs, { id, characterId, name: character.name, cr: null }] })
		// D439: prefilled once the estimate arrives, unless the DM already picked a CR; a CR the select does not offer is left empty.
		// H: the rules are read here, not from this render, which may predate their loading.
		void Promise.all([loadNpcCr(character), loadEncounterRules()]).then(([estimate, loaded]) => {
			const cr = estimate && loaded.xpByCr.some((row) => row.cr === estimate.cr) ? estimate.cr : null
			if (cr) setDraft((current) => ({ ...current, npcs: current.npcs.map((n) => (n.id === id && n.cr === null ? { ...n, cr } : n)) }))
		})
	}

	const existingSheets = draft.partySheets.filter((sheetId) => homeCharacters.some((c) => c.id === sheetId))
	const estimate =
		tables && monsterOf
			? fightEstimate({
					rows: tables.crStats,
					party: partyFrom(draft),
					// A sheet still loading is left out until its numbers arrive.
					sheets: existingSheets.filter((sheetId) => sheetId in combatants).map((sheetId) => combatants[sheetId]!),
					deletedSheets: draft.partySheets.length - existingSheets.length,
					monsters: allGroups.flatMap((group) => group.members.map(() => monsterOf(group))),
					npcs: draft.npcs.filter((npc) => exists(npc.characterId) && npc.characterId in combatants).map((npc) => combatants[npc.characterId]!),
				})
			: null
	const addSheet = (character: Character) => {
		update({ partySheets: [...draft.partySheets, character.id], players: draft.players.includes(character.name) ? draft.players : [...draft.players, character.name] })
	}

	const addPlayer = () => {
		const name = playerInput.trim()
		if (name === '') return
		if (!draft.players.includes(name)) update({ players: [...draft.players, name] })
		setPlayerInput('')
	}

	/** null = the write was refused; the error shows on the screen. */
	const persist = (): string | null => {
		try {
			// Read again: the fight may have moved on in another tab.
			const current = id === null ? undefined : store.get(id)
			const currentText = current && setupText(draftFrom(current))
			if (currentText !== undefined && currentText !== setupText(savedDraft) && currentText !== replacedSetup) {
				setReplacedSetup(currentText)
				setSaveError('This encounter was changed in another tab while you were here. Save again to replace that change with yours, or go back to keep it.')
				return null
			}
			const rescaled = current?.combat && monsterOf ? keepDamageTaken(current.combat, current.groups, draft.groups, (group) => monsterMaxHp(monsterOf(group))) : current?.combat
			const npcDown = (npcId: string) => {
				const characterId = draft.npcs.find((npc) => npc.id === npcId)?.characterId
				return (npcCharacters.find((character) => character.id === characterId)?.currentHp ?? (exists(characterId ?? '') ? 1 : 0)) === 0
			}
			const combat = rescaled ? removeAbsent(rescaled, draft.groups, draft.npcs.map((npc) => npc.id), draft.players, npcDown) : undefined
			const saved = store.save(id, { ...toInput(draft), ...(combat ? { combat } : {}) })
			setSavedDraft(draft)
			setSaveError(null)
			return saved.id
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : String(error))
			return null
		}
	}

	/** Start saves first, so the fight runs on what is on screen. */
	const save = (run: boolean) => {
		const savedId = persist()
		if (savedId === null) return
		if (run) navigate({ view: 'dm', tab: 'encounters', encounter: { id: savedId, run: true } })
		else toList()
	}

	/** D451: saves first, so the AI reads what is on screen. */
	const writeWithAi = () => {
		setConfirmRewrite(false)
		const savedId = persist()
		if (savedId === null) return
		void writeAiNotes(savedId, { description: stored?.generator?.description ?? '', environment: stored?.generator?.environment ?? '' })
		if (id === null) navigate({ view: 'dm', tab: 'encounters', encounter: { id: savedId } })
	}

	return (
		<div className="encounter-setup">
			<div className="encounter-setup__main">
				<div className="encounter-setup__bar">
					<button type="button" onClick={() => (dirty ? setConfirmBack('list') : toList())}>
						Back
					</button>
					<h2 className="encounter-setup__title">{id === null ? 'New encounter' : 'Edit encounter'}</h2>
					<button type="button" className="btn--accent-outline" onClick={() => save(true)}>
						Start
					</button>
					<button type="button" className="btn--accent" onClick={() => save(false)}>
						Save
					</button>
				</div>
				{saveError && (
					<div className="dm__error" role="alert">
						{saveError}
					</div>
				)}
				<div className="encounter-setup__fields">
					<label className="encounter-setup__name">
						Name
						<input type="text" value={draft.name} placeholder="Untitled encounter" onChange={(event) => update({ name: event.target.value })} />
					</label>
					<label>
						Players
						<input type="number" inputMode="numeric" min={1} max={20} value={draft.size} onChange={(event) => update({ size: event.target.value })} />
					</label>
					<label>
						Level
						<input type="number" inputMode="numeric" min={1} max={20} value={draft.level} onChange={(event) => update({ level: event.target.value })} />
					</label>
				</div>

				<DifficultyBar total={total} thresholds={thresholds} note={note} />
				{!thresholds && (draft.groups.length > 0 || draft.npcs.length > 0) && <p className="encounter-setup__total">{total} XP</p>}
				{estimate && (draft.groups.length > 0 || draft.npcs.length > 0) && <FightEstimateLine result={estimate} />}

				<h3 className="encounter-setup__heading">DM notes</h3>
				<textarea className="encounter-setup__notes" aria-label="DM notes" rows={6} value={draft.notes} readOnly={writing} onChange={(event) => update({ notes: event.target.value })} />
				{writing && (
					<p className="encounter-difficulty__note" role="status">
						AI is writing notes...
					</p>
				)}
				{job?.status === 'failed' && (
					<div className="dm__error" role="alert">
						{job.message}
						{job.detail && <p className="encounter-generator__ai-detail">{job.detail}</p>}
					</div>
				)}
				{job?.status === 'done' && job.fallbackModel && (
					<p className="encounter-difficulty__note" role="status">
						Used {job.fallbackModel} (limit of {DEFAULT_AI_MODEL} reached)
					</p>
				)}
				{job?.status === 'done' && job.dropped > 0 && (
					<p className="encounter-difficulty__note" role="status">
						{job.dropped} AI trait{job.dropped === 1 ? '' : 's'} dropped for breaking the trait rules.
					</p>
				)}
				{job?.status === 'done' && job.summonDropped && (
					<p className="encounter-difficulty__note" role="status">
						The AI summoning action was left out: its creature or wording broke the rules.
					</p>
				)}
				{(hasAiKey || stored?.generator) && (
					<div className="encounter-generator__actions">
						{hasAiKey && (
							<button type="button" disabled={writing} onClick={() => (draft.notes.trim() ? setConfirmRewrite(true) : writeWithAi())}>
								Write with AI
							</button>
						)}
						{stored?.generator && (
							<button type="button" disabled={fighting} aria-describedby={fighting ? 'setup-end-fight' : undefined} onClick={() => (dirty ? setConfirmBack('generator') : toGenerator())}>
								Back to generator
							</button>
						)}
					</div>
				)}
				{stored?.generator && fighting && (
					<p id="setup-end-fight" className="encounter-difficulty__note">
						End the fight first
					</p>
				)}

				<h3 className="encounter-setup__heading">Monsters</h3>
				{draft.groups.length === 0 && <p className="dm__status">Add monsters from the list.</p>}
				{libraryNote && (
					<p className={libraryNote.error ? 'dm__error' : 'dm__status'} role={libraryNote.error ? 'alert' : 'status'}>
						{libraryNote.text}
					</p>
				)}
				{draft.groups.map((group) => {
					const monster = monsterOf?.(group)
					const ownCr = index?.get(monsterRefKey(group.monster))?.cr
					return (
						<GroupCard
							key={group.id}
							group={group}
							monster={monster}
							onSaveToLibrary={monster && ownCr !== undefined ? () => setSaving({ base: group.monster, cr: group.cr ?? ownCr, name: groupName(group) }) : undefined}
							ownCr={ownCr}
							tables={tables}
							legendaryGroups={monsters.status === 'ready' ? monsters.data.legendaryGroups : []}
							unknown={monsterOf !== null && !monster}
							summonCr={group.aiSummon && index?.get(monsterRefKey(group.aiSummon.monster))?.cr}
							onChange={(next) => setGroups((groups) => groups.map((g) => (g.id === group.id ? next : g)))}
							onRemove={() => setGroups((groups) => groups.filter((g) => g.id !== group.id))}
						/>
					)
				})}

				<h3 className="encounter-setup__heading">NPCs</h3>
				{draft.npcs.map((npc) => (
					<NpcCard
						key={npc.id}
						npc={npc}
						character={npcCharacters.find((character) => character.id === npc.characterId)}
						crs={crs}
						levels={thresholds && monsterOf ? levelsForFight(thresholds, total - encounterXp([], monsterOf, [npc], crs, exists), crs) : null}
						onChange={(next) => update({ npcs: draft.npcs.map((n) => (n.id === npc.id ? next : n)) })}
						onRemove={() => update({ npcs: draft.npcs.filter((n) => n.id !== npc.id) })}
					/>
				))}
				{addable.length > 0 ? (
					<label className="encounter-setup__add-npc">
						<select aria-label="Add NPC" value={npcPick} onChange={(event) => addNpc(event.target.value)}>
							<option value="">Add NPC…</option>
							{addable.map((character) => (
								<option key={character.id} value={character.id}>
									{character.name} · {classLine(character)}
								</option>
							))}
						</select>
					</label>
				) : (
					<p className="dm__status">{npcCharacters.length === 0 ? 'No NPCs yet - create them in the NPCs tab.' : 'Every NPC is in this encounter.'}</p>
				)}

				<h3 className="encounter-setup__heading">Players</h3>
				<ul className="encounter-setup__chips" aria-label="Players">
					{draft.players.map((player) => (
						<li key={player} className="encounter-setup__chip">
							{player}
							<button type="button" aria-label={`Remove player ${player}`} onClick={() => update({ players: draft.players.filter((p) => p !== player) })}>
								×
							</button>
						</li>
					))}
				</ul>
				<div className="encounter-setup__add-player">
					<input
						type="text"
						aria-label="Player name"
						placeholder="Player name"
						value={playerInput}
						onChange={(event) => setPlayerInput(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter') addPlayer()
						}}
					/>
					<button type="button" onClick={addPlayer}>
						Add player
					</button>
				</div>

				<PartySheetsField sheets={draft.partySheets} characters={homeCharacters} onAdd={addSheet} onRemove={(sheetId) => update({ partySheets: draft.partySheets.filter((s) => s !== sheetId) })} />
			</div>

			<div className="encounter-setup__picker">
				{monsters.status === 'loading' && <p className="dm__status">Loading bestiary…</p>}
				{monsters.status === 'error' && (
					<div className="dm__error" role="alert">
						<strong>The bestiary could not be loaded.</strong> {monsters.message}
					</div>
				)}
				{monsters.status === 'ready' && (
					<BestiaryBrowser
						data={monsters.data}
						tables={tables}
						onPick={(monster) => setGroups((groups) => addMonster(groups, monster))}
						onPickLibrary={(entry) => setGroups((groups) => addLibraryMonster(groups, entry))}
					/>
				)}
			</div>

			{saving && (
				<ConfirmDialog
					title="Save to my monsters"
					body={`${saving.base.name} at CR ${saving.cr}. The library keeps the recipe, not a copy.`}
					safeLabel="Cancel"
					destructiveLabel="Save"
					destructiveDisabled={!saving.name.trim()}
					actionIsPrimary
					onSafe={() => setSaving(null)}
					onDestructive={() => {
						if (!saving.name.trim()) return
						setSaving(null)
						try {
							const entry = new MonsterLibraryStore().add(saving)
							setLibraryNote({ text: `Saved ${entry.name} to my monsters.`, error: false })
						} catch (error) {
							setLibraryNote({ text: error instanceof Error ? error.message : String(error), error: true })
						}
					}}
				>
					<label className="npcs__name">
						Name
						<input value={saving.name} onChange={(event) => setSaving({ ...saving, name: event.target.value })} />
					</label>
				</ConfirmDialog>
			)}
			{confirmRewrite && (
				<ConfirmDialog
					title="Replace DM notes?"
					body="The AI writes new notes and AI traits over the current ones."
					safeLabel="Keep notes"
					destructiveLabel="Replace"
					onSafe={() => setConfirmRewrite(false)}
					onDestructive={writeWithAi}
				/>
			)}
			{confirmBack && (
				<ConfirmDialog
					title="Discard changes?"
					body="This encounter has unsaved changes."
					safeLabel="Keep editing"
					destructiveLabel="Discard"
					onSafe={() => setConfirmBack(null)}
					onDestructive={() => {
						setConfirmBack(null)
						if (confirmBack === 'generator') toGenerator()
						else toList()
					}}
				/>
			)}
		</div>
	)
}
