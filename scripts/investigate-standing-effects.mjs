// Lists, per kind of always-on effect, the names of features/feats/options/species whose text states it (names only, no texts).
// With arguments, prints the sentences that mention an effect for the named features: node scripts/investigate-standing-effects.mjs "Name" …
import { readFileSync } from 'node:fs'
const load = (file) => JSON.parse(readFileSync(`data/${file}.json`, 'utf8'))
const strip = (text) => text.replace(/\{@\w+ ([^{}]*)\}/g, (_, body) => { const parts = body.split('|'); return parts[2] || parts[0] })
const SKIP = new Set(['name', 'source', 'type', 'style', 'page'])
const text = (node) => (typeof node === 'string' ? strip(strip(node)) : Array.isArray(node) ? node.map(text).join(' ') : node && typeof node === 'object' ? Object.entries(node).filter(([key]) => !SKIP.has(key)).map(([, value]) => text(value)).join(' ') : '')
const rows = []
for (const kind of ['class', 'subclass']) for (const entry of Object.values(load(`${kind}-features`)).flat()) rows.push({ name: entry.name, owner: `${entry.subclassShortName ?? entry.className} ${entry.level} ${entry.source}`, text: text(entry.entries) })
for (const file of ['feats', 'optional-features', 'species']) {
	const data = load(file)
	for (const entry of Array.isArray(data) ? data : Object.values(data).flat()) rows.push({ name: entry.name, owner: `${file} ${entry.source}`, text: text(entry.entries), fields: Object.keys(entry) })
}
const KINDS = {
	proficiency: /(gain|have|with) (?:\w+ ){0,2}proficiency (?!bonus)|proficien(t|cy) (in|with) (?!the)|gain (?:the )?proficien/i,
	expertise: /expertise|double your proficiency/i,
	alwaysPrepared: /always (have|has)[^.]{0,120}prepared|always prepared/i,
	cantrip: /(know|learn|gain)[^.]{0,60}cantrip/i,
	hitPoints: /hit point maximum (increases|is)/i,
	movement: /(climb|swim|fly|burrow)(ing)? speed/i,
	speed: /speed (increases|is) /i,
	attacks: /attack (twice|three|four)|(two|three|four|twice)[^.]{0,30} attacks? [^.]{0,40}instead of one/i,
	armourClass: /(armor class|\bAC\b) (equals|is|increases)|bonus to (your )?(armor class|AC)\b/i,
	critical: /critical hit on a (roll|d20 roll)/i,
	initiative: /initiative/i,
	attunement: /attune[^.]{0,40}(four|five|six|up to)/i,
	rollBonus: /(add|bonus)[^.]{0,80}(saving throw|ability check|attack roll|damage roll)/i,
	spellDc: /spell save DC (increases|and)|bonus to[^.]{0,40}spell save DC/i,
	reach: /reach (is|increases)|your reach/i,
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
