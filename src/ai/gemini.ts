import { DEFAULT_AI_MODEL, FALLBACK_AI_MODEL, type AiSettings } from './aiSettings'
import { aiError, type AiErrorKind, type AiProvider, type AiResult, type ResponseSchema } from './provider'

export const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/'

/** Without it a stalled connection keeps the buttons and the DM notes locked. */
const TIMEOUT_MS = 120_000

const isLimit = (kind: AiErrorKind): boolean => kind === 'limit' || kind === 'minute-limit'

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

const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : [])

/** The free tier has daily and per-minute quotas and both answer 429; only `quotaId` tells them apart. */
function isMinuteLimit(body: unknown): boolean {
	const error = isRecord(body) && isRecord(body.error) ? body.error : {}
	const quotas = list(error.details).flatMap((detail) => list(detail.violations).map((violation) => String(violation.quotaId)))
	return quotas.some((id) => id.includes('PerMinute')) && !quotas.some((id) => id.includes('PerDay'))
}

function errorKind(status: number, body: unknown, text: string): AiErrorKind {
	// 400 also covers an unsupported country and a malformed request, where the key is fine.
	if (status === 400) return /api[ _]key/i.test(text) ? 'invalid-key' : 'refused'
	if (status === 401 || status === 403) return 'invalid-key'
	if (status === 404) return 'model'
	if (status === 429) return isMinuteLimit(body) ? 'minute-limit' : 'limit'
	return 'server'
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
		return { ok: false, error: aiError(errorKind(status, body, text), detail) }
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
			const response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
			return parseGeminiResponse(response.status, await response.text())
		} catch (error) {
			if (error instanceof Error && error.name === 'TimeoutError') return { ok: false, error: aiError('timeout') }
			return { ok: false, error: aiError('network', error instanceof Error ? error.message : String(error)) }
		}
	}
	return {
		async generateJson(prompt, schema) {
			if (settings.apiKey.trim() === '') return { ok: false, error: aiError('no-key') }
			// The browser cannot send such a key at all and its own error reads like a lost connection.
			if (!/^[\x21-\x7e]+$/.test(settings.apiKey.trim())) return { ok: false, error: aiError('invalid-key', 'The key contains a space or a character that no Google key has.') }
			const first = await call(settings.model, prompt, schema)
			// D450: only the default model falls back; a model the user typed is kept.
			if (first.ok || !isLimit(first.error.kind) || settings.model.trim().replace(/^models\//, '') !== DEFAULT_AI_MODEL) return first
			const retry = await call(FALLBACK_AI_MODEL, prompt, schema)
			if (retry.ok) return { ...retry, fallbackModel: FALLBACK_AI_MODEL }
			// The spare model's own trouble would hide why the chosen one did not answer.
			return isLimit(retry.error.kind) ? retry : first
		},
	}
}
