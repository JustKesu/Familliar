import { useState, type ReactNode } from 'react'
import { DEFAULT_AI_MODEL, removeAiSettings, saveAiSettings, type AiSettings } from '../ai/aiSettings'

export function AiSettingsPanel({ settings, onChange }: { settings: AiSettings; onChange: (settings: AiSettings) => void }): ReactNode {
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
