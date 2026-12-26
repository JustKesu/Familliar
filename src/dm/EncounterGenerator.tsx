import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../app/ConfirmDialog'
import { DEFAULT_AI_MODEL, loadAiSettings, removeAiSettings, saveAiSettings, type AiSettings } from '../ai/aiSettings'
import { geminiProvider } from '../ai/gemini'
import { aiError, type AiError } from '../ai/provider'
import { aiFillPrompt, aiFillSchema, validateAiFill, type AiFillLists } from '../encounters/aiFill'
import { cancelAiNotes, writeAiNotes, type AiNotesContext } from '../encounters/aiNotes'
import { difficultyLabel, loadEncounterRules, monsterIndex, partyThresholds } from '../encounters/encounterDifficulty'
import { EncounterStore, type EncounterParty, type GeneratorSnapshot } from '../encounters/encounterStore'
import { leftOutSheetsNote, partySide, type Combatant, type FightDanger, type FightLength } from '../encounters/fightEstimate'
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

function NeedsYou({ field }: { field: 'size' | 'level' }): ReactNode {
	// aria-hidden keeps the badge out of the field's name; the field points at it as its description.
	return (
		<span id={`generator-needs-${field}`} className="encounter-generator__needs" aria-hidden="true">
			Needs you
		</span>
	)
}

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

/** D452: `encounterId` = reopened from that saved encounter; Use this then replaces its monsters. */
export function EncounterGenerator({ encounterId, navigate }: { encounterId: string | null; navigate: Navigate }): ReactNode {
	const monsters = useLoaded(loadMonsterData)
	const crStats = useLoaded(loadCrStatistics)
	const rules = useLoaded(loadEncounterRules)
	const scaling = useLoaded(loadScalingTables)
	const library = useMonsterLibrary()
	const index = useMemo(() => (monsters.status === 'ready' ? monsterIndex(monsters.data.monsters) : null), [monsters])
	const characters = useMemo(() => storedCharacters().filter((character) => !character.npc), [])
	const [target] = useState(() => (encounterId === null ? undefined : new EncounterStore().get(encounterId)))
	const snap = target?.generator
	const [size, setSize] = useState(snap?.players ?? '')
	const [level, setLevel] = useState(snap?.level ?? '')
	// A deleted sheet would never load and would keep Generate disabled.
	const [sheets, setSheets] = useState<string[]>(() => (snap?.sheets ?? []).filter((id) => characters.some((c) => c.id === id)))
	const [length, setLength] = useState<FightLength>(snap?.length ?? 'Medium')
	const [danger, setDanger] = useState<FightDanger>(snap?.danger ?? 'Someone might drop')
	const [shape, setShape] = useState<EncounterShape>(snap?.shape ?? 'Boss + minions')
	const [type, setType] = useState(snap?.type ?? '')
	const [environment, setEnvironment] = useState(snap?.environment ?? '')
	const [aiSettings, setAiSettings] = useState(() => loadAiSettings())
	const [description, setDescription] = useState(snap?.description ?? '')
	const [filling, setFilling] = useState(false)
	/** Which button asked last; the AI notes show under it. */
	const [asked, setAsked] = useState<'fill' | 'change'>('fill')
	const [fillError, setFillError] = useState<AiError | null>(null)
	const [fallbackModel, setFallbackModel] = useState<string | null>(null)
	const [question, setQuestion] = useState<string | null>(null)
	const [lastAnswer, setLastAnswer] = useState<unknown>(snap?.lastAnswer)
	const [changeText, setChangeText] = useState('')
	const [regenerate, setRegenerate] = useState(false)
	const [filled, setFilled] = useState(snap?.lastAnswer !== undefined)
	const [preferred, setPreferred] = useState<string[]>(snap?.preferred ?? [])
	const [boss, setBoss] = useState<string | null>(snap?.boss ?? null)
	const [dropped, setDropped] = useState<string[]>([])
	const [mainName, setMainName] = useState(snap?.mainName ?? '')
	const [confirmReplace, setConfirmReplace] = useState(false)
	const [aiEncounterName, setAiEncounterName] = useState<string | null>(null)
	const [result, setResult] = useState<{
		number: number
		outcome: Proposal | { error: string }
		party: EncounterParty | null
		named: { id: string; name: string }[]
		defaultName: string
		mainName: string | null
		poolNote: string | null
		sheetNote: string | null
		context: AiNotesContext
		snapshot: GeneratorSnapshot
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
				...monsters.data.monsters.map((monster) => ({ name: monster.name, cr: monster.cr })),
				...library.entries.map((entry) => ({ name: entry.name, cr: entry.cr, mine: true })),
			],
		}
	}, [monsters, filters, library.entries])

	/** Fill from description; with a request, "Change it" (D450). */
	const ask = async (request?: string) => {
		if (!aiLists) return
		setFilling(true)
		setAsked(request === undefined ? 'fill' : 'change')
		setFillError(null)
		setFallbackModel(null)
		setQuestion(null)
		const form = { players: size.trim(), level: level.trim(), sheets: sheets.length, length, danger, shape, type, environment, mainGroupName: mainName.trim() }
		const prompt = aiFillPrompt(description, aiLists, form, request === undefined ? undefined : { previous: lastAnswer, request })
		const answer = await geminiProvider(aiSettings).generateJson(prompt, aiFillSchema(aiLists))
		setFilling(false)
		if (!answer.ok) {
			setFillError(answer.error)
			return
		}
		setFallbackModel(answer.fallbackModel ?? null)
		setLastAnswer(answer.value)
		const values = validateAiFill(answer.value, aiLists)
		if (!values) {
			setFillError(aiError('invalid-answer', JSON.stringify(answer.value).slice(0, 300)))
			return
		}
		// D448: party sheets already picked win over the AI's party numbers.
		if (sheets.length === 0) {
			if (values.partySize !== null) setSize(String(values.partySize))
			if (values.partyLevel !== null) setLevel(String(values.partyLevel))
		}
		// D450: null keeps what the form has.
		if (values.length) setLength(values.length)
		if (values.danger) setDanger(values.danger)
		if (values.shape) setShape(values.shape)
		if (values.type !== null) setType(values.type)
		if (values.environment !== null) setEnvironment(values.environment)
		setPreferred(values.preferredMonsters)
		setBoss(values.boss)
		setDropped(values.droppedMonsters)
		if (values.mainGroupName) setMainName(values.mainGroupName)
		setAiEncounterName((current) => values.encounterName ?? (request === undefined ? null : current))
		setQuestion(values.question)
		setFilled(true)
		if (request !== undefined) {
			setChangeText('')
			setRegenerate(true)
		}
	}

	const party = partyFrom({ size, level })
	const estimated = party ? Math.max(0, party.size - sheets.length) : 0
	const toList = () => navigate(encounterId === null ? { view: 'dm', tab: 'encounters' } : { view: 'dm', tab: 'encounters', encounter: { id: encounterId } })
	// Waiting for every sheet keeps the proposal's estimate equal to the one the setup shows after Use this.
	const ready = monsters.status === 'ready' && crStats.status === 'ready' && scaling.status === 'ready' && sheets.every((sheetId) => sheetId in combatants)

	const failed = [monsters, crStats, scaling].find((state) => state.status === 'error')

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
		const leftOut = sheetCombatants.filter((combatant) => combatant === null).length
		const outcome = generateEncounter({ pool, party: partySide(crStats.data, party, sheetCombatants), shape, length, danger, boss: boss && preferred.includes(boss) ? boss : null, shown: skipShown ? shown.current : new Set(), random: Math.random, scaling: source })
		if ('key' in outcome) shown.current.add(outcome.key)
		// D: the proposal keeps the inputs it was made for; later edits to the form do not leak into Use this.
		const named = sheets.flatMap((id) => characters.filter((c) => c.id === id).map((c) => ({ id, name: c.name })))
		const defaultName = aiEncounterName ?? `${environment ? `${capitalize(environment)} ` : ''}${shape}`
		const snapshot: GeneratorSnapshot = { description, players: size, level, sheets, length, danger, shape, type, environment, preferred, boss, mainName, lastAnswer }
		setResult((current) => ({ number: (current?.number ?? 0) + 1, outcome, party, named, defaultName, mainName: mainName.trim() || null, poolNote, sheetNote: leftOut > 0 ? leftOutSheetsNote(leftOut) : null, context: { description, environment }, snapshot }))
	}

	// "Change it" generates once, in the render that already holds the changed form.
	useEffect(() => {
		if (!regenerate || !ready) return
		setRegenerate(false)
		generate(false)
	}, [regenerate, ready])

	const proposal = result && 'key' in result.outcome ? result.outcome : null
	const xp = proposal ? proposal.parts.reduce((sum, part) => sum + (part.entry.monster.xp ?? 0) * part.count, 0) : 0
	const thresholds = result && rules.status === 'ready' ? partyThresholds(rules.data, result.party) : null

	const hasKey = aiSettings.apiKey !== ''

	const use = () => {
		if (!proposal || !result) return
		try {
			const store = new EncounterStore()
			const input = { ...proposalEncounter(proposal, name ?? result.defaultName, result.party, result.named, result.mainName), generator: result.snapshot }
			let saved
			if (encounterId === null) saved = store.save(null, input)
			else {
				// D452: read again at confirm time, so an edit made in another tab is not overwritten wholesale.
				const current = store.get(encounterId)
				if (!current) throw new Error('The encounter no longer exists.')
				if (current.combat) throw new Error('End the fight first.')
				// D464: characters of the replaced fight leave the players; names typed by hand stay.
				const left = characters.filter((c) => current.partySheets?.includes(c.id)).map((c) => c.name)
				saved = store.save(encounterId, {
					...input,
					name: current.name,
					players: [...new Set([...current.players.filter((player) => !left.includes(player)), ...input.players])],
					npcs: current.npcs,
					notes: hasKey ? '' : current.notes,
				})
			}
			if (hasKey) void writeAiNotes(saved.id, result.context, aiSettings)
			else cancelAiNotes(saved.id)
			navigate({ view: 'dm', tab: 'encounters', encounter: { id: saved.id } })
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : String(error))
		}
	}

	if (encounterId !== null && !target) {
		return (
			<div className="encounter-setup__missing">
				<p className="dm__error" role="alert">
					This encounter was not found.
				</p>
				<button type="button" onClick={() => navigate({ view: 'dm', tab: 'encounters' })}>
					Back
				</button>
			</div>
		)
	}
	// D450: only what the generator needs, and only while it is empty.
	const needsParty = filled && sheets.length === 0
	const needsSize = needsParty && size.trim() === ''
	const needsLevel = needsParty && level.trim() === ''
	const aiNotes = (
		<>
			{fallbackModel && (
				<p className="encounter-difficulty__note" role="status">
					Used {fallbackModel} (daily limit of {DEFAULT_AI_MODEL} reached)
				</p>
			)}
			{fillError && (
				<div className="dm__error" role="alert">
					{fillError.message}
					{fillError.detail && <p className="encounter-generator__ai-detail">{fillError.detail}</p>}
				</div>
			)}
			{question && <p className="encounter-generator__question">AI asks: {question}</p>}
		</>
	)

	return (
		<div className="encounter-setup encounter-generator">
			<div className="encounter-setup__main encounter-generator__column">
				<div className="encounter-setup__bar">
					<button type="button" onClick={toList}>
						Back
					</button>
					<h2 className="encounter-setup__title">Generate encounter</h2>
				</div>
				{target && <p className="encounter-difficulty__note">For encounter: {target.name}</p>}
				<label className="encounter-generator__vibe">
					Describe the fight
					<textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} />
				</label>
				<div className="encounter-generator__actions">
					<button type="button" disabled={!hasKey || !aiLists || filling || description.trim() === ''} aria-describedby={hasKey ? undefined : 'generator-ai-hint'} onClick={() => void ask()}>
						{filling && asked === 'fill' ? 'Filling…' : 'Fill from description'}
					</button>
				</div>
				<p className="encounter-difficulty__note">Fill sets the form from your description. Check it, then press Generate.</p>
				{!hasKey && (
					<p id="generator-ai-hint" className="encounter-difficulty__note">
						Save a Gemini key in AI settings to fill the form from a description.
					</p>
				)}
				{asked === 'fill' && aiNotes}
				{lastAnswer !== undefined && (
					<details className="encounter-generator__answer">
						<summary>Show AI answer</summary>
						<pre tabIndex={0} aria-label="AI answer">
							{JSON.stringify(lastAnswer, null, 2)}
						</pre>
					</details>
				)}
				<div className="encounter-setup__fields">
					<label>
						<span>
							Players{needsSize && <> <NeedsYou field="size" /></>}
						</span>
						<input
							type="number"
							inputMode="numeric"
							min={1}
							max={20}
							value={size}
							aria-describedby={needsSize ? 'generator-needs-size' : undefined}
							onChange={(event) => setSize(event.target.value)}
						/>
					</label>
					<label>
						<span>
							Level{needsLevel && <> <NeedsYou field="level" /></>}
						</span>
						<input
							type="number"
							inputMode="numeric"
							min={1}
							max={20}
							value={level}
							aria-describedby={needsLevel ? 'generator-needs-level' : undefined}
							onChange={(event) => setLevel(event.target.value)}
						/>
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
				<AiSettingsPanel settings={aiSettings} onChange={setAiSettings} />
				<button type="button" className="btn--accent encounter-generator__generate" disabled={!ready} onClick={() => generate(false)}>
					Generate
				</button>
			</div>

			<section ref={proposalRef} className="encounter-setup__main encounter-generator__column" aria-label="Proposal">
				{failed?.status === 'error' && (
					<div className="dm__error" role="alert">
						<strong>The bestiary could not be loaded.</strong> {failed.message}
					</div>
				)}
				{!result && !failed && <p className="dm__status">{ready ? 'Pick the fight and press Generate.' : 'Loading bestiary…'}</p>}
				{result?.poolNote && <p className="encounter-difficulty__note">{result.poolNote}</p>}
				{result?.sheetNote && <p className="encounter-difficulty__note">{result.sheetNote}</p>}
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
						{!target && (
							<div className="encounter-setup__fields">
								<label className="encounter-setup__name">
									Encounter name
									<input type="text" value={name ?? result!.defaultName}onChange={(event) => setName(event.target.value)} />
								</label>
							</div>
						)}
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
							<button type="button" className="btn--accent" onClick={target ? () => setConfirmReplace(true) : use}>
								Use this
							</button>
						)}
						<button type="button" disabled={!ready} onClick={() => generate(true)}>
							Try another
						</button>
					</div>
				)}
				{result && hasKey && (
					<form
						className="encounter-generator__change"
						onSubmit={(event) => {
							event.preventDefault()
							void ask(changeText)
						}}
					>
						<div className="encounter-setup__fields">
							<label className="encounter-setup__name">
								What to change
								<input type="text" value={changeText} onChange={(event) => setChangeText(event.target.value)} />
							</label>
						</div>
						<div className="encounter-generator__actions">
							<button type="submit" disabled={!ready || !aiLists || filling || changeText.trim() === ''}>
								{filling && asked === 'change' ? 'Changing…' : 'Change it'}
							</button>
						</div>
						{asked === 'change' && aiNotes}
					</form>
				)}
			</section>
			{confirmReplace && target && (
				<ConfirmDialog
					title={`Replace the monsters of ${target.name}?`}
					body={hasKey ? 'DM notes will be rewritten.' : 'DM notes stay as they are.'}
					safeLabel="Cancel"
					destructiveLabel="Replace"
					onSafe={() => setConfirmReplace(false)}
					onDestructive={() => {
						setConfirmReplace(false)
						use()
					}}
				/>
			)}
		</div>
	)
}
