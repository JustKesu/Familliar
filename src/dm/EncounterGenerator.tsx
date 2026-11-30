import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_AI_MODEL, loadAiSettings, removeAiSettings, saveAiSettings, type AiSettings } from '../ai/aiSettings'
import { geminiProvider } from '../ai/gemini'
import { aiError, type AiError } from '../ai/provider'
import { aiFillPrompt, aiFillSchema, validateAiFill, type AiFillLists } from '../encounters/aiFill'
import { difficultyLabel, loadEncounterRules, monsterIndex, partyThresholds } from '../encounters/encounterDifficulty'
import { EncounterStore, type EncounterParty } from '../encounters/encounterStore'
import { partySide, type Combatant, type FightDanger, type FightLength } from '../encounters/fightEstimate'
import { DANGERS, generateEncounter, LENGTHS, limitPool, monsterPool, proposalEncounter, SHAPES, type EncounterShape, type Proposal } from '../encounters/generator'
import { loadCrStatistics } from '../encounters/npcCr'
import { loadScalingTables } from '../encounters/scaleMonster'
import { loadMonsterData, monsterTypes } from '../monsters/monsterData'
import { useMonsterLibrary } from '../monsters/monsterLibrary'
import type { Navigate } from '../navigation/useRoute'
import { MOBILE_QUERY } from '../sheet/useMobileLayout'
import { useLoaded } from './Bestiary'
import { FightEstimateLine, loadSheetCombatant, PartySheetsField, partyFrom, storedCharacters } from './EncounterSetup'

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

type NeedsField = 'size' | 'level' | 'length' | 'danger' | 'shape'

function NeedsYou({ field }: { field: NeedsField }): ReactNode {
	// aria-hidden keeps the badge out of the field's name; the field points at it as its description.
	return (
		<span id={`generator-needs-${field}`} className="encounter-generator__needs" aria-hidden="true">
			Needs you
		</span>
	)
}

function Pills<T extends string>({ label, options, value, onChange, needs }: { label: string; options: T[]; value: T; onChange: (value: T) => void; needs?: NeedsField }): ReactNode {
	return (
		<>
			<h3 className="encounter-setup__heading">
				{label}
				{needs && <> <NeedsYou field={needs} /></>}
			</h3>
			<div className="encounter-generator__pills" role="group" aria-label={label} aria-describedby={needs ? `generator-needs-${needs}` : undefined}>
				{options.map((option) => (
					<button key={option} type="button" className={option === value ? 'pill pill--active' : 'pill'} aria-pressed={option === value} onClick={() => onChange(option)}>
						{option}
					</button>
				))}
			</div>
		</>
	)
}

function AiSettingsPanel({ settings, onChange }: { settings: AiSettings; onChange: (settings: AiSettings) => void }): ReactNode {
	const [key, setKey] = useState(settings.apiKey)
	const [model, setModel] = useState(settings.model)
	const [message, setMessage] = useState<string | null>(null)
	const save = () => {
		const next = { apiKey: key.trim(), model: model.trim() || DEFAULT_AI_MODEL }
		if (!saveAiSettings(next)) {
			setMessage('The browser refused to store the key.')
			return
		}
		setModel(next.model)
		onChange(next)
		setMessage(next.apiKey ? 'Key saved.' : 'Saved without a key.')
	}
	const remove = () => {
		removeAiSettings()
		setKey('')
		setModel(DEFAULT_AI_MODEL)
		onChange({ apiKey: '', model: DEFAULT_AI_MODEL })
		setMessage('Key removed.')
	}
	return (
		<details className="encounter-generator__ai">
			<summary>AI settings</summary>
			<div className="encounter-setup__fields encounter-generator__ai-fields">
				<label>
					Gemini API key
					<input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(event) => setKey(event.target.value)} />
				</label>
				<label>
					Model
					<input type="text" autoComplete="off" spellCheck={false} value={model} onChange={(event) => setModel(event.target.value)} />
				</label>
			</div>
			<div className="encounter-generator__actions">
				<button type="button" onClick={save}>
					Save
				</button>
				<button type="button" onClick={remove} disabled={!settings.apiKey && key === ''}>
					Remove
				</button>
			</div>
			{message && (
				<p className="encounter-difficulty__note" role="status">
					{message}
				</p>
			)}
			<h4 className="encounter-generator__ai-heading">How to get a key</h4>
			<ol className="encounter-generator__ai-steps">
				<li>Open aistudio.google.com and sign in with Google.</li>
				<li>Choose Get API key, then Create API key.</li>
				<li>Paste it here and press Save.</li>
			</ol>
			<p className="encounter-difficulty__note">Free tier: Google may use the data to improve its products; the limits are shown in AI Studio.</p>
		</details>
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
	const [aiSettings, setAiSettings] = useState(() => loadAiSettings())
	const [description, setDescription] = useState('')
	const [filling, setFilling] = useState(false)
	const [fillError, setFillError] = useState<AiError | null>(null)
	const [question, setQuestion] = useState<string | null>(null)
	const [needs, setNeeds] = useState<Set<NeedsField>>(new Set())
	const [filled, setFilled] = useState(false)
	const [preferred, setPreferred] = useState<string[]>([])
	const [dropped, setDropped] = useState<string[]>([])
	const [mainName, setMainName] = useState('')
	const [aiEncounterName, setAiEncounterName] = useState<string | null>(null)
	const [result, setResult] = useState<{
		number: number
		outcome: Proposal | { error: string }
		party: EncounterParty | null
		named: { id: string; name: string }[]
		defaultName: string
		mainName: string | null
		poolNote: string | null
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

	const aiLists = useMemo<AiFillLists | null>(() => {
		if (monsters.status !== 'ready') return null
		return {
			...filters,
			monsters: [
				...monsters.data.monsters.map((monster) => ({ name: monster.name, cr: monster.cr, type: monsterTypes(monster).join('/') })),
				...library.entries.map((entry) => ({ name: entry.name, cr: entry.cr, type: '', base: entry.base.name })),
			],
		}
	}, [monsters, filters, library.entries])

	const clearNeeds = (field: NeedsField) => setNeeds((current) => (current.has(field) ? new Set([...current].filter((f) => f !== field)) : current))

	const fill = async () => {
		if (!aiLists || description.trim() === '') return
		setFilling(true)
		setFillError(null)
		const answer = await geminiProvider(aiSettings).generateJson(aiFillPrompt(description, aiLists), aiFillSchema(aiLists))
		setFilling(false)
		if (!answer.ok) {
			setFillError(answer.error)
			return
		}
		const values = validateAiFill(answer.value, aiLists)
		if (!values) {
			setFillError(aiError('invalid-answer', JSON.stringify(answer.value).slice(0, 300)))
			return
		}
		const missing = new Set<NeedsField>()
		// D448: party sheets already picked win over the AI's party numbers.
		if (sheets.length === 0) {
			if (values.partySize !== null) setSize(String(values.partySize))
			else if (size.trim() === '') missing.add('size')
			if (values.partyLevel !== null) setLevel(String(values.partyLevel))
			else if (level.trim() === '') missing.add('level')
		}
		if (values.length) setLength(values.length)
		else missing.add('length')
		if (values.danger) setDanger(values.danger)
		else missing.add('danger')
		if (values.shape) setShape(values.shape)
		else missing.add('shape')
		setType(values.type ?? '')
		setEnvironment(values.environment ?? '')
		setPreferred(values.preferredMonsters)
		setDropped(values.droppedMonsters)
		setMainName(values.mainGroupName ?? '')
		setAiEncounterName(values.encounterName)
		setQuestion(values.question)
		setNeeds(missing)
		setFilled(true)
	}

	const party = partyFrom({ size, level })
	const estimated = party ? Math.max(0, party.size - sheets.length) : 0
	const toList = () => navigate({ view: 'dm', tab: 'encounters' })
	// Waiting for every sheet keeps the proposal's estimate equal to the one the setup shows after Use this.
	const ready = monsters.status === 'ready' && crStats.status === 'ready' && scaling.status === 'ready' && sheets.every((sheetId) => sheetId in combatants)

	const generate = (skipShown: boolean) => {
		if (!ready || monsters.status !== 'ready' || crStats.status !== 'ready' || scaling.status !== 'ready' || !index) return
		const source = { index, tables: scaling.data }
		const libraryInput = { entries: library.entries, source }
		let pool = monsterPool(monsters.data.monsters, crStats.data, type || null, environment || null, libraryInput)
		let poolNote: string | null = null
		if (preferred.length > 0) {
			// D448: preferred monsters replace the type and environment filters.
			const limited = limitPool(monsterPool(monsters.data.monsters, crStats.data, null, null, libraryInput), preferred)
			if (limited.length > 0) pool = limited
			else poolNote = 'None of the preferred monsters can be used; picked by type and environment instead.'
		}
		const sheetCombatants = sheets.map((sheetId) => combatants[sheetId] ?? null)
		const outcome = generateEncounter({ pool, party: partySide(crStats.data, party, sheetCombatants), shape, length, danger, shown: skipShown ? shown.current : new Set(), random: Math.random, scaling: source })
		if ('key' in outcome) shown.current.add(outcome.key)
		// D: the proposal keeps the inputs it was made for; later edits to the form do not leak into Use this.
		const named = sheets.flatMap((id) => characters.filter((c) => c.id === id).map((c) => ({ id, name: c.name })))
		const defaultName = aiEncounterName ?? `${environment ? `${capitalize(environment)} ` : ''}${shape}`
		setResult((current) => ({ number: (current?.number ?? 0) + 1, outcome, party, named, defaultName, mainName: mainName.trim() || null, poolNote }))
	}

	const proposal = result && 'key' in result.outcome ? result.outcome : null
	const xp = proposal ? proposal.parts.reduce((sum, part) => sum + (part.entry.monster.xp ?? 0) * part.count, 0) : 0
	const thresholds = result && rules.status === 'ready' ? partyThresholds(rules.data, result.party) : null

	const use = () => {
		if (!proposal || !result) return
		try {
			const saved = new EncounterStore().save(null, proposalEncounter(proposal, name ?? result.defaultName, result.party, result.named, result.mainName))
			navigate({ view: 'dm', tab: 'encounters', encounter: { id: saved.id } })
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : String(error))
		}
	}

	const hasKey = aiSettings.apiKey !== ''

	return (
		<div className="encounter-setup encounter-generator">
			<div className="encounter-setup__main encounter-generator__column">
				<div className="encounter-setup__bar">
					<button type="button" onClick={toList}>
						Back
					</button>
					<h2 className="encounter-setup__title">Generate encounter</h2>
				</div>
				{question && <p className="encounter-generator__question">AI asks: {question}</p>}
				<div className="encounter-setup__fields">
					<label>
						<span>
							Players{needs.has('size') && <> <NeedsYou field="size" /></>}
						</span>
						<input
							type="number"
							inputMode="numeric"
							min={1}
							max={20}
							value={size}
							aria-describedby={needs.has('size') ? 'generator-needs-size' : undefined}
							onChange={(event) => {
								setSize(event.target.value)
								clearNeeds('size')
							}}
						/>
					</label>
					<label>
						<span>
							Level{needs.has('level') && <> <NeedsYou field="level" /></>}
						</span>
						<input
							type="number"
							inputMode="numeric"
							min={1}
							max={20}
							value={level}
							aria-describedby={needs.has('level') ? 'generator-needs-level' : undefined}
							onChange={(event) => {
								setLevel(event.target.value)
								clearNeeds('level')
							}}
						/>
					</label>
				</div>
				<PartySheetsField sheets={sheets} characters={characters} onAdd={(character) => setSheets([...sheets, character.id])} onRemove={(sheetId) => setSheets(sheets.filter((s) => s !== sheetId))} allPickedText="Every character is picked." />
				<p className="encounter-difficulty__note">
					{sheets.length} sheet{sheets.length === 1 ? '' : 's'} + {estimated} estimated
				</p>

				<Pills
					label="Length"
					options={LENGTHS}
					value={length}
					onChange={(value) => {
						setLength(value)
						clearNeeds('length')
					}}
					needs={needs.has('length') ? 'length' : undefined}
				/>
				<Pills
					label="Danger"
					options={DANGERS}
					value={danger}
					onChange={(value) => {
						setDanger(value)
						clearNeeds('danger')
					}}
					needs={needs.has('danger') ? 'danger' : undefined}
				/>
				<Pills
					label="Shape"
					options={SHAPES}
					value={shape}
					onChange={(value) => {
						setShape(value)
						clearNeeds('shape')
					}}
					needs={needs.has('shape') ? 'shape' : undefined}
				/>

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
				{filled && (
					<div className="encounter-generator__ai-result">
						<h3 className="encounter-setup__heading">Preferred monsters</h3>
						{preferred.length > 0 ? (
							<ul className="encounter-generator__preferred" aria-label="Preferred monsters">
								{preferred.map((monster) => (
									<li key={monster}>
										{monster}
										<button type="button" className="encounter-generator__remove" aria-label={`Remove ${monster}`} onClick={() => setPreferred(preferred.filter((m) => m !== monster))}>
											×
										</button>
									</li>
								))}
							</ul>
						) : (
							<p className="encounter-difficulty__note">None: monsters are picked by type and environment.</p>
						)}
						{dropped.length > 0 && (
							<p className="encounter-difficulty__note" role="status">
								Not in the bestiary: {dropped.join(', ')}.{preferred.length === 0 ? ' Picked by type and environment instead.' : ''}
							</p>
						)}
						<div className="encounter-setup__fields">
							<label className="encounter-setup__name">
								Main group name
								<input type="text" value={mainName} onChange={(event) => setMainName(event.target.value)} />
							</label>
						</div>
					</div>
				)}
				<label className="encounter-generator__vibe">
					Describe the fight
					<textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} />
				</label>
				<div className="encounter-generator__actions">
					<button type="button" disabled={!hasKey || !aiLists || filling || description.trim() === ''} aria-describedby={hasKey ? undefined : 'generator-ai-hint'} onClick={() => void fill()}>
						{filling ? 'Filling…' : 'Fill from description'}
					</button>
				</div>
				{!hasKey && (
					<p id="generator-ai-hint" className="encounter-difficulty__note">
						Save a Gemini key in AI settings to fill the form from a description.
					</p>
				)}
				{fillError && (
					<div className="dm__error" role="alert">
						{fillError.message}
						{fillError.detail && <p className="encounter-generator__ai-detail">{fillError.detail}</p>}
					</div>
				)}
				<AiSettingsPanel settings={aiSettings} onChange={setAiSettings} />
				<button type="button" className="btn--accent encounter-generator__generate" disabled={!ready} onClick={() => generate(false)}>
					Generate
				</button>
			</div>

			<section ref={proposalRef} className="encounter-setup__main encounter-generator__column" aria-label="Proposal">
				{!result && <p className="dm__status">{ready ? 'Pick the fight and press Generate.' : 'Loading bestiary…'}</p>}
				{result?.poolNote && <p className="encounter-difficulty__note">{result.poolNote}</p>}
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
							{proposal.parts.map((part, partIndex) => (
								<li key={part.entry.library ? `mine:${part.entry.library.id}` : part.entry.base.name + part.entry.base.source}>
									{partIndex === 0 && result!.mainName ? `${result!.mainName} (${part.entry.monster.name})` : part.entry.monster.name}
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
