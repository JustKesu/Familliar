import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_AI_MODEL, loadAiSettings } from '../ai/aiSettings'
import { characterSummary } from '../characters/characterSummary'
import { changeNpc, createNpc, undoNpcChange, useNpcJob } from '../npcGen/npcJob'
import type { Character } from '../storage/character'
import { AiSettingsPanel } from './AiSettingsPanel'

/** D466: one sentence in, a finished NPC out; the same panel then changes it. */
export function NpcGenerator({ npcs, onOpen }: { npcs: Character[]; onOpen: (id: string) => void }): ReactNode {
	const { step, asked, error, result } = useNpcJob()
	const [settings, setSettings] = useState(() => loadAiSettings())
	const [description, setDescription] = useState('')
	const [request, setRequest] = useState('')
	const resultRef = useRef<HTMLDivElement>(null)
	const npc = result && npcs.find((entry) => entry.id === result.id)
	const hasKey = settings.apiKey !== ''
	const busy = step !== null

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
		<section className="encounter-setup__main npc-generator" aria-label="Create an NPC with AI">
			<form
				onSubmit={(event) => {
					event.preventDefault()
					void createNpc(description, settings).then((saved) => saved && setDescription(''))
				}}
			>
				<label className="encounter-generator__vibe">
					Describe the NPC
					<textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} />
				</label>
				<div className="encounter-generator__actions">
					<button type="submit" disabled={!hasKey || busy || description.trim() === ''} aria-describedby={hasKey ? undefined : 'npc-ai-hint'}>
						{busy && asked === 'create' ? 'Creating…' : 'Create NPC'}
					</button>
				</div>
				<p className="encounter-difficulty__note">One sentence is enough, for example “fire mage, level 10”. AI picks the class, spells, gear and notes; the app computes the numbers.</p>
				{!hasKey && (
					<p id="npc-ai-hint" className="encounter-difficulty__note">
						Save a Gemini key in AI settings to create an NPC from a description.
					</p>
				)}
			</form>
			{asked === 'create' && status}
			<AiSettingsPanel settings={settings} onChange={setSettings} />
			{npc && (
				<div ref={resultRef} className="npc-generator__result" role="group" aria-label="NPC from AI">
					<h3 className="encounter-setup__title">{npc.name}</h3>
					<p>
						{characterSummary(npc)}
						{npc.classes[0]?.subclass && ` (${npc.classes[0].subclass})`}
					</p>
					{result.levelGuessed && <p>Level {npc.classes[0]?.level}, guessed by AI. To change it, write for example “level 12” below.</p>}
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
							void changeNpc(npc.id, request, settings).then((saved) => saved && setRequest(''))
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
								{busy && asked === 'change' ? 'Changing…' : 'Change it'}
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
