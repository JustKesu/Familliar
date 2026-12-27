// D521: which items name Advantage or Disadvantage on a check, Initiative, attack or save, in a few words each.
// Usage: node scripts/investigate-item-advantages.mjs [advantage|disadvantage]
import { readFileSync } from 'node:fs'

const wanted = process.argv[2] === 'disadvantage' ? /\bdisadvantage\b/i : /\badvantage\b/i
const items = JSON.parse(readFileSync('data/items.json', 'utf8'))
const templates = JSON.parse(readFileSync('data/item-entries.json', 'utf8'))

function plain(item) {
	let text = JSON.stringify(item.entries ?? []).replace(/\{#itemEntry ([^|}]+)[^}]*\}/g, (_, name) => JSON.stringify(templates.find((entry) => entry.name === name)?.entriesTemplate ?? ''))
	for (let previous = ''; previous !== text; ) {
		previous = text
		text = text.replace(/\{@\w+ ([^{}|]*)(?:\|[^{}]*)?\}/g, '$1')
	}
	return text.replace(/\\?"/g, ' ').replace(/\s+/g, ' ')
}

const groups = new Map()
for (const item of items) {
	const text = plain(item)
	for (const hit of text.matchAll(new RegExp(wanted, 'gi'))) {
		const tail = text.slice(hit.index, hit.index + 110)
		if (process.argv[2] !== 'disadvantage' && !/check|initiative|d20 test/i.test(tail)) continue
		const words = text.slice(Math.max(0, hit.index - 110), hit.index + 90)
		groups.set(words, [...(groups.get(words) ?? []), item.name])
	}
}
console.log(`${groups.size} passages in ${new Set([...groups.values()].flat()).size} of ${items.length} items`)
for (const [words, names] of groups) console.log(`${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}: ${words}`)
