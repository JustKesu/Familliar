import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useStoredElsewhere } from '../storage/useStoredElsewhere'
import { ConfirmDialog } from '../app/ConfirmDialog'
import {
	addCondition,
	addToOrder,
	applyDamage,
	applyHeal,
	COMBAT_CONDITIONS,
	missingFromOrder,
	missingKey,
	monsterMaxHp,
	rollD20,
	saveWarning,
	type MissingEntry,
	currentHp,
	damageTaken,
	dismissSummoned,
	entryKey,
	fightGroups,
	removeEntry,
	entryMemberIds,
	flipSave,
	initiativeEntries,
	isDown,
	isInLair,
	nextTurn,
	removeCondition,
	setConditionRounds,
	dropStaleRounds,
	tickConditions,
	resistLegendary,
	mayRise,
	RISES_KEY,
	rollRecharge,
	rollSaves,
	rollSecondDie,
	SAVE_ABILITIES,
	setUsed,
	shownUsed,
	startCombat,
	summonIntoFight,
	toggleAdv,
	toggleLair,
	toggleUseBox,
	usedCount,
	type Combat,
	type InitiativeEntry,
	type OnSuccess,
	type SaveResult,
} from '../encounters/combat'
import { useAiNotesJob } from '../encounters/aiNotes'
import { AI_SUMMON_KEY, summonAction, summonedGroup, summonUse, withPossibleSummons } from '../encounters/aiSummon'
import { difficultyLabel, encounterXp, loadEncounterRules, monsterIndex, partyThresholds } from '../encounters/encounterDifficulty'
import { groupMonster, loadScaledMonsterData, type ScaledMonsterData } from '../encounters/scaleMonster'
import { ENCOUNTER_STORAGE_KEY, EncounterStore, groupName, type Encounter, type EncounterGroup, type EncounterMember, type EncounterNpc } from '../encounters/encounterStore'
import { isIncapacitated } from '../conditions/conditions'
import { addNpcCondition, concentrationSave, damageNpc, deathSaveLine, healNpc, npcConditions, npcCurrentHp, removeNpcCondition, type ConcentrationSave } from '../encounters/npcCharacter'
import { classLine, loadNpcStats, npcSaveMode, slotLine, type NpcSave, type NpcStats } from '../encounters/npcStats'
import { dropsToZero, regenerationDue, rollFortitude, type FortitudeSave, type Regeneration } from '../encounters/survival'
import type { Character } from '../storage/character'
import { CHARACTERS_KEY, CharacterStore } from '../storage/characterStore'
import { uncountedNote } from './EncounterSetup'
import { evasionTrait, hasLairUses, hasMagicResistance, legendaryResistance, trackedUses, type TrackedUse } from '../encounters/trackedUses'
import { monsterPicture } from '../monsters/monsterPicture'
import { MonsterStatBlock } from '../monsters/MonsterStatBlock'
import { findLegendaryGroup, hasInitiativeAdvantage, isImmuneToCondition, monsterInitiative, monsterSave, type AbilityKey, type Monster } from '../monsters/monsterData'
import { crLabel } from '../monsters/monsterFormat'
import type { Navigate } from '../navigation/useRoute'
import { formatModifier } from '../sheet/BeastStatBlock'
import { useMobileLayout } from '../sheet/useMobileLayout'
import { useLoaded } from './Bestiary'

const ABILITY_LABEL: Record<AbilityKey, string> = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' }
const SHORT_LABEL: Record<AbilityKey, string> = { str: 'S', dex: 'D', con: 'C', int: 'I', wis: 'W', cha: 'Ch' }

const parseInteger = (text: string): number | null => (/^\s*-?\d+\s*$/.test(text) ? Number(text) : null)
const parsePositive = (text: string): number | null => {
	const value = parseInteger(text)
	return value !== null && value > 0 ? value : null
}

interface MemberInfo {
	member: EncounterMember
	group: EncounterGroup
	monster: Monster | undefined
	max: number
}

/** D434: a monster missing from the bestiary gets +0 bonuses rather than blocking the fight. */
const saveBonus = (monster: Monster | undefined, ability: AbilityKey): number => (monster ? monsterSave(monster, ability).bonus : 0)

function groupLabel(group: EncounterGroup): string {
	return group.members.length > 1 ? `${groupName(group)} x${group.members.length}` : groupName(group)
}

/** D438: everything a row needs about one NPC; `character` undefined = deleted from the NPCs tab. */
interface NpcInfo {
	npc: EncounterNpc
	character: Character | undefined
	stats: NpcStats | undefined
	/** null = the sheet's max HP could not be worked out (D440). */
	max: number | null
	hp: number | null
	down: boolean
	conditions: string[]
	label: string
}

const deletedLabel = (npc: EncounterNpc): string => `${npc.name} (NPC deleted)`

function npcInfos(npcs: EncounterNpc[], characters: Character[], stats: Record<string, NpcStats>): Map<string, NpcInfo> {
	return new Map(
		npcs.map((npc) => {
			const character = characters.find((c) => c.id === npc.characterId)
			const own = character && stats[character.id]
			const max = own?.maxHp ?? null
			const hp = character ? npcCurrentHp(character, max) : 0
			// A deleted NPC counts as down, like a removed monster, so Next turn passes it.
			return [npc.id, { npc, character, stats: own, max, hp, down: !character || hp === 0, conditions: character ? npcConditions(character) : [], label: character?.name ?? deletedLabel(npc) }]
		}),
	)
}

function entryLabel(entry: InitiativeEntry, groups: EncounterGroup[], npcs: EncounterNpc[] = []): string {
	if (entry.kind === 'player') return entry.name
	if (entry.kind === 'npc') {
		const npc = npcs.find((n) => n.id === entry.npcId)
		return npc ? npc.name : 'Removed'
	}
	const group = groups.find((g) => g.id === entry.groupId)
	if (!group) return 'Removed'
	if (entry.kind === 'group') return groupLabel(group)
	return group.members.find((member) => member.id === entry.memberId)?.name ?? 'Removed'
}

function useCharacterStore(): CharacterStore | null {
	return useMemo(() => {
		try {
			return new CharacterStore()
		} catch {
			return null
		}
	}, [])
}

/** D438: the encounter's NPCs read fresh from the character store; `refresh` re-reads after a write here or on the sheet. */
function useNpcs(npcs: EncounterNpc[]) {
	const characterStore = useCharacterStore()
	const [tick, setTick] = useState(0)
	const characters = useMemo(() => {
		void tick
		try {
			return characterStore?.list() ?? []
		} catch {
			return []
		}
	}, [characterStore, tick])
	useStoredElsewhere(CHARACTERS_KEY, () => setTick((t) => t + 1))
	const [stats, setStats] = useState<Record<string, NpcStats>>({})
	const [failed, setFailed] = useState<Record<string, true>>({})
	const wanted = useMemo(() => characters.filter((c) => npcs.some((npc) => npc.characterId === c.id)), [characters, npcs])
	useEffect(() => {
		let cancelled = false
		for (const character of wanted) {
			loadNpcStats(character)
				.then((loaded) => {
					if (!cancelled) setStats((current) => ({ ...current, [character.id]: loaded }))
				})
				.catch(() => {
					if (!cancelled) setFailed((current) => ({ ...current, [character.id]: true }))
				})
		}
		return () => {
			cancelled = true
		}
	}, [wanted])
	const infos = useMemo(() => npcInfos(npcs, characters, stats), [npcs, characters, stats])
	const ready = wanted.every((c) => stats[c.id] !== undefined || failed[c.id])
	return { characterStore, infos, ready, refresh: () => setTick((t) => t + 1) }
}

export function EncounterRun({ id, navigate, renderSheet }: { id: string; navigate: Navigate; renderSheet?: (characterId: string) => ReactNode }): ReactNode {
	const store = useMemo(() => new EncounterStore(), [])
	const [encounter, setEncounter] = useState<Encounter | undefined>(() => store.get(id))
	useStoredElsewhere(ENCOUNTER_STORAGE_KEY, () => setEncounter(store.get(id)))
	const [writeError, setWriteError] = useState<string | null>(null)
	const [sheetFor, setSheetFor] = useState<string | null>(null)
	const monsters = useLoaded(loadScaledMonsterData)
	const npcs = useNpcs(encounter?.npcs ?? NO_NPCS)
	const toList = () => navigate({ view: 'dm', tab: 'encounters' })
	// D451: AI notes can arrive while the fight is open.
	const aiJob = useAiNotesJob(id)
	useEffect(() => {
		if (aiJob?.status === 'done') setEncounter(store.get(id))
	}, [aiJob, store, id])

	if (!encounter) {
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
	if (monsters.status === 'loading') return <p className="dm__status">Loading bestiary…</p>
	if (monsters.status === 'error') {
		return (
			<div className="dm__error" role="alert">
				<strong>The bestiary could not be loaded.</strong> {monsters.message}
			</div>
		)
	}

	/** false = the write was refused; the error shows on the screen. */
	const commit = (combat: Combat | null): boolean => {
		try {
			setEncounter(store.setCombat(encounter.id, combat))
			setWriteError(null)
			return true
		} catch (error) {
			setWriteError(error instanceof Error ? error.message : String(error))
			return false
		}
	}

	const error = writeError && (
		<div className="dm__error" role="alert">
			{writeError}
		</div>
	)

	/** Sheet writes go through the character store; a refused one shows like a refused encounter write. false = refused, so the caller leaves the fight as it was: a fight saved after it would hide the error. */
	const writeNpcs = (write: (characterStore: CharacterStore) => void): boolean => {
		let written = true
		try {
			if (!npcs.characterStore) throw new Error('Saved characters could not be read, so the NPC was not changed.')
			write(npcs.characterStore)
			setWriteError(null)
		} catch (failure) {
			setWriteError(failure instanceof Error ? failure.message : String(failure))
			written = false
		}
		npcs.refresh()
		return written
	}

	/** G: a deleted NPC leaves the setup and the turn order in one save. */
	const removeNpc = (npcId: string): Combat | null => {
		try {
			const { name, party, players, partySheets, groups } = encounter
			const combat = encounter.combat && removeEntry(encounter.combat, `n:${npcId}`, fightGroups(groups, encounter.combat), (id) => npcs.infos.get(id)?.down ?? true)
			setEncounter(store.save(encounter.id, { name, party, players, partySheets, groups, npcs: encounter.npcs.filter((npc) => npc.id !== npcId), combat }))
			setWriteError(null)
			return combat ?? null
		} catch (failure) {
			setWriteError(failure instanceof Error ? failure.message : String(failure))
			return null
		}
	}

	if (!npcs.ready) return <p className="dm__status">Loading NPCs…</p>

	const screen = encounter.combat ? (
		<CombatScreen
			encounter={encounter}
			combat={encounter.combat}
			data={monsters.data}
			npcs={npcs.infos}
			commit={commit}
			writeNpcs={writeNpcs}
			removeNpc={removeNpc}
			openSheet={renderSheet ? setSheetFor : undefined}
			error={error}
			onBack={toList}
			onEnded={toList}
		/>
	) : (
		<InitiativeStep key={encounter.updatedAt} encounter={encounter} data={monsters.data} npcs={npcs.infos} commit={commit} error={error} onBack={toList} />
	)
	if (sheetFor === null || !renderSheet) return screen
	// F: the fight stays mounted (selection, amount, open cards) while the sheet covers the screen.
	return (
		<>
			<div hidden>{screen}</div>
			<div className="npc-overlay" role="dialog" aria-label="NPC sheet">
				<button
					type="button"
					className="npc-overlay__back"
					onClick={() => {
						setSheetFor(null)
						npcs.refresh()
					}}
				>
					← Back to encounter
				</button>
				{renderSheet(sheetFor)}
			</div>
		</>
	)
}

const NO_NPCS: EncounterNpc[] = []

function useMonsterLookup(data: ScaledMonsterData, groups: EncounterGroup[]) {
	const index = useMemo(() => monsterIndex(data.monsters), [data])
	return useMemo(() => {
		const monsterOf = (group: EncounterGroup) => groupMonster(group, index, data.scaling)
		const members = new Map<string, MemberInfo>()
		for (const group of groups) {
			const monster = monsterOf(group)
			for (const member of group.members) members.set(member.id, { member, group, monster, max: monsterMaxHp(monster) })
		}
		return { monsterOf, members }
	}, [index, groups, data])
}

function InitiativeStep({
	encounter,
	data,
	npcs,
	commit,
	error,
	onBack,
}: {
	encounter: Encounter
	data: ScaledMonsterData
	npcs: Map<string, NpcInfo>
	commit: (combat: Combat) => void
	error: ReactNode
	onBack: () => void
}): ReactNode {
	const { monsterOf } = useMonsterLookup(data, encounter.groups)
	const [entries] = useState(() =>
		initiativeEntries(
			encounter.groups,
			encounter.players,
			(group) => {
				const monster = monsterOf(group)
				return monster ? monsterInitiative(monster) : 0
			},
			undefined,
			// A deleted NPC does not join the fight.
			[...npcs.values()].filter((info) => info.character).map((info) => ({ id: info.npc.id, bonus: info.stats?.initiative ?? 0, advantage: info.stats?.initiativeAdvantage })),
			(group) => hasInitiativeAdvantage(monsterOf(group)),
		),
	)
	// J: an NPC whose sheet cannot give initiative starts blank and must be typed; its stored bonus 0 only breaks ties.
	const unknownInit = (entry: InitiativeEntry): boolean => entry.kind === 'npc' && (npcs.get(entry.npcId)?.stats?.initiative ?? null) === null
	const [values, setValues] = useState<Record<string, string>>(() =>
		Object.fromEntries(entries.map((entry) => [entryKey(entry), entry.initiative === null || unknownInit(entry) ? '' : String(entry.initiative)])),
	)
	const untyped = entries.filter((entry) => unknownInit(entry) && parseInteger(values[entryKey(entry)] ?? '') === null)

	const begin = () => {
		if (untyped.length > 0) return
		const order = entries.map((entry): InitiativeEntry => {
			const typed = parseInteger(values[entryKey(entry)] ?? '')
			if (entry.kind === 'player') return { ...entry, initiative: typed }
			return { ...entry, initiative: typed ?? entry.initiative }
		})
		commit(startCombat(order, encounter.groups, (group) => monsterMaxHp(monsterOf(group))))
	}

	return (
		<div className="combat-init">
			<div className="encounter-setup__bar">
				<button type="button" onClick={onBack}>
					Back
				</button>
				<h2 className="encounter-setup__title">{encounter.name} · Initiative</h2>
				<button type="button" className="btn--accent" disabled={untyped.length > 0} onClick={begin}>
					Begin
				</button>
			</div>
			{error}
			<p className="dm__status">Monsters and NPCs are rolled as d20 + initiative; change any number. A player left blank acts last.</p>
			{untyped.length > 0 && <p className="dm__status">Type an initiative for each NPC whose sheet cannot work it out.</p>}
			<ul className="combat-init__list">
				{entries.map((entry) => {
					const key = entryKey(entry)
					const label = entry.kind === 'npc' ? (npcs.get(entry.npcId)?.label ?? 'Removed') : entryLabel(entry, encounter.groups)
					return (
						<li key={key} className="combat-init__item">
							<span className="combat-init__name">
								{label}
								{entry.kind === 'player' ? (
									<span className="combat__tag">Player</span>
								) : (
									<span className="combat__sub"> {unknownInit(entry) ? 'initiative unknown, type it' : `d20 ${formatModifier(entry.bonus)}`}</span>
								)}
							</span>
							<input
								type="number"
								inputMode="numeric"
								aria-label={`Initiative ${label}`}
								value={values[key] ?? ''}
								onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
							/>
						</li>
					)
				})}
			</ul>
		</div>
	)
}

function SaveChip({ result, name, conditions, cancelled = false, onFlip }: { result: SaveResult | undefined; name: string; conditions: string[]; /** An Advantage of the creature's own makes up for the Disadvantage. */ cancelled?: boolean; onFlip: () => void }): ReactNode {
	if (!result) return null
	const warning = cancelled ? null : saveWarning(result.ability, conditions)
	const chip = (
		<button
			type="button"
			className={result.success ? 'combat__save-chip combat__save-chip--success' : 'combat__save-chip combat__save-chip--fail'}
			aria-label={`Save for ${name}: ${ABILITY_LABEL[result.ability]} ${result.total} ${result.success ? 'success' : 'failure'}, click to flip`}
			onClick={onFlip}
		>
			{ABILITY_LABEL[result.ability]} {result.total} {result.success ? '✓' : '✗'}
		</button>
	)
	if (!warning) return chip
	return (
		<>
			{chip}
			<span className="combat__save-warning">{warning}</span>
		</>
	)
}

/** A: initiative prefilled with d20 + bonus like at the start; unknown bonus (J) and players start blank; a join takes its group's number. */
function MissingItem({ item, label, bonus, advantage, joins, onAdd }: { item: MissingEntry; label: string; bonus: number | null; advantage: boolean; joins: number | null; onAdd: (initiative: number | null) => void }): ReactNode {
	const [value, setValue] = useState(() => (bonus === null ? '' : String((advantage ? Math.max(rollD20(), rollD20()) : rollD20()) + bonus)))
	const typed = parseInteger(value)
	return (
		<li className="not-in-init__item">
			<span className="not-in-init__name">{label}</span>
			{item.kind === 'join' ? (
				<span className="combat__sub">joins its group{joins !== null ? ` (${joins})` : ''}</span>
			) : (
				<input type="number" inputMode="numeric" aria-label={`Initiative ${label}`} className="combat__number" value={value} onChange={(event) => setValue(event.target.value)} />
			)}
			<button type="button" aria-label={`Add ${label} to initiative`} disabled={item.kind !== 'join' && item.kind !== 'player' && typed === null} onClick={() => onAdd(typed)}>
				Add
			</button>
		</li>
	)
}

/** Decoration: the name stands next to it. */
function Picture({ src }: { src: string | undefined }): ReactNode {
	return src ? <img className="combat__picture" src={src} alt="" /> : null
}

function HpCell({ hp, max, temporary = 0 }: { hp: number; max: number; temporary?: number }): ReactNode {
	const ratio = hp / max
	const tone = hp === 0 ? 'zero' : ratio > 0.5 ? 'high' : 'low'
	return (
		<span className="combat__hp">
			<span className="combat__hp-text">
				{hp} / {max}
			</span>
			{temporary > 0 && <span className="combat__hp-temp">+{temporary} temp</span>}
			<span className="combat__hp-track" aria-hidden="true">
				<span className={`combat__hp-fill combat__hp-fill--${tone}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
			</span>
		</span>
	)
}

function SaveBonuses({ monster, saves, short }: { monster?: Monster; saves?: Record<AbilityKey, NpcSave>; short?: boolean }): ReactNode {
	return (
		<span className={short ? 'combat__saves combat__saves--short' : 'combat__saves'}>
			{SAVE_ABILITIES.map((ability) => {
				const save: NpcSave = saves ? saves[ability] : monster ? monsterSave(monster, ability) : { bonus: 0, proficient: false }
				return (
					<span key={ability} className={save.proficient ? 'combat__save combat__save--proficient' : 'combat__save'}>
						{short ? SHORT_LABEL[ability] : `${ABILITY_LABEL[ability]} `}
						{save.bonus === null ? '—' : formatModifier(save.bonus)}
					</span>
				)
			})}
		</span>
	)
}

const usesOf = (info: MemberInfo, combat: Combat): TrackedUse[] => [
	...(info.group.aiSummon ? [summonUse(info.group.aiSummon)] : []),
	...(info.monster ? trackedUses(info.monster, isInLair(combat, info.member.id)) : []),
]

const usedOf = (combat: Combat, memberId: string, use: TrackedUse): number => shownUsed(combat, memberId, use.key, use.total)

function UseCounts({ info, combat }: { info: MemberInfo; combat: Combat }): ReactNode {
	const counts = usesOf(info, combat)
		.filter((use) => !use.key.startsWith('s:'))
		.map((use) => {
			const used = usedOf(combat, info.member.id, use)
			if (use.recharge !== undefined) return used > 0 ? `${use.short} spent` : null
			return `${use.short} ${used}/${use.total}`
		})
		.filter((text): text is string => text !== null)
	return counts.length > 0 ? <span className="combat__use-counts">{counts.join(' · ')}</span> : null
}

/** D489: Evasion or Avoidance as it stands now; an Incapacitated creature cannot use it. */
function activeEvasion(info: MemberInfo | undefined, combat: Combat): string | null {
	const result = info && combat.saveResults[info.member.id]
	return result && !isIncapacitated(combat.conditions[info.member.id] ?? []) ? evasionTrait(info.monster, result.ability) : null
}

/** The same for an NPC, whose class gives Evasion. */
function npcEvades(info: NpcInfo | undefined, combat: Combat): boolean {
	return info?.stats?.evasion === true && combat.saveResults[info.npc.id]?.ability === 'dex' && !isIncapacitated(info.conditions)
}

/** D470: what the creature's own traits can still do about a failed save. */
function FailedSaveOptions({ info, combat, update }: { info: MemberInfo; combat: Combat; update: (change: (combat: Combat) => Combat) => void }): ReactNode {
	const { member } = info
	const result = combat.saveResults[member.id]
	if (!result || result.success) return null
	const resistance = legendaryResistance(usesOf(info, combat))
	const left = resistance ? resistance.total - usedOf(combat, member.id, resistance) : 0
	const autoFails = saveWarning(result.ability, combat.conditions[member.id] ?? [])?.startsWith('auto-fail') === true
	const secondDie = result.secondDie !== undefined && !autoFails
	if (left === 0 && !secondDie) return null
	return (
		<span className="combat__save-options">
			{secondDie && (
				<button type="button" aria-label={`Magic Resistance for ${member.name}: roll the second d20`} onClick={() => update((c) => rollSecondDie(c, member.id))}>
					Magic Resistance: roll 2nd d20
				</button>
			)}
			{resistance && left > 0 && (
				<button type="button" aria-label={`Use Legendary Resistance for ${member.name}`} onClick={() => update((c) => resistLegendary(c, member.id, resistance.key, resistance.total))}>
					Legendary Resistance ({left} left)
				</button>
			)}
		</span>
	)
}

/** D517: what the sheet's lines under Saving Throws mean for the save just rolled. */
function NpcSaveOptions({ info, combat, update }: { info: NpcInfo; combat: Combat; update: (change: (combat: Combat) => Combat) => void }): ReactNode {
	const result = combat.saveResults[info.npc.id]
	if (!result || saveWarning(result.ability, info.conditions)?.startsWith('auto-fail')) return null
	const { mode, lines } = npcSaveMode(info.stats, result.ability, info.conditions)
	if (mode === 'advantage') return <span className="combat__sub">{lines.join('. ')}</span>
	if (mode === 'cancelled') return <span className="combat__sub">{lines.join('. ')}, cancelled by Restrained</span>
	if (mode !== 'ask' || result.secondDie === undefined) return null
	return (
		<span className="combat__save-options">
			<span className="combat__sub">{lines.join('. ')}</span>
			<button type="button" aria-label={`Advantage applies for ${info.label}: roll the second d20`} onClick={() => update((c) => rollSecondDie(c, info.npc.id))}>
				It applies: roll 2nd d20
			</button>
		</span>
	)
}

function TrackedUses({ info, combat, update, onSummon }: { info: MemberInfo; combat: Combat; update: (change: (combat: Combat) => Combat) => void; onSummon: () => void }): ReactNode {
	const { member, monster } = info
	const uses = usesOf(info, combat)
	if (!monster || uses.length === 0) return null
	return (
		<section className="tracked-uses" aria-label={`Tracked uses ${member.name}`}>
			<div className="tracked-uses__head">
				<h3 className="tracked-uses__title">Tracked uses · {member.name}</h3>
				{hasLairUses(monster) && (
					<label className="tracked-uses__lair">
						<input type="checkbox" checked={isInLair(combat, member.id)} onChange={() => update((c) => toggleLair(c, member.id))} />
						In lair
					</label>
				)}
			</div>
			<ul className="tracked-uses__list">
				{uses.map((use) => {
					const used = usedOf(combat, member.id, use)
					return (
						<li key={use.key} className="tracked-uses__item" aria-label={`${use.name} uses`}>
							<span className="tracked-uses__name">
								{use.name}
								<span className="tracked-uses__note">{use.note}</span>
							</span>
							{use.recharge !== undefined || use.key === AI_SUMMON_KEY ? (
								used > 0 ? (
									<button type="button" className="tracked-uses__spent" aria-label={`${use.name} spent, mark ready`} onClick={() => update((c) => setUsed(c, member.id, use.key, 0))}>
										SPENT · {use.note}
									</button>
								) : (
									<span className="tracked-uses__ready">
										READY
										{use.key === AI_SUMMON_KEY ? (
											<button type="button" className="tracked-uses__use" aria-label={`Summon with ${use.name}`} onClick={onSummon}>
												SUMMON
											</button>
										) : (
											<button type="button" className="tracked-uses__use" aria-label={`Use ${use.name}`} onClick={() => update((c) => setUsed(c, member.id, use.key, 1))}>
												USE
											</button>
										)}
									</span>
								)
							) : (
								<span className="tracked-uses__boxes">
									{Array.from({ length: use.total }, (_, box) => (
										<button
											key={box}
											type="button"
											className="use-box"
											aria-pressed={box < used}
											aria-label={`${use.name} use ${box + 1}`}
											onClick={() => update((c) => toggleUseBox(c, member.id, use.key, box))}
										/>
									))}
								</span>
							)}
						</li>
					)
				})}
			</ul>
		</section>
	)
}

interface Reminder {
	memberId: string
	memberName: string
	use: TrackedUse
	roll?: number
}

function rechargeReminders(combat: Combat, groups: EncounterGroup[], members: Map<string, MemberInfo>): Reminder[] {
	const entry = combat.order[combat.turn]
	if (!entry) return []
	return entryMemberIds(entry, groups).flatMap((memberId) => {
		const info = members.get(memberId)
		if (!info || isDown(combat, memberId)) return []
		return usesOf(info, combat)
			.filter((use) => use.recharge !== undefined && usedCount(combat, memberId, use.key) > 0)
			.map((use) => ({ memberId, memberName: info.member.name, use }))
	})
}

interface RegenerationReminder {
	memberId: string
	memberName: string
	regeneration: Regeneration
}

function regenerationReminders(combat: Combat, groups: EncounterGroup[], members: Map<string, MemberInfo>): RegenerationReminder[] {
	const entry = combat.order[combat.turn]
	if (!entry) return []
	return entryMemberIds(entry, groups).flatMap((memberId) => {
		const info = members.get(memberId)
		const regeneration = info && regenerationDue(combat, memberId, info.monster, info.max)
		return regeneration ? [{ memberId, memberName: info.member.name, regeneration }] : []
	})
}

/** D491: the save that may keep a creature standing at 1 HP. */
function FortitudeOptions({ save, name, onRoll, onStand, onDismiss }: { save: FortitudeSave; name: string; onRoll: () => void; onStand: () => void; onDismiss: () => void }): ReactNode {
	return (
		<span className="combat__save-options">
			<span className="combat__sub">
				{save.trait}: CON save DC {save.dc}, unless the damage was Radiant or from a Critical Hit.
				{save.total !== undefined && <strong>{` Rolled ${save.total}: ${save.total >= save.dc ? 'success' : 'failure'}`}</strong>}
			</span>
			{save.total === undefined && (
				<button type="button" aria-label={`Roll ${save.trait} for ${name}`} onClick={onRoll}>
					Roll {formatModifier(save.bonus)}
				</button>
			)}
			<button type="button" aria-label={`Set ${name} to 1 HP`} onClick={onStand}>
				Set to 1 HP
			</button>
			<button type="button" aria-label={`Dismiss ${save.trait} for ${name}`} onClick={onDismiss}>
				×
			</button>
		</span>
	)
}

/** D506: D487's reminder in the fight; the DM rolls and ends the spell. */
function ConcentrationOptions({ save, bonus, advantages, name, onRoll, onEnd, onDismiss }: { save: ConcentrationSave; bonus: number | null; advantages: string[]; name: string; onRoll: () => void; onEnd: () => void; onDismiss: () => void }): ReactNode {
	return (
		<span className="combat__save-options">
			<span className="combat__sub">
				DC {save.dc} CON save to keep Concentration on {save.spell} ({save.damage} damage taken).
				{advantages.map((line) => ` ${line}.`)}
				{save.total !== undefined && <strong>{` Rolled ${save.total}: ${save.total >= save.dc ? 'success' : 'failure'}`}</strong>}
			</span>
			{save.total === undefined && bonus !== null && (
				<button type="button" aria-label={`Roll Concentration for ${name}`} onClick={onRoll}>
					Roll {formatModifier(bonus)}
				</button>
			)}
			<button type="button" aria-label={`End ${save.spell} for ${name}`} onClick={onEnd}>
				End {save.spell}
			</button>
			<button type="button" aria-label={`Dismiss Concentration for ${name}`} onClick={onDismiss}>
				×
			</button>
		</span>
	)
}

interface Controls {
	selected: Set<string>
	toggle: (id: string) => void
	combat: Combat
	update: (change: (combat: Combat) => Combat) => void
	openStats: (memberId: string) => void
	mobile: boolean
	/** null = the group was in the setup. */
	summonedLine: (group: EncounterGroup) => ReactNode
	/** "On success" is set to half damage. */
	halfOnSuccess: boolean
	/** null = no Fortitude save is open for the member. */
	fortitude: (info: MemberInfo) => ReactNode
}

function ConditionChip({ condition, rounds, name, immune = false, onRemove }: { condition: string; rounds: number | undefined; name: string; immune?: boolean; onRemove: () => void }): ReactNode {
	return (
		<span className={rounds === 0 ? 'combat__condition combat__condition--over' : 'combat__condition'}>
			{condition}
			{immune && <span className="combat__condition-rounds">· immune</span>}
			{rounds !== undefined && <span className="combat__condition-rounds">{rounds === 0 ? '· time’s up' : `· ${rounds} ${rounds === 1 ? 'round' : 'rounds'}`}</span>}
			<button type="button" aria-label={`Remove ${condition} from ${name}`} onClick={onRemove}>
				×
			</button>
		</span>
	)
}

function MemberRow({ info, initiative, current, showSubtitle, controls }: { info: MemberInfo; initiative: number | null; current: boolean; showSubtitle: boolean; controls: Controls }): ReactNode {
	const { member, group, monster, max } = info
	const { combat, selected, toggle, update, openStats, mobile } = controls
	const hp = currentHp(combat, member.id, max)
	const down = isDown(combat, member.id)
	const rises = mayRise(combat, member.id)
	const fortitude = controls.fortitude(info)
	const conditions = combat.conditions[member.id] ?? []
	const className = ['combat-row', current && 'combat-row--current', down && !rises && !fortitude && 'combat-row--down'].filter(Boolean).join(' ')
	const chips = conditions.length > 0 && (
		<span className="combat__conditions">
			{conditions.map((condition) => (
				<ConditionChip key={condition} condition={condition} rounds={combat.conditionRounds?.[member.id]?.[condition]} name={member.name} immune={isImmuneToCondition(monster, condition)} onRemove={() => update((c) => removeCondition(c, member.id, condition))} />
			))}
		</span>
	)
	const checkbox = <input type="checkbox" aria-label={`Select ${member.name}`} checked={selected.has(member.id)} onChange={() => toggle(member.id)} />
	const saveChip = <SaveChip result={combat.saveResults[member.id]} name={member.name} conditions={conditions} onFlip={() => update((c) => flipSave(c, member.id))} />
	const statButton = (
		<button type="button" className="combat__stat-button" aria-label={`Stat block for ${member.name}`} disabled={!monster} onClick={() => openStats(member.id)}>
			≡
		</button>
	)
	const name = (
		<span className="combat__name">
			{showSubtitle && <Picture src={monsterPicture(monster?.name)} />}
			{member.name}
			{down && <span className="combat__down">{rises ? 'down, may regenerate' : 'down'}</span>}
		</span>
	)
	const subtitle = showSubtitle && <span className="combat__sub">{monster ? `${groupName(group)} · CR ${crLabel(monster)}` : groupName(group)}</span>
	const useCounts = <UseCounts info={info} combat={combat} />
	const evasion = controls.halfOnSuccess ? activeEvasion(info, combat) : null
	const saveOptions = (
		<>
			{fortitude}
			<FailedSaveOptions info={info} combat={combat} update={update} />
			{evasion && <span className="combat__sub">{`${evasion}: ${combat.saveResults[member.id]?.success ? 'no damage' : 'half damage'}`}</span>}
		</>
	)
	const summonedLine = showSubtitle && controls.summonedLine(group)

	if (mobile) {
		return (
			<li className={className} aria-label={member.name} aria-current={current ? 'true' : undefined}>
				{checkbox}
				<span className="combat__who">
					{name}
					{subtitle}
					{showSubtitle && <SaveBonuses monster={monster} short />}
					{summonedLine}
					{useCounts}
					{chips}
					{saveChip}
					{saveOptions}
				</span>
				<HpCell hp={hp} max={max} />
				{statButton}
			</li>
		)
	}

	return (
		<li className={className} aria-label={member.name} aria-current={current ? 'true' : undefined}>
			{checkbox}
			<span className="combat__init">
				{current && <span className="combat__play">▶</span>}
				{initiative ?? ''}
			</span>
			<span className="combat__who">
				{name}
				{subtitle}
				{summonedLine}
				{useCounts}
				{chips}
				{saveOptions}
			</span>
			<span className="combat__ac">{monster ? (typeof monster.ac[0] === 'number' ? monster.ac[0] : monster.ac[0]?.ac) : '—'}</span>
			<HpCell hp={hp} max={max} />
			<span className="combat__save-cell">
				<SaveBonuses monster={monster} />
				<span className="combat__save-actions">
					{saveChip}
					<button type="button" className="combat__adv" aria-pressed={combat.adv[member.id] === true} aria-label={`Advantage for ${member.name}`} onClick={() => update((c) => toggleAdv(c, member.id))}>
						ADV
					</button>
				</span>
			</span>
			{statButton}
		</li>
	)
}

interface NpcControls {
	removeCondition: (info: NpcInfo, condition: string) => void
	openSheet: ((characterId: string) => void) | undefined
	remove: (npcId: string) => void
	concentration: (info: NpcInfo) => ReactNode
}

function NpcRow({ info, initiative, current, controls, npcControls }: { info: NpcInfo; initiative: number; current: boolean; controls: Controls; npcControls: NpcControls }): ReactNode {
	const { npc, character, stats, max, hp, down, conditions, label } = info
	const { combat, selected, toggle, update, mobile } = controls
	const className = ['combat-row', 'combat-row--npc', current && 'combat-row--current', down && (character ? 'combat-row--down' : 'combat-row--deleted')].filter(Boolean).join(' ')
	const init = !mobile && (
		<span className="combat__init">
			{current && <span className="combat__play">▶</span>}
			{initiative}
		</span>
	)
	if (!character) {
		return (
			<li className={className} aria-label={label} aria-current={current ? 'true' : undefined}>
				{!mobile && <span />}
				{init}
				<span className="combat__who">
					<span className="combat__name">{label}</span>
				</span>
				<button type="button" className="combat__npc-remove" aria-label={`Remove ${label}`} onClick={() => npcControls.remove(npc.id)}>
					Remove
				</button>
			</li>
		)
	}
	const chips = conditions.length > 0 && (
		<span className="combat__conditions">
			{conditions.map((condition) => (
				<ConditionChip key={condition} condition={condition} rounds={combat.conditionRounds?.[npc.id]?.[condition]} name={label} immune={stats?.conditionImmunities.includes(condition)} onRemove={() => npcControls.removeCondition(info, condition)} />
			))}
		</span>
	)
	const checkbox = <input type="checkbox" aria-label={`Select ${label}`} checked={selected.has(npc.id)} onChange={() => toggle(npc.id)} />
	const saveResult = combat.saveResults[npc.id]
	const saveChip = <SaveChip result={saveResult} name={label} conditions={conditions} cancelled={saveResult && npcSaveMode(stats, saveResult.ability, conditions).mode === 'cancelled'} onFlip={() => update((c) => flipSave(c, npc.id))} />
	const sheetButton = (
		<button type="button" className="combat__stat-button" aria-label={`Sheet for ${label}`} disabled={!npcControls.openSheet} onClick={() => npcControls.openSheet?.(character.id)}>
			≡
		</button>
	)
	const name = (
		<span className="combat__name">
			<Picture src={character.portrait} />
			{label}
			{down && <span className="combat__down">down</span>}
		</span>
	)
	const slots = stats ? slotLine(character, stats.slots) : null
	const deathSaves = deathSaveLine(character)
	const subtitle = (
		<>
			<span className="combat__sub">{npc.cr !== null ? `NPC · CR ${npc.cr}` : `NPC · ${classLine(character)}`}</span>
			{slots && <span className="combat__use-counts">{slots}</span>}
			{stats?.attackersDisadvantage.map((line) => (
				<span key={line} className="combat__sub">
					{line}
				</span>
			))}
			{character.play?.concentratingOn && <span className="combat__sub">Concentration: {character.play.concentratingOn.name}</span>}
			{npcControls.concentration(info)}
			{deathSaves && <span className="combat__sub">{deathSaves}</span>}
			{controls.halfOnSuccess && npcEvades(info, combat) && <span className="combat__sub">{`Evasion: ${combat.saveResults[npc.id]?.success ? 'no damage' : 'half damage'}`}</span>}
			{max === null && <span className="combat__sub combat__hp-unknown">Max HP unknown - set HP on the sheet</span>}
		</>
	)
	const saveOptions = <NpcSaveOptions info={info} combat={combat} update={update} />
	// D440: an unknown maximum shows "—" and the NPC takes no Damage or Heal.
	const hpCell =
		max === null ? (
			<span className="combat__hp">
				<span className="combat__hp-text">—</span>
			</span>
		) : (
			<HpCell hp={hp ?? max} max={max} temporary={character.play?.temporaryHitPoints} />
		)

	if (mobile) {
		return (
			<li className={className} aria-label={label} aria-current={current ? 'true' : undefined}>
				{checkbox}
				<span className="combat__who">
					{name}
					{subtitle}
					{stats && <SaveBonuses saves={stats.saves} short />}
					{chips}
					{saveChip}
					{saveOptions}
				</span>
				{hpCell}
				{sheetButton}
			</li>
		)
	}

	return (
		<li className={className} aria-label={label} aria-current={current ? 'true' : undefined}>
			{checkbox}
			{init}
			<span className="combat__who">
				{name}
				{subtitle}
				{chips}
				{saveOptions}
			</span>
			<span className="combat__ac">{stats?.ac ?? '—'}</span>
			{hpCell}
			<span className="combat__save-cell">
				<SaveBonuses saves={stats?.saves} />
				<span className="combat__save-actions">
					{saveChip}
					<button type="button" className="combat__adv" aria-pressed={combat.adv[npc.id] === true} aria-label={`Advantage for ${label}`} onClick={() => update((c) => toggleAdv(c, npc.id))}>
						ADV
					</button>
				</span>
			</span>
			{sheetButton}
		</li>
	)
}

function CombatScreen({
	encounter,
	combat,
	data,
	npcs,
	commit,
	writeNpcs,
	removeNpc,
	openSheet,
	error,
	onBack,
	onEnded,
}: {
	encounter: Encounter
	combat: Combat
	data: ScaledMonsterData
	npcs: Map<string, NpcInfo>
	commit: (combat: Combat | null) => boolean
	writeNpcs:(write: (characterStore: CharacterStore) => void) => boolean
	removeNpc: (npcId: string) => Combat | null
	openSheet: ((characterId: string) => void) | undefined
	error: ReactNode
	onBack: () => void
	onEnded: () => void
}): ReactNode {
	const groups = useMemo(() => fightGroups(encounter.groups, combat), [encounter.groups, combat])
	const { monsterOf, members } = useMonsterLookup(data, groups)
	const rules = useLoaded(loadEncounterRules)
	const mobile = useMobileLayout()
	const [selected, setSelected] = useState<Set<string>>(() => new Set())
	const [amount, setAmount] = useState('')
	const [rounds, setRounds] = useState('')
	const [ability, setAbility] = useState<AbilityKey | ''>('')
	const [dc, setDc] = useState('')
	const [onSuccess, setOnSuccess] = useState<OnSuccess>('half')
	const [stats, setStats] = useState<string[]>([])
	const [reminders, setReminders] = useState<Reminder[]>([])
	const [regenerations, setRegenerations] = useState<RegenerationReminder[]>([])
	const [fortitudes, setFortitudes] = useState<Record<string, FortitudeSave>>({})
	const [concentrations, setConcentrations] = useState<Record<string, ConcentrationSave>>({})
	const [confirmEnd, setConfirmEnd] = useState(false)
	const [panelOpen, setPanelOpen] = useState(false)

	const maxOf = (memberId: string) => members.get(memberId)?.max ?? 1
	const update = (change: (combat: Combat) => Combat) => commit(change(combat))
	const toggle = (memberId: string) =>
		setSelected((current) => {
			const next = new Set(current)
			if (next.has(memberId)) next.delete(memberId)
			else next.add(memberId)
			return next
		})
	const monsterIds = [...selected].filter((memberId) => members.has(memberId))
	const selectedNpcs = [...selected].map((npcId) => npcs.get(npcId)).filter((info): info is NpcInfo & { character: Character } => info?.character !== undefined)
	const selectedIds = [...monsterIds, ...selectedNpcs.map((info) => info.npc.id)]
	const amountValue = parsePositive(amount)
	const dcValue = parsePositive(dc)
	const roundsValue = parsePositive(rounds)
	// Newest card first, at most two side by side.
	const openStats = (memberId: string) => setStats((current) => [memberId, ...current.filter((id) => id !== memberId)].slice(0, 2))
	const remind = (after: Combat) => {
		setReminders(rechargeReminders(after, groups, members))
		setRegenerations(regenerationReminders(after, groups, members))
	}
	const npcDown = (npcId: string) => npcs.get(npcId)?.down ?? true
	const dismiss = (group: EncounterGroup) => {
		const acting = combat.order[combat.turn]
		const after = dismissSummoned(combat, group.id, groups, npcDown)
		// Like a removed NPC: dismissing the acting creature passes the turn on, with the next one's reminders.
		if (commit(after) && acting && acting.kind !== 'player' && acting.kind !== 'npc' && acting.groupId === group.id) remind(after)
	}
	const summonedLine = (group: EncounterGroup): ReactNode => {
		if (group.summonedBy === undefined) return null
		const summoner = members.get(group.summonedBy)?.member.name ?? 'a removed creature'
		return (
			<span className="combat__summoned">
				<span className="combat__sub">
					Summoned by {summoner}
					{isDown(combat, group.summonedBy) && ' (down)'}
				</span>
				<button type="button" className="combat__dismiss" aria-label={`Dismiss ${groupLabel(group)} summoned by ${summoner}`} onClick={() => dismiss(group)}>
					Dismiss
				</button>
			</span>
		)
	}
	const summon = (info: MemberInfo) => {
		if (!info.group.aiSummon) return
		const summoned = summonedGroup(info.group.aiSummon, info.member.id, groups)
		const done = update((c) => summonIntoFight(setUsed(c, info.member.id, AI_SUMMON_KEY, 1), summoned, groups, monsterMaxHp(monsterOf(summoned))))
		// On a phone the card covers the fight, so it closes to show who appeared.
		if (done && mobile) setStats([])
	}
	const setFortitude = (memberId: string, save: FortitudeSave | null) =>
		setFortitudes(({ [memberId]: _old, ...others }) => (save ? { ...others, [memberId]: save } : others))
	const fortitude = ({ member }: MemberInfo): ReactNode => {
		const save = fortitudes[member.id]
		if (!save || !isDown(combat, member.id)) return null
		return (
			<FortitudeOptions
				save={save}
				name={member.name}
				onRoll={() => setFortitude(member.id, rollFortitude(save, combat.adv[member.id] === true))}
				onStand={() => {
					if (update((c) => applyHeal(c, [member.id], 1, maxOf))) setFortitude(member.id, null)
				}}
				onDismiss={() => setFortitude(member.id, null)}
			/>
		)
	}
	const setConcentrationSave = (npcId: string, save: ConcentrationSave | null) =>
		setConcentrations(({ [npcId]: _old, ...others }) => (save ? { ...others, [npcId]: save } : others))
	const controls: Controls = { selected, toggle, combat, update, openStats, mobile, summonedLine, halfOnSuccess: onSuccess === 'half', fortitude }
	const npcControls: NpcControls = {
		removeCondition: (info, name) => {
			if (!info.character) return
			if (!writeNpcs((store) => removeNpcCondition(store, info.character!, name))) return
			update((c) => setConditionRounds(c, [info.npc.id], name, null))
		},
		openSheet,
		concentration: ({ npc, character, stats, label }) => {
			const save = concentrations[npc.id]
			// The spell may have ended or changed on the sheet since the hit.
			if (!save || character?.play?.concentratingOn?.name !== save.spell) return null
			const bonus = stats?.saves.con.bonus ?? null
			const advantages = stats?.concentrationLines ?? []
			const roll = () => {
				if (bonus === null) return
				const d20 = combat.adv[npc.id] || advantages.some((line) => line.startsWith('Advantage')) ? Math.max(rollD20(), rollD20()) : rollD20()
				setConcentrationSave(npc.id, { ...save, total: d20 + bonus })
			}
			return (
				<ConcentrationOptions
					save={save}
					bonus={bonus}
					advantages={advantages}
					name={label}
					onRoll={roll}
					onEnd={() => {
						if (writeNpcs((store) => store.setConcentration(character.id, null))) setConcentrationSave(npc.id, null)
					}}
					onDismiss={() => setConcentrationSave(npc.id, null)}
				/>
			)
		},
		remove: (npcId) => {
			const acting = combat.order[combat.turn]
			const after = removeNpc(npcId)
			// Removing the acting NPC passes the turn on, so the next creature gets its recharge reminders like after Next turn.
			if (after && acting?.kind === 'npc' && acting.npcId === npcId) remind(after)
		},
	}

	const crs = rules.status === 'ready' ? rules.data.xpByCr : []
	const exists = (characterId: string) => [...npcs.values()].some((info) => info.npc.characterId === characterId && info.character !== undefined)
	const total = encounterXp(withPossibleSummons(encounter.groups), monsterOf, encounter.npcs, crs, exists)
	const thresholds = rules.status === 'ready' ? partyThresholds(rules.data, encounter.party) : null
	const uncounted = rules.status === 'ready' ? uncountedNote(encounter.npcs, crs, exists) : null
	const difficulty = [thresholds ? `${total} XP · ${difficultyLabel(total, thresholds)}` : `${total} XP`, uncounted].filter(Boolean).join(' · ')
	const current = combat.order[combat.turn]
	const currentName = current ? (current.kind === 'npc' ? (npcs.get(current.npcId)?.label ?? 'Removed') : entryLabel(current, groups)) : ''

	const rollSelected = () => {
		if (ability === '' || dcValue === null) return
		// An NPC at 0 HP is not rolled for, like a down monster.
		const rolled = [...monsterIds, ...selectedNpcs.filter((info) => !info.down).map((info) => info.npc.id)]
		const modeOf = (id: string) => (npcs.has(id) ? npcSaveMode(npcs.get(id)?.stats, ability, npcs.get(id)?.conditions ?? []).mode : 'normal')
		// J: an NPC whose sheet cannot give the bonus is not rolled for.
		update((c) => rollSaves(c, rolled, ability, dcValue, (id) => (npcs.has(id) ? (npcs.get(id)?.stats?.saves[ability].bonus ?? null) : saveBonus(members.get(id)?.monster, ability)), undefined, (id) => hasMagicResistance(members.get(id)?.monster) || modeOf(id) === 'ask', (id) => modeOf(id) === 'advantage'))
	}
	const damage = () => {
		if (amountValue === null) return
		const saveChosen = ability !== ''
		const npcDamage = (info: NpcInfo) => damageTaken(combat, info.npc.id, amountValue, saveChosen, onSuccess, npcEvades(info, combat))
		// NPC damage is read off the save results before applyDamage clears them.
		const written = writeNpcs((store) => {
			for (const info of selectedNpcs) damageNpc(store, info.character, info.max, npcDamage(info))
		})
		if (!written) return
		for (const info of selectedNpcs) {
			const { npc, character, max } = info
			const taken = npcDamage(info)
			// Null after a hit that took it down: that ended the spell, and with it the save owed for an earlier hit.
			if (taken > 0) setConcentrationSave(npc.id, concentrationSave(character, max, taken))
		}
		const evades = (id: string) => activeEvasion(members.get(id), combat) !== null
		const damaged = applyDamage(combat, monsterIds, amountValue, saveChosen, onSuccess, maxOf, selectedNpcs.filter((info) => info.max !== null).map((info) => info.npc.id), evades)
		const { combat: after, saves } = dropsToZero(combat, damaged, monsterIds, (id) => members.get(id)?.monster, maxOf, (id) => damageTaken(combat, id, amountValue, saveChosen, onSuccess, evades(id)))
		if (commit(after)) setFortitudes((open) => ({ ...open, ...saves }))
	}
	const heal = () => {
		if (amountValue === null) return
		const written = writeNpcs((store) => {
			for (const info of selectedNpcs) healNpc(store, info.character, info.max, amountValue)
		})
		if (!written) return
		update((c) => applyHeal(c, monsterIds, amountValue, maxOf))
	}
	const condition = (name: string) => {
		if (name === '') return
		if (selectedNpcs.length > 0 && !writeNpcs((store) => selectedNpcs.forEach((info) => addNpcCondition(store, info.character, name)))) return
		// An NPC's condition may have been removed on its sheet, which leaves its old count here.
		const stale = selectedNpcs.filter((info) => !info.conditions.includes(name)).map((info) => info.npc.id)
		update((c) => {
			const added = addCondition(c, monsterIds, name)
			return roundsValue === null ? setConditionRounds(added, stale, name, null) : setConditionRounds(added, selectedIds, name, roundsValue)
		})
		// Emptied so that the next condition does not get this one's count unnoticed.
		setRounds('')
	}
	const selectAlive = (group: EncounterGroup) =>
		setSelected((currentSet) => new Set([...currentSet, ...group.members.filter((member) => !isDown(combat, member.id)).map((member) => member.id)]))

	const summonActions = ({ aiSummon }: EncounterGroup) => aiSummon && [summonAction(aiSummon, monsterOf(summonedGroup(aiSummon, '', []))?.cr)]
	const statCard = (memberId: string) => {
		const info = members.get(memberId)
		if (!info?.monster) return null
		return (
			<section key={memberId} className={mobile ? 'combat__stats combat__stats--full' : 'combat__stats'} aria-label={`Stat block ${info.member.name}`}>
				<button type="button" className="combat__stats-close" onClick={() => setStats((current) => current.filter((id) => id !== memberId))}>
					{mobile ? '← Back' : 'Close'}
				</button>
				<TrackedUses info={info} combat={combat} update={update} onSummon={() => summon(info)} />
				<MonsterStatBlock monster={info.monster} group={findLegendaryGroup(info.monster, data.legendaryGroups)} rollName={info.member.name} aiTraits={info.group.aiTraits} aiActions={summonActions(info.group)} />
			</section>
		)
	}
	const cards = stats.map(statCard).filter((card) => card !== null)

	if (mobile && cards.length > 0) return cards[0]

	const goNext = () => {
		const fresh = [...npcs.values()].reduce((next, info) => (info.character ? dropStaleRounds(next, info.npc.id, info.conditions) : next), combat)
		const after = nextTurn(tickConditions(fresh, groups, npcDown), groups, npcDown)
		if (commit(after)) remind(after)
	}
	const rollReminder = (reminder: Reminder) => {
		const result = rollRecharge(combat, reminder.memberId, reminder.use.key, reminder.use.recharge ?? 6)
		if (commit(result.combat)) setReminders((current) => current.map((item) => (item === reminder ? { ...item, roll: result.roll } : item)))
	}
	// Read again on every change: the creature may have died, healed up or left since its turn began.
	const openReminders = reminders.filter(({ memberId }) => members.has(memberId) && !isDown(combat, memberId))
	const reminderStrip = openReminders.length > 0 && (
		<ul className="recharge-reminders" aria-label="Recharge reminders">
			{openReminders.map((reminder) => {
				const ready = usedCount(combat, reminder.memberId, reminder.use.key) === 0
				return (
					<li key={`${reminder.memberId}:${reminder.use.key}`} className="recharge-reminder">
						<span className="recharge-reminder__text">
							{reminder.memberName}: {reminder.use.name} is spent - roll d6, recharges on {reminder.use.recharge === 6 ? '6' : `${reminder.use.recharge}-6`}
						</span>
						{reminder.roll !== undefined && <span className="recharge-reminder__result">Rolled {reminder.roll}{ready ? ' - READY' : ' - still spent'}</span>}
						{!ready && (
							<button type="button" className="recharge-reminder__roll" onClick={() => rollReminder(reminder)}>
								ROLL d6
							</button>
						)}
						<button type="button" aria-label="Dismiss reminder" onClick={() => setReminders((current) => current.filter((item) => item !== reminder))}>
							×
						</button>
					</li>
				)
			})}
		</ul>
	)

	const closeRegeneration = (memberId: string) => setRegenerations((open) => open.filter((item) => item.memberId !== memberId))
	const openRegenerations = regenerations.filter(({ memberId }) => regenerationDue(combat, memberId, members.get(memberId)?.monster, maxOf(memberId)) !== null)
	const regenerationStrip = openRegenerations.length > 0 && (
		<ul className="recharge-reminders" aria-label="Regeneration reminders">
			{openRegenerations.map(({ memberId, memberName, regeneration }) => (
				<li key={memberId} className="recharge-reminder">
					<span className="recharge-reminder__text">
						{memberName}: Regeneration, {regeneration.amount} HP now. {regeneration.unless}
						{isDown(combat, memberId) && ' It dies if it does not regenerate.'}
					</span>
					<button
						type="button"
						aria-label={`Regenerate ${memberName}`}
						onClick={() => {
							if (update((c) => setUsed(applyHeal(c, [memberId], regeneration.amount, maxOf), memberId, RISES_KEY, 0))) closeRegeneration(memberId)
						}}
					>
						Heal {regeneration.amount}
					</button>
					{isDown(combat, memberId) && (
						<button
							type="button"
							aria-label={`${memberName} dies`}
							onClick={() => {
								if (update((c) => setUsed(c, memberId, RISES_KEY, 0))) closeRegeneration(memberId)
							}}
						>
							Dies
						</button>
					)}
					<button type="button" aria-label={`Dismiss Regeneration for ${memberName}`} onClick={() => closeRegeneration(memberId)}>
						×
					</button>
				</li>
			))}
		</ul>
	)

	const conditionSelect = (
		<select aria-label="Add condition" value="" disabled={selectedIds.length === 0} onChange={(event) => condition(event.target.value)}>
			<option value="">+ Condition</option>
			{COMBAT_CONDITIONS.map((name) => (
				<option key={name} value={name}>
					{name}
				</option>
			))}
		</select>
	)
	const roundsInput = (
		<input
			type="number"
			inputMode="numeric"
			min={1}
			aria-label="Condition rounds"
			placeholder="Rounds"
			title="Optional: how many rounds the next added condition lasts"
			className="combat__rounds"
			value={rounds}
			onChange={(event) => setRounds(event.target.value)}
		/>
	)
	const saveFields = (
		<>
			<label className="combat__field">
				<span>Save</span>
				<select aria-label="Save" value={ability} onChange={(event) => setAbility(event.target.value as AbilityKey | '')}>
					<option value="">None</option>
					{SAVE_ABILITIES.map((key) => (
						<option key={key} value={key}>
							{ABILITY_LABEL[key]}
						</option>
					))}
				</select>
			</label>
			<label className="combat__field">
				<span>DC</span>
				<input type="number" inputMode="numeric" aria-label="DC" className="combat__number" value={dc} onChange={(event) => setDc(event.target.value)} />
			</label>
			<button type="button" className="combat__roll" disabled={ability === '' || dcValue === null || selectedIds.length === 0} onClick={rollSelected}>
				Roll saves
			</button>
			<label className="combat__field">
				<span>On success</span>
				<select aria-label="On success" value={onSuccess} onChange={(event) => setOnSuccess(event.target.value as OnSuccess)}>
					<option value="half">Half damage</option>
					<option value="none">No damage</option>
				</select>
			</label>
		</>
	)
	const amountField = (
		<label className="combat__field">
			<span>Amount</span>
			<input type="number" inputMode="numeric" min={1} aria-label="Amount" className="combat__number" value={amount} onChange={(event) => setAmount(event.target.value)} />
		</label>
	)
	const damageButtons = (
		<>
			<button type="button" className="combat__damage" disabled={amountValue === null || selectedIds.length === 0} onClick={damage}>
				Damage
			</button>
			<button type="button" className="combat__heal" disabled={amountValue === null || selectedIds.length === 0} onClick={heal}>
				Heal
			</button>
		</>
	)
	const clearButton = (
		<button type="button" className="combat__clear" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>
			Clear selection
		</button>
	)

	// A: creatures added in the setup after the fight started (D444).
	const missing = missingFromOrder(
		combat,
		groups,
		[...npcs.values()].filter((info) => info.character).map((info) => info.npc.id),
		encounter.players,
	).map((item) => {
		if (item.kind === 'player') return { item, label: item.name, bonus: null, advantage: false, joins: null }
		if (item.kind === 'npc') {
			const info = npcs.get(item.npcId)
			return { item, label: info?.label ?? 'NPC', bonus: info?.stats?.initiative ?? null, advantage: info?.stats?.initiativeAdvantage ?? false, joins: null }
		}
		const group = groups.find((g) => g.id === item.groupId)!
		const monster = members.get(group.members[0].id)?.monster
		const bonus = monster ? monsterInitiative(monster) : 0
		const advantage = hasInitiativeAdvantage(monster)
		if (item.kind === 'join') {
			const names = group.members.filter((member) => item.memberIds.includes(member.id)).map((member) => member.name)
			return { item, label: names.join(', '), bonus, advantage, joins: combat.order.find((entry) => entryKey(entry) === item.into)?.initiative ?? null }
		}
		const label = item.kind === 'group' ? groupLabel(group) : (group.members.find((member) => member.id === item.memberId)?.name ?? groupName(group))
		return { item, label, bonus, advantage, joins: null }
	})
	const missingStrip = missing.length > 0 && (
		<section className="not-in-init" aria-label="Not in initiative">
			<span className="not-in-init__title">Not in initiative: {missing.map((m) => m.label).join(', ')}</span>
			<ul className="not-in-init__list">
				{missing.map(({ item, label, bonus, advantage, joins }) => (
					<MissingItem key={missingKey(item)} item={item} label={label} bonus={bonus} advantage={advantage} joins={joins} onAdd={(initiative) => update((c) => addToOrder(c, item, initiative, bonus ?? 0))} />
				))}
			</ul>
		</section>
	)

	const list = (
		<ul className="combat__list" aria-label="Turn order">
			{combat.order.map((entry, position) => {
				const isCurrent = position === combat.turn
				const key = entryKey(entry)
				if (entry.kind === 'player') {
					return (
						<li key={key} className={isCurrent ? 'combat-row combat-row--player combat-row--current' : 'combat-row combat-row--player'} aria-label={entry.name} aria-current={isCurrent ? 'true' : undefined}>
							{!mobile && <span />}
							<span className="combat__init">
								{isCurrent && <span className="combat__play">▶</span>}
								{entry.initiative ?? '—'}
							</span>
							<span className="combat__who">
								<span className="combat__name">
									{entry.name}
									<span className="combat__tag">Player</span>
								</span>
							</span>
						</li>
					)
				}
				if (entry.kind === 'npc') {
					const info = npcs.get(entry.npcId)
					return info ? <NpcRow key={key} info={info} initiative={entry.initiative} current={isCurrent} controls={controls} npcControls={npcControls} /> : null
				}
				const ids = entryMemberIds(entry, groups)
				const infos = ids.map((memberId) => members.get(memberId)).filter((info): info is MemberInfo => info !== undefined)
				if (entry.kind === 'member') {
					const info = infos[0]
					return info ? <MemberRow key={key} info={info} initiative={entry.initiative} current={isCurrent} showSubtitle controls={controls} /> : null
				}
				const group = infos[0]?.group
				if (!group) return null
				return (
					<li key={key} className="combat-group" aria-label={`${groupName(group)} group`}>
						<div className={isCurrent ? 'combat-group__head combat-row--current' : 'combat-group__head'} aria-current={isCurrent ? 'true' : undefined}>
							{!mobile && <span />}
							<span className="combat__init">
								{isCurrent && <span className="combat__play">▶</span>}
								{entry.initiative}
							</span>
							<span className="combat-group__title">
								<Picture src={monsterPicture(infos[0]?.monster?.name)} />
								<strong>{groupLabel(group)}</strong>
								{group.summonedBy === undefined && ' · one initiative roll'}
								{infos[0]?.monster && <span className="combat__sub">{mobile ? <SaveBonuses monster={infos[0].monster} short /> : ` · CR ${crLabel(infos[0].monster)}`}</span>}
								{summonedLine(group)}
							</span>
							<button type="button" className="combat-group__select" onClick={() => selectAlive(group)}>
								Select all alive
							</button>
						</div>
						<ul className="combat-group__members">
							{infos.map((info) => (
								<MemberRow key={info.member.id} info={info} initiative={null} current={isCurrent} showSubtitle={false} controls={controls} />
							))}
						</ul>
					</li>
				)
			})}
		</ul>
	)

	const endDialog = confirmEnd && (
		<ConfirmDialog
			title="End encounter?"
			body={`The turn order, HP, conditions and save results are cleared. The encounter itself is kept.${encounter.npcs.length > 0 ? ' NPCs keep the HP and conditions they have now; a Long Rest on their sheet restores HP.' : ''}`}
			safeLabel="Keep fighting"
			destructiveLabel="End encounter"
			onSafe={() => setConfirmEnd(false)}
			onDestructive={() => {
				setConfirmEnd(false)
				if (commit(null)) onEnded()
			}}
		/>
	)
	const next = (
		<button type="button" className="btn--accent combat__next" onClick={goNext}>
			Next turn
		</button>
	)
	const dmNotes = encounter.notes.trim() !== '' && (
		<details className="combat__notes">
			<summary>DM notes</summary>
			<p>{encounter.notes}</p>
		</details>
	)

	if (mobile) {
		const saveSummary = ability === '' ? 'Save: none' : `Save: ${ABILITY_LABEL[ability]}${dcValue !== null ? ` DC ${dcValue}` : ''}`
		return (
			<div className="combat combat--mobile">
				<div className="combat__topbar">
					<button type="button" onClick={onBack}>
						Back
					</button>
					<div className="combat__topbar-title">
						<strong className="combat__title">{encounter.name}</strong>
						<span className="combat__round-line">
							Round {combat.round} · {currentName} turn
						</span>
					</div>
					{next}
				</div>
				{error}
				{dmNotes}
				{reminderStrip}
				{regenerationStrip}
				{missingStrip}
				{list}
				<button type="button" className="combat__end combat__end--mobile" onClick={() => setConfirmEnd(true)}>
					End encounter
				</button>
				{panelOpen && (
					<section className="combat__panel" aria-label="Save settings">
						{saveFields}
						{clearButton}
						<button type="button" onClick={() => setPanelOpen(false)}>
							Done
						</button>
					</section>
				)}
				<div className="combat__bottombar" role="toolbar" aria-label="Selected creatures">
					<div className="combat__bottom-row">
						<span className="combat__count">{selectedIds.length} selected</span>
						<button type="button" className="combat__save-toggle" aria-expanded={panelOpen} onClick={() => setPanelOpen((open) => !open)}>
							{saveSummary}
						</button>
						{roundsInput}
						{conditionSelect}
					</div>
					<div className="combat__bottom-row">
						<input type="number" inputMode="numeric" min={1} aria-label="Amount" className="combat__amount" value={amount} onChange={(event) => setAmount(event.target.value)} />
						{damageButtons}
					</div>
				</div>
				{endDialog}
			</div>
		)
	}

	return (
		<div className="combat">
			<div className="combat__header">
				<button type="button" onClick={onBack}>
					Back
				</button>
				<div className="combat__heading">
					<h2 className="combat__title">{encounter.name}</h2>
					<span className="combat__difficulty">{difficulty}</span>
				</div>
				<div className="combat__round" aria-label="Round">
					<span className="combat__round-label">Round</span>
					<strong className="combat__round-value">{combat.round}</strong>
				</div>
				{next}
				<button type="button" className="combat__end" onClick={() => setConfirmEnd(true)}>
					End encounter
				</button>
			</div>
			{error}
			{dmNotes}
			{reminderStrip}
			{regenerationStrip}
			{missingStrip}
			<div className="combat__body">
				<div className="combat__main">
					<div className="combat__toolbar" role="toolbar" aria-label="Selected creatures">
						<span className="combat__count">{selectedIds.length} selected</span>
						{amountField}
						{saveFields}
						{damageButtons}
						{roundsInput}
						{conditionSelect}
						{clearButton}
					</div>
					<div className="combat__list-card">
						<div className="combat-row combat-row--head" aria-hidden="true">
							<span />
							<span>Init</span>
							<span>Name</span>
							<span>AC</span>
							<span>HP</span>
							<span>Saves</span>
							<span />
						</div>
						{list}
					</div>
				</div>
				{cards.length > 0 && <div className={cards.length > 1 ? 'combat__cards combat__cards--two' : 'combat__cards'}>{cards}</div>}
			</div>
			{endDialog}
		</div>
	)
}
