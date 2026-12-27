// Lists, per kind of rule a class or subclass hands the player (a choice, a swap, a prepared spell, a growing die), the features whose text states it.
// Names only. With arguments, prints the matching sentences of the named features: node scripts/investigate-class-kits.mjs "Name" …
import { readFileSync } from 'node:fs'
const load = (file) => JSON.parse(readFileSync(`data/${file}.json`, 'utf8'))
const strip = (text) => text.replace(/\{@\w+ ([^{}]*)\}/g, (_, body) => { const parts = body.split('|'); return parts[2] || parts[0] })
const SKIP = new Set(['name', 'source', 'type', 'style', 'page'])
const text = (node) => (typeof node === 'string' ? strip(strip(node)) : Array.isArray(node) ? node.map(text).join(' ') : node && typeof node === 'object' ? Object.entries(node).filter(([key]) => !SKIP.has(key)).map(([, value]) => text(value)).join(' ') : '')
const rows = []
for (const kind of ['class', 'subclass']) for (const entry of Object.values(load(`${kind}-features`)).flat()) rows.push({ name: entry.name, owner: `${entry.subclassShortName ? `${entry.className}/${entry.subclassShortName}` : entry.className} ${entry.level} ${entry.source}`, text: text(entry.entries) })
const KINDS = {
	choose: /\b(choose|choice|chosen|select|pick)\b/i,
	swap: /\b(replace|swap|change (the|your|this)|different (one|choice|option))\b/i,
	prepared: /always (have|has)?[^.]{0,120}prepared|\b(know|learn)\b[^.]{0,80}\b(spell|cantrip)|added? to your (spellbook|spell list)|counts? as an? \w+ spell/i,
	free: /without (expending|using) (a|any) spell slot|cast [^.]{0,80}without/i,
	die: /\bd(4|6|8|10|12|20)s?\b/i,
	grows: /(increases?|becomes?|turns? into|rises?|gain[^.]{0,30}additional)[^.]{0,120}\blevels?\b|when you reach|at \d+(st|nd|rd|th) level/i,
	attack: /(attack|damage) rolls?[^.]{0,80}(bonus|add|equal|extra)|extra damage|deals? an (extra|additional)/i,
}
const wanted = process.argv.slice(2)
if (wanted.length > 0) {
	for (const row of rows.filter((entry) => wanted.includes(entry.name))) {
		const hits = row.text.split(/(?<=\.) /).filter((sentence) => Object.values(KINDS).some((kind) => kind.test(sentence)))
		console.log(`${row.name} | ${row.owner}\n  ${hits.map((hit) => hit.slice(0, 260)).join('\n  ')}`)
	}
} else {
	for (const [kind, pattern] of Object.entries(KINDS)) {
		const hits = rows.filter((row) => pattern.test(row.text))
		console.log(`\n${kind} (${hits.length}): ${hits.map((row) => `${row.name} [${row.owner}]`).join('; ')}`)
	}
}
