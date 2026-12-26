import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_AI_MODEL, loadAiSettings } from '../ai/aiSettings'
import { characterSummary } from '../characters/characterSummary'
import { AiSettingsPanel } from '../dm/AiSettingsPanel'
import type { Character } from '../storage/character'
import { changeNpc, createNpc, undoNpcChange, useNpcJob, type CreatedKind } from './npcJob'

const TEXTS = {
	npc: {
		region: 'Create an NPC with AI',
		result: 'NPC from AI',
		describe: 'Describe the NPC',
		create: 'Create NPC',
		hint: 'One sentence is enough, for example “fire mage, level 10”. AI picks the class, spells, gear and notes; the app computes the numbers.',
		noKey: 'Save a Gemini key in AI settings to create an NPC from a description.',
		noLevel: (level: number) => `Level ${level}, guessed by AI. To change it, write for example “level 12” below.`,
	},
	character: {
		region: 'Create a character with AI',
		result: 'Character from AI',
		describe: 'Describe your character',
		create: 'Create character',
		hint: 'One sentence is enough, for example “fire mage, level 5”. The character gets one class. AI picks the species, spells, gear and notes; the app computes the numbers.',
		noKey: 'Save a Gemini key in AI settings to create a character from a description.',
		noLevel: (level: number) => `Level ${level}, because the description names no level. To change it, write for example “level 5” below.`,
	},
} satisfies Record<CreatedKind, unknown>

/** D466, D471: one sentence in, a finished NPC or player character out; the same panel then changes it. */
export function CharacterGenerator({ kind, characters, onOpen }: { kind: CreatedKind; characters: Character[]; onOpen: (id: string) => void }): ReactNode {
	const job = useNpcJob()
	const { result, asked } = job
	const texts = TEXTS[kind]
	/** A run of the other screen only blocks this one's buttons. */
	const { step, error } = job.kind === kind ? job : { step: null, error: null }
	const [settings, setSettings] = useState(() => loadAiSettings())
	const [description, setDescription] = useState('')
	const [request, setRequest] = useState('')
	const resultRef = useRef<HTMLDivElement>(null)
	const npc = result && characters.find((entry) => entry.id === result.id)
	const hasKey = settings.apiKey !== ''
	const busy = job.step !== null

	// The card menu can be a screen below the panel it opens.
	const shownId = useRef(npc?.id)
	useEffect(() => {
		if (npc?.id === shownId.current) return
		shownId.current = npc?.id
		resultRef.current?.scrollIntoView?.({ block: 'nearest' })
	}, [npc?.id])

	const status = (
		<>
			{step && (
				<p className="encounter-difficulty__note" role="status">
					{step}
				</p>
			)}
			{error && (
				<div className="dm__error" role="alert">
					{error.message}
					{error.detail && <p className="encounter-generator__ai-detail">{error.detail}</p>}
				</div>
			)}
		</>
	)

	return (
		<section className="encounter-setup__main npc-generator" aria-label={texts.region}>
			<form
				onSubmit={(event) => {
					event.preventDefault()
					void createNpc(description, settings, kind).then((saved) => saved && setDescription(''))
				}}
			>
				<label className="encounter-generator__vibe">
					{texts.describe}
					<textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} />
				</label>
				<div className="encounter-generator__actions">
					<button type="submit" disabled={!hasKey || busy || description.trim() === ''} aria-describedby={hasKey ? undefined : 'npc-ai-hint'}>
						{step && asked === 'create' ? 'Creating…' : texts.create}
					</button>
				</div>
				<p className="encounter-difficulty__note">{texts.hint}</p>
				{job.step && !step && (
					<p className="encounter-difficulty__note" role="status">
						AI is still working on {kind === 'npc' ? 'a character on the home screen' : 'an NPC'}. Wait until it is done.
					</p>
				)}
				{!hasKey && (
					<p id="npc-ai-hint" className="encounter-difficulty__note">
						{texts.noKey}
					</p>
				)}
			</form>
			{asked === 'create' && status}
			<AiSettingsPanel settings={settings} onChange={setSettings} />
			{npc && (
				<div ref={resultRef} className="npc-generator__result" role="group" aria-label={texts.result}>
					<h3 className="encounter-setup__title">{npc.name}</h3>
					<p>
						{characterSummary(npc)}
						{npc.classes[0]?.subclass && ` (${npc.classes[0].subclass})`}
					</p>
					{result.levelGuessed && <p>{texts.noLevel(npc.classes[0]?.level ?? 1)}</p>}
					{result.magicItems.length > 0 && <p>Magic items: {result.magicItems.join(', ')}</p>}
					{result.replaced.length > 0 && <p className="encounter-difficulty__note">Not possible here, so something else was used: {result.replaced.join('; ')}.</p>}
					{result.textsMissing && <p className="encounter-difficulty__note">AI wrote no usable notes this time.</p>}
					{result.fallbackModel && (
						<p className="encounter-difficulty__note">
							Used {result.fallbackModel} (daily limit of {DEFAULT_AI_MODEL} reached)
						</p>
					)}
					<div className="encounter-generator__actions">
						<button type="button" className="btn--accent" onClick={() => onOpen(npc.id)}>
							Open sheet
						</button>
						{result.previous && (
							<button type="button" disabled={busy} onClick={undoNpcChange}>
								Undo change
							</button>
						)}
					</div>
					<form
						className="encounter-generator__change"
						onSubmit={(event) => {
							event.preventDefault()
							void changeNpc(npc.id, request, settings, kind).then((saved) => saved && setRequest(''))
						}}
					>
						<div className="encounter-setup__fields">
							<label className="encounter-setup__name">
								What to change
								<input type="text" value={request} onChange={(event) => setRequest(event.target.value)} />
							</label>
						</div>
						<div className="encounter-generator__actions">
							<button type="submit" disabled={!hasKey || busy || request.trim() === ''}>
								{step && asked === 'change' ? 'Changing…' : 'Change it'}
							</button>
						</div>
						<p className="encounter-difficulty__note">The rest stays. Hit points and spent uses go back to full.</p>
					</form>
					{asked === 'change' && status}
				</div>
			)}
		</section>
	)
}
