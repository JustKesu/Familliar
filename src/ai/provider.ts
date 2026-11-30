export type AiErrorKind = 'no-key' | 'invalid-key' | 'model' | 'limit' | 'network' | 'server' | 'invalid-answer'

export interface AiError {
	kind: AiErrorKind
	message: string
	/** The API's own error text, shown under the message so a failure can be diagnosed. */
	detail?: string
}

/** `fallbackModel`: set when the answer came from another model than the saved one (D450). */
export type AiResult = { ok: true; value: unknown; fallbackModel?: string } | { ok: false; error: AiError }

/** Gemini's OpenAPI subset: upper-case type names, `nullable` instead of a null type. */
export interface ResponseSchema {
	type: 'OBJECT' | 'ARRAY' | 'STRING' | 'INTEGER' | 'NUMBER' | 'BOOLEAN'
	nullable?: boolean
	enum?: string[]
	items?: ResponseSchema
	properties?: Record<string, ResponseSchema>
	required?: string[]
}

/** One call: prompt and schema in, parsed JSON or a typed error out. The caller still validates the JSON. */
export interface AiProvider {
	generateJson(prompt: string, schema: ResponseSchema): Promise<AiResult>
}

const MESSAGES: Record<AiErrorKind, string> = {
	'no-key': 'No AI key is saved. Add one in AI settings.',
	'invalid-key': 'Google rejected the AI key. Check it in AI settings.',
	model: 'This model is not available. Change the model in AI settings.',
	limit: 'The free AI limit is reached. It resets at midnight Pacific time.',
	network: 'Could not reach Google AI. Check the internet connection.',
	server: 'Google AI returned an error. Try again later.',
	'invalid-answer': 'The AI answer could not be read. Try again or fill the form yourself.',
}

export const aiError = (kind: AiErrorKind, detail?: string): AiError => ({ kind, message: MESSAGES[kind], ...(detail ? { detail } : {}) })
