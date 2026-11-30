import { DEFAULT_AI_MODEL, FALLBACK_AI_MODEL, type AiSettings } from './aiSettings'
import { aiError, type AiProvider, type AiResult, type ResponseSchema } from './provider'

export const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/'

export function geminiRequest(settings: AiSettings, prompt: string, schema: ResponseSchema): { url: string; init: RequestInit } {
	const model = settings.model.trim().replace(/^models\//, '')
	return {
		url: `${GEMINI_BASE}${encodeURIComponent(model)}:generateContent`,
		init: {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.apiKey },
			body: JSON.stringify({
				contents: [{ role: 'user', parts: [{ text: prompt }] }],
				generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
			}),
		},
	}
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function apiMessage(body: unknown, text: string): string {
	const error = isRecord(body) && isRecord(body.error) ? body.error : null
	const message = error && typeof error.message === 'string' ? error.message : text
	return message.trim().slice(0, 500)
}

/** Maps the HTTP status and body to the parsed answer or a typed error. */
export function parseGeminiResponse(status: number, text: string): AiResult {
	let body: unknown = null
	try {
		body = JSON.parse(text)
	} catch {
		// A non-JSON body only matters as the error detail.
	}
	if (status !== 200) {
		const detail = apiMessage(body, text) || `HTTP ${status}`
		const kind = status === 400 || status === 401 || status === 403 ? 'invalid-key' : status === 404 ? 'model' : status === 429 ? 'limit' : 'server'
		return { ok: false, error: aiError(kind, detail) }
	}
	const candidate = isRecord(body) && Array.isArray(body.candidates) && isRecord(body.candidates[0]) ? body.candidates[0] : null
	const content = candidate && isRecord(candidate.content) ? candidate.content : null
	const parts = content && Array.isArray(content.parts) ? content.parts : []
	const answer = parts.map((part) => (isRecord(part) && typeof part.text === 'string' ? part.text : '')).join('')
	if (answer === '') {
		const feedback = isRecord(body) && isRecord(body.promptFeedback) ? body.promptFeedback.blockReason : undefined
		const reason = candidate?.finishReason ?? feedback
		return { ok: false, error: aiError('invalid-answer', typeof reason === 'string' ? `No answer (${reason})` : 'No answer') }
	}
	try {
		return { ok: true, value: JSON.parse(answer) }
	} catch {
		return { ok: false, error: aiError('invalid-answer', answer.slice(0, 300)) }
	}
}

export function geminiProvider(settings: AiSettings, fetchImpl: typeof fetch = (...args) => fetch(...args)): AiProvider {
	const call = async (model: string, prompt: string, schema: ResponseSchema): Promise<AiResult> => {
		const { url, init } = geminiRequest({ ...settings, model }, prompt, schema)
		try {
			const response = await fetchImpl(url, init)
			return parseGeminiResponse(response.status, await response.text())
		} catch (error) {
			return { ok: false, error: aiError('network', error instanceof Error ? error.message : String(error)) }
		}
	}
	return {
		async generateJson(prompt, schema) {
			if (settings.apiKey.trim() === '') return { ok: false, error: aiError('no-key') }
			const first = await call(settings.model, prompt, schema)
			// D450: only the default model falls back; a model the user typed is kept.
			if (first.ok || first.error.kind !== 'limit' || settings.model.trim().replace(/^models\//, '') !== DEFAULT_AI_MODEL) return first
			const retry = await call(FALLBACK_AI_MODEL, prompt, schema)
			return retry.ok ? { ...retry, fallbackModel: FALLBACK_AI_MODEL } : retry
		},
	}
}
