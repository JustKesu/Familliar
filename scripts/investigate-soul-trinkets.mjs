// The Phantom rules that make, limit or spend soul trinkets (Tokens of the Departed). Prints to the console only.
// Usage: node scripts/investigate-soul-trinkets.mjs
import { readFileSync } from 'node:fs'

const texts = (node) => (typeof node === 'string' ? [node] : Array.isArray(node) ? node.flatMap(texts) : node && typeof node === 'object' ? Object.entries(node).filter(([key]) => key !== 'name' && key !== 'type').flatMap(([, value]) => texts(value)) : [])
const plain = (text) => text.replace(/\{@\w+ ([^{}|]*)(?:\|[^{}]*)?\}/g, '$1')

for (const file of ['class-features', 'subclass-features', 'optional-features', 'feats', 'spells']) {
	const hits = JSON.parse(readFileSync(`data/${file}.json`, 'utf8')).filter((entry) => texts(entry.entries ?? []).some((text) => /\btrinkets?\b/i.test(plain(text))) || /^(Death's Knell|Life Essence|Spirit Query)$/.test(entry.name))
	console.log(`\n${file}: ${hits.length}`)
	for (const entry of hits) {
		console.log(`  ${entry.name}|${entry.source}|${entry.subclassShortName ?? entry.className ?? ''} ${entry.level ?? ''}`)
		for (const text of texts(entry.entries)) for (const sentence of plain(text).split(/(?<=\.)\s+/)) if (/\btrinkets?\b/i.test(sentence)) console.log(`    ${sentence.slice(0, 260)}`)
	}
}
