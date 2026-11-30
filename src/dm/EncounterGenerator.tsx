import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { difficultyLabel, loadEncounterRules, monsterIndex, partyThresholds } from '../encounters/encounterDifficulty'
import { EncounterStore, type EncounterParty } from '../encounters/encounterStore'
import { partySide, type Combatant, type FightDanger, type FightLength } from '../encounters/fightEstimate'
import { DANGERS, generateEncounter, LENGTHS, monsterPool, proposalEncounter, SHAPES, type EncounterShape, type Proposal } from '../encounters/generator'
import { loadCrStatistics } from '../encounters/npcCr'
import { loadScalingTables } from '../encounters/scaleMonster'
import { loadMonsterData, monsterTypes } from '../monsters/monsterData'
import { useMonsterLibrary } from '../monsters/monsterLibrary'
import type { Navigate } from '../navigation/useRoute'
import { MOBILE_QUERY } from '../sheet/useMobileLayout'
import { useLoaded } from './Bestiary'
import { FightEstimateLine, loadSheetCombatant, PartySheetsField, partyFrom, storedCharacters } from './EncounterSetup'

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

function Pills<T extends string>({ label, options, value, onChange }: { label: string; options: T[]; value: T; onChange: (value: T) => void }): ReactNode {
	return (
		<>
			<h3 className="encounter-setup__heading">{label}</h3>
			<div className="encounter-generator__pills" role="group" aria-label={label}>
				{options.map((option) => (
					<button key={option} type="button" className={option === value ? 'pill pill--active' : 'pill'} aria-pressed={option === value} onClick={() => onChange(option)}>
						{option}
					</button>
				))}
			</div>
		</>
	)
}

export function EncounterGenerator({ navigate }: { navigate: Navigate }): ReactNode {
	const monsters = useLoaded(loadMonsterData)
	const crStats = useLoaded(loadCrStatistics)
	const rules = useLoaded(loadEncounterRules)
	const scaling = useLoaded(loadScalingTables)
	const library = useMonsterLibrary()
	const index = useMemo(() => (monsters.status === 'ready' ? monsterIndex(monsters.data.monsters) : null), [monsters])
	const characters = useMemo(() => storedCharacters().filter((character) => !character.npc), [])
	const [size, setSize] = useState('')
	const [level, setLevel] = useState('')
	const [sheets, setSheets] = useState<string[]>([])
	const [length, setLength] = useState<FightLength>('Medium')
	const [danger, setDanger] = useState<FightDanger>('Someone might drop')
	const [shape, setShape] = useState<EncounterShape>('Boss + minions')
	const [type, setType] = useState('')
	const [environment, setEnvironment] = useState('')
	const [result, setResult] = useState<{
		number: number
		outcome: Proposal | { error: string }
		party: EncounterParty | null
		named: { id: string; name: string }[]
		defaultName: string
	} | null>(null)
	const [name, setName] = useState<string | null>(null)
	const [saveError, setSaveError] = useState<string | null>(null)
	const shown = useRef(new Set<string>())
	const proposalRef = useRef<HTMLElement>(null)
	// One column on a phone: the proposal sits below the form, out of sight after Generate.
	useEffect(() => {
		if (!result || !window.matchMedia?.(MOBILE_QUERY).matches) return
		proposalRef.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
	}, [result])
	const [combatants, setCombatants] = useState<Record<string, Combatant | null>>({})
	useEffect(() => {
		for (const sheetId of sheets) {
			const character = characters.find((c) => c.id === sheetId)
			if (character) void loadSheetCombatant(character).then((combatant) => setCombatants((current) => (sheetId in current ? current : { ...current, [sheetId]: combatant })))
		}
	}, [sheets, characters])

	const filters = useMemo(() => {
		if (monsters.status !== 'ready') return { types: [], environments: [] }
		const list = monsters.data.monsters
		return {
			types: [...new Set(list.flatMap(monsterTypes))].sort(),
			environments: [...new Set(list.flatMap((m) => m.environment ?? []))].filter((env) => env !== 'any').sort(),
		}
	}, [monsters])

	const party = partyFrom({ size, level })
	const estimated = party ? Math.max(0, party.size - sheets.length) : 0
	const toList = () => navigate({ view: 'dm', tab: 'encounters' })
	// Waiting for every sheet keeps the proposal's estimate equal to the one the setup shows after Use this.
	const ready = monsters.status === 'ready' && crStats.status === 'ready' && scaling.status === 'ready' && sheets.every((sheetId) => sheetId in combatants)

	const generate = (skipShown: boolean) => {
		if (!ready || monsters.status !== 'ready' || crStats.status !== 'ready' || scaling.status !== 'ready' || !index) return
		const source = { index, tables: scaling.data }
		const pool = monsterPool(monsters.data.monsters, crStats.data, type || null, environment || null, { entries: library.entries, source })
		const sheetCombatants = sheets.map((sheetId) => combatants[sheetId] ?? null)
		const outcome = generateEncounter({ pool, party: partySide(crStats.data, party, sheetCombatants), shape, length, danger, shown: skipShown ? shown.current : new Set(), random: Math.random, scaling: source })
		if ('key' in outcome) shown.current.add(outcome.key)
		// D: the proposal keeps the inputs it was made for; later edits to the form do not leak into Use this.
		const named = sheets.flatMap((id) => characters.filter((c) => c.id === id).map((c) => ({ id, name: c.name })))
		const defaultName = `${environment ? `${capitalize(environment)} ` : ''}${shape}`
		setResult((current) => ({ number: (current?.number ?? 0) + 1, outcome, party, named, defaultName }))
	}

	const proposal = result && 'key' in result.outcome ? result.outcome : null
	const xp = proposal ? proposal.parts.reduce((sum, part) => sum + (part.entry.monster.xp ?? 0) * part.count, 0) : 0
	const thresholds = result && rules.status === 'ready' ? partyThresholds(rules.data, result.party) : null

	const use = () => {
		if (!proposal || !result) return
		try {
			const saved = new EncounterStore().save(null, proposalEncounter(proposal, name ?? result.defaultName, result.party, result.named))
			navigate({ view: 'dm', tab: 'encounters', encounter: { id: saved.id } })
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : String(error))
		}
	}

	return (
		<div className="encounter-setup encounter-generator">
			<div className="encounter-setup__main encounter-generator__column">
				<div className="encounter-setup__bar">
					<button type="button" onClick={toList}>
						Back
					</button>
					<h2 className="encounter-setup__title">Generate encounter</h2>
				</div>
				<div className="encounter-setup__fields">
					<label>
						Players
						<input type="number" inputMode="numeric" min={1} max={20} value={size} onChange={(event) => setSize(event.target.value)} />
					</label>
					<label>
						Level
						<input type="number" inputMode="numeric" min={1} max={20} value={level} onChange={(event) => setLevel(event.target.value)} />
					</label>
				</div>
				<PartySheetsField sheets={sheets} characters={characters} onAdd={(character) => setSheets([...sheets, character.id])} onRemove={(sheetId) => setSheets(sheets.filter((s) => s !== sheetId))} allPickedText="Every character is picked." />
				<p className="encounter-difficulty__note">
					{sheets.length} sheet{sheets.length === 1 ? '' : 's'} + {estimated} estimated
				</p>

				<Pills label="Length" options={LENGTHS} value={length} onChange={setLength} />
				<Pills label="Danger" options={DANGERS} value={danger} onChange={setDanger} />
				<Pills label="Shape" options={SHAPES} value={shape} onChange={setShape} />

				<div className="encounter-setup__fields encounter-generator__filters">
					<label>
						Type
						<select value={type} onChange={(event) => setType(event.target.value)}>
							<option value="">Any</option>
							{filters.types.map((value) => (
								<option key={value} value={value}>
									{capitalize(value)}
								</option>
							))}
						</select>
					</label>
					<label>
						Environment
						<select value={environment} onChange={(event) => setEnvironment(event.target.value)}>
							<option value="">Any</option>
							{filters.environments.map((value) => (
								<option key={value} value={value}>
									{capitalize(value)}
								</option>
							))}
						</select>
					</label>
				</div>
				<label className="encounter-generator__vibe">
					Vibe (later, needs an AI key)
					<textarea disabled rows={2} />
				</label>
				<button type="button" className="btn--accent encounter-generator__generate" disabled={!ready} onClick={() => generate(false)}>
					Generate
				</button>
			</div>

			<section ref={proposalRef} className="encounter-setup__main encounter-generator__column" aria-label="Proposal">
				{!result && <p className="dm__status">{ready ? 'Pick the fight and press Generate.' : 'Loading bestiary…'}</p>}
				{result && 'error' in result.outcome && (
					<p className="dm__error" role="alert">
						{result.outcome.error}
					</p>
				)}
				{proposal && (
					<>
						<h3 className="encounter-setup__title">Proposal {result!.number}</h3>
						{!proposal.exact && <p className="encounter-difficulty__note">Closest match found</p>}
						<FightEstimateLine result={{ estimate: proposal.estimate, notes: [] }} />
						<p className="encounter-setup__total">{thresholds ? `${xp} XP · ${difficultyLabel(xp, thresholds)}` : `${xp} XP`}</p>
						<ul className="encounter-generator__rows" aria-label="Proposed monsters">
							{proposal.parts.map((part) => (
								<li key={part.entry.library ? `mine:${part.entry.library.id}` : part.entry.base.name + part.entry.base.source}>
									{part.entry.monster.name}
									{part.entry.library && (
										<>
											{' '}
											<span className="bestiary__badge">Mine</span>
										</>
									)}{' '}
									× {part.count} · CR {part.entry.monster.cr}
									{part.scaledFrom !== undefined && ` (scaled from ${part.scaledFrom})`}
								</li>
							))}
						</ul>
						<div className="encounter-setup__fields">
							<label className="encounter-setup__name">
								Encounter name
								<input type="text" value={name ?? result!.defaultName}onChange={(event) => setName(event.target.value)} />
							</label>
						</div>
						{saveError && (
							<div className="dm__error" role="alert">
								{saveError}
							</div>
						)}
					</>
				)}
				{result && (
					<div className="encounter-generator__actions">
						{proposal && (
							<button type="button" className="btn--accent" onClick={use}>
								Use this
							</button>
						)}
						<button type="button" disabled={!ready} onClick={() => generate(true)}>
							Try another
						</button>
					</div>
				)}
			</section>
		</div>
	)
}
