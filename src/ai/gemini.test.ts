import { describe, expect, it } from 'vitest'
import { AI_SETTINGS_KEY, DEFAULT_AI_MODEL, FALLBACK_AI_MODEL, loadAiSettings, removeAiSettings, saveAiSettings } from './aiSettings'
import { geminiProvider, geminiRequest, parseGeminiResponse } from './gemini'
import type { ResponseSchema } from './provider'

const SCHEMA: ResponseSchema = { type: 'OBJECT', properties: { a: { type: 'STRING', nullable: true } }, required: ['a'] }
const ok = (text: string) => JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] })
const apiError = (code: number, message: string) => JSON.stringify({ error: { code, message, status: 'X' } })

describe('geminiRequest', () => {
	it('posts to generateContent of the model with the key header, JSON mime type and the schema', () => {
		const { url, init } = geminiRequest({ apiKey: 'k-123', model: ' models/gemini-x ' }, 'Ahoj, příšero', SCHEMA)
		expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent')
		expect(init.method).toBe('POST')
		expect(init.headers).toEqual({ 'Content-Type': 'application/json', 'x-goog-api-key': 'k-123' })
		expect(JSON.parse(init.body as string)).toEqual({
			contents: [{ role: 'user', parts: [{ text: 'Ahoj, příšero' }] }],
			generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA },
		})
		expect(url).not.toContain('k-123')
	})
})

describe('parseGeminiResponse', () => {
	it('parses the JSON text of the first candidate', () => {
		expect(parseGeminiResponse(200, ok('{"a":"b"}'))).toEqual({ ok: true, value: { a: 'b' } })
	})

	it('maps statuses to typed errors and keeps the API text as detail', () => {
		const cases: [number, string][] = [
			[400, 'invalid-key'],
			[403, 'invalid-key'],
			[404, 'model'],
			[429, 'limit'],
			[500, 'server'],
		]
		for (const [status, kind] of cases) {
			const result = parseGeminiResponse(status, apiError(status, `msg ${status}`))
			expect(result).toMatchObject({ ok: false, error: { kind, detail: `msg ${status}` } })
		}
		expect(parseGeminiResponse(429, apiError(429, 'quota'))).toMatchObject({ error: { message: 'The free AI limit is reached. It resets at midnight Pacific time.' } })
		expect(parseGeminiResponse(502, 'Bad gateway')).toMatchObject({ error: { kind: 'server', detail: 'Bad gateway' } })
	})

	it('reports an empty or non-JSON answer as invalid', () => {
		expect(parseGeminiResponse(200, ok('not json'))).toMatchObject({ ok: false, error: { kind: 'invalid-answer', detail: 'not json' } })
		expect(parseGeminiResponse(200, JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }))).toMatchObject({ ok: false, error: { kind: 'invalid-answer', detail: 'No answer (SAFETY)' } })
	})
})

describe('geminiProvider', () => {
	it('returns no-key without calling fetch and network on a thrown fetch', async () => {
		let calls = 0
		const counting = (async () => {
			calls++
			throw new TypeError('Failed to fetch')
		}) as typeof fetch
		expect(await geminiProvider({ apiKey: ' ', model: 'm' }, counting).generateJson('p', SCHEMA)).toMatchObject({ ok: false, error: { kind: 'no-key' } })
		expect(calls).toBe(0)
		expect(await geminiProvider({ apiKey: 'k', model: 'm' }, counting).generateJson('p', SCHEMA)).toMatchObject({ ok: false, error: { kind: 'network', detail: 'Failed to fetch' } })
	})
})

describe('geminiProvider fallback', () => {
	const urls: string[] = []
	const limitedOn = (limited: string) =>
		(async (url: string) => {
			urls.push(url)
			return url.includes(`/${limited}:`) ? new Response(apiError(429, 'quota'), { status: 429 }) : new Response(ok('{}'))
		}) as unknown as typeof fetch

	it('retries a limited default model once with the lite model', async () => {
		urls.length = 0
		const result = await geminiProvider({ apiKey: 'k', model: DEFAULT_AI_MODEL }, limitedOn(DEFAULT_AI_MODEL)).generateJson('p', SCHEMA)
		expect(result).toEqual({ ok: true, value: {}, fallbackModel: FALLBACK_AI_MODEL })
		expect(urls).toHaveLength(2)
	})

	it('keeps a model the user typed', async () => {
		urls.length = 0
		const result = await geminiProvider({ apiKey: 'k', model: 'gemini-x' }, limitedOn('gemini-x')).generateJson('p', SCHEMA)
		expect(result).toMatchObject({ ok: false, error: { kind: 'limit' } })
		expect(urls).toHaveLength(1)
	})
})

class MemoryStorage {
	data = new Map<string, string>()
	getItem = (key: string) => this.data.get(key) ?? null
	setItem = (key: string, value: string) => void this.data.set(key, value)
	removeItem = (key: string) => void this.data.delete(key)
}

describe('aiSettings', () => {
	it('defaults, round-trips under familliar:ai, survives corrupt data and removes', () => {
		const storage = new MemoryStorage()
		expect(loadAiSettings(storage)).toEqual({ apiKey: '', model: DEFAULT_AI_MODEL })
		expect(DEFAULT_AI_MODEL).toBe('gemini-3.5-flash')
		expect(saveAiSettings({ apiKey: ' k ', model: '' }, storage)).toBe(true)
		expect(JSON.parse(storage.data.get(AI_SETTINGS_KEY)!)).toEqual({ apiKey: 'k', model: DEFAULT_AI_MODEL })
		storage.data.set(AI_SETTINGS_KEY, '{oops')
		expect(loadAiSettings(storage)).toEqual({ apiKey: '', model: DEFAULT_AI_MODEL })
		removeAiSettings(storage)
		expect(storage.data.has(AI_SETTINGS_KEY)).toBe(false)
		expect(loadAiSettings(null)).toEqual({ apiKey: '', model: DEFAULT_AI_MODEL })
	})
})
