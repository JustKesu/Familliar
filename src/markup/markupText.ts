import { parseMarkup } from './parseMarkup'
import { resolveTag } from './tags'

/** What <Markup> would show, as a plain string, for text that is joined into a longer line before it is drawn. */
export function markupText(text: string): string {
	return parseMarkup(text)
		.map((node) => (node.kind === 'text' ? node.text : markupText(resolveTag(node).display)))
		.join('')
}
