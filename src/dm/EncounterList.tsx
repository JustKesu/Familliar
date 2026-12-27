import { useMemo, useState, type ReactNode } from 'react'
import { useStoredElsewhere } from '../storage/useStoredElsewhere'
import { ConfirmDialog } from '../app/ConfirmDialog'
import { withPossibleSummons } from '../encounters/aiSummon'
import { difficultyLabel, encounterXp, loadEncounterRules, monsterIndex, partyThresholds, uncountedNpcs } from '../encounters/encounterDifficulty'
import { ENCOUNTER_STORAGE_KEY, EncounterStore, groupName, type Encounter } from '../encounters/encounterStore'
import { groupMonster, loadScaledMonsterData } from '../encounters/scaleMonster'
import type { Navigate } from '../navigation/useRoute'
import { useLoaded } from './Bestiary'
import { storedCharacters, uncountedNote } from './EncounterSetup'

export function encounterSummary(encounter: Encounter, npcName: (characterId: string) => string | undefined): string {
	const monsters = encounter.groups.map((group) => (group.members.length > 1 ? `${groupName(group)} x${group.members.length}` : groupName(group)))
	return [...monsters, ...encounter.npcs.map((npc) => npcName(npc.characterId) ?? `${npc.name} (NPC deleted)`)].join(', ')
}

export function EncounterList({ navigate }: { navigate: Navigate }): ReactNode {
	const store = useMemo(() => new EncounterStore(), [])
	const [result, setResult] = useState(() => store.read())
	useStoredElsewhere(ENCOUNTER_STORAGE_KEY, () => setResult(store.read()))
	const [pendingDelete, setPendingDelete] = useState<Encounter | null>(null)
	const [confirmClear, setConfirmClear] = useState(false)
	const [writeError, setWriteError] = useState<string | null>(null)
	const monsters = useLoaded(loadScaledMonsterData)
	const rules = useLoaded(loadEncounterRules)
	const index = useMemo(() => (monsters.status === 'ready' ? monsterIndex(monsters.data.monsters) : null), [monsters])

	const run = (action: () => void): void => {
		try {
			action()
			setWriteError(null)
		} catch (error) {
			setWriteError(error instanceof Error ? error.message : String(error))
		}
		setResult(store.read())
	}

	// F: the same NPC arguments as the setup (D438), so the list and the setup show one number.
	const npcCharacters = useMemo(() => storedCharacters().filter((character) => character.npc), [])
	const exists = (characterId: string) => npcCharacters.some((character) => character.id === characterId)
	const crs = rules.status === 'ready' ? rules.data.xpByCr : []

	const xpText = (encounter: Encounter): string => {
		if (!index || monsters.status !== 'ready') return ''
		const scaling = monsters.data.scaling
		const total = encounterXp(withPossibleSummons(encounter.groups), (group) => groupMonster(group, index, scaling), encounter.npcs, crs, exists)
		const thresholds = rules.status === 'ready' ? partyThresholds(rules.data, encounter.party) : null
		const note = rules.status === 'ready' ? uncountedNote(uncountedNpcs(encounter.npcs, crs, exists)) : null
		return [thresholds ? `${total} XP · ${difficultyLabel(total, thresholds)}` : `${total} XP`, note].filter(Boolean).join(' · ')
	}

	return (
		<div className="encounters">
			<div className="encounters__toolbar">
				<button type="button" className="btn--accent" onClick={() => navigate({ view: 'dm', tab: 'encounters', encounter: 'new' })}>
					New encounter
				</button>
				<button type="button" onClick={() => navigate({ view: 'dm', tab: 'encounters', generate: true })}>
					Generate
				</button>
			</div>
			{result.error && (
				<div className="dm__error" role="alert">
					<strong>Saved encounters could not be read.</strong> {result.error}{' '}
					{result.newer ? (
						'Reload the page to open them.'
					) : (
						<button type="button" className="encounters__clear" onClick={() => setConfirmClear(true)}>
							Clear encounter data
						</button>
					)}
				</div>
			)}
			{result.skipped > 0 && (
				<div className="dm__error" role="alert">
					{result.skipped === 1 ? '1 saved encounter could not be read and is hidden.' : `${result.skipped} saved encounters could not be read and are hidden.`}
				</div>
			)}
			{writeError && (
				<div className="dm__error" role="alert">
					{writeError}
				</div>
			)}
			{result.encounters.length === 0 && !result.error && <p className="dm__status">No encounters yet.</p>}
			<ul className="encounters__list" aria-label="Encounters">
				{result.encounters.map((encounter) => (
					<li key={encounter.id} className="encounters__item">
						<div className="encounters__main">
							<strong className="encounters__name">{encounter.name}</strong>
							<span className="encounters__summary">{encounterSummary(encounter, (id) => npcCharacters.find((character) => character.id === id)?.name) || 'No monsters'}</span>
							<span className="encounters__xp">{xpText(encounter)}</span>
						</div>
						<div className="encounters__actions">
							<button type="button" className="btn--accent" aria-label={`Run ${encounter.name}`} onClick={() => navigate({ view: 'dm', tab: 'encounters', encounter: { id: encounter.id, run: true } })}>
								{encounter.combat ? `Resume · Round ${encounter.combat.round}` : 'Run'}
							</button>
							<button type="button" aria-label={`Edit ${encounter.name}`} onClick={() => navigate({ view: 'dm', tab: 'encounters', encounter: { id: encounter.id } })}>
								Edit
							</button>
							<button type="button" aria-label={`Delete ${encounter.name}`} onClick={() => setPendingDelete(encounter)}>
								Delete
							</button>
						</div>
					</li>
				))}
			</ul>
			{pendingDelete && (
				<ConfirmDialog
					title={`Delete ${pendingDelete.name}?`}
					body="The encounter is removed from this browser. This cannot be undone."
					safeLabel="Keep"
					destructiveLabel="Delete"
					onSafe={() => setPendingDelete(null)}
					onDestructive={() => {
						const id = pendingDelete.id
						setPendingDelete(null)
						run(() => store.delete(id))
					}}
				/>
			)}
			{confirmClear && (
				<ConfirmDialog
					title="Clear encounter data?"
					body="Everything stored under saved encounters is removed, including the part that could not be read. Characters are not affected."
					safeLabel="Keep"
					destructiveLabel="Clear"
					onSafe={() => setConfirmClear(false)}
					onDestructive={() => {
						setConfirmClear(false)
						run(() => store.clearAll())
					}}
				/>
			)}
		</div>
	)
}
