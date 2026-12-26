/* Companions, summons and transformations: prints the sentences that match a phrase, markup stripped. Usage: node scripts/investigate-companions.js <file> <name regex> <phrase regex> [max] */
const fs = require('fs')
const path = require('path')
const [file, nameRe, phraseRe, max = '12'] = process.argv.slice(2)
const strip = (s) => s.replace(/\{@(\w+) ([^{}]*)\}/g, (_, t, b) => b.split('|')[0]).replace(/\{@(\w+) ([^{}]*)\}/g, (_, t, b) => b.split('|')[0])
const texts = (v) => (typeof v === 'string' ? [strip(v)] : Array.isArray(v) ? v.flatMap(texts) : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => k !== 'additionalSpells').flatMap(([, x]) => texts(x)) : [])
const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', file), 'utf8'))
const rows = Array.isArray(raw) ? raw : Object.values(raw).flat()
let n = 0
for (const row of rows) {
	if (!new RegExp(nameRe, 'i').test(row.name ?? '')) continue
	const hits = texts([row.entries, row.entriesHigherLevel]).flatMap((t) => t.split(/(?<=\.) /)).filter((s) => new RegExp(phraseRe, 'i').test(s))
	if (!hits.length || n++ >= Number(max)) continue
	console.log(`## ${row.name}|${row.source} ${row.subclassShortName ?? row.className ?? ''} L${row.level ?? ''}`)
	for (const h of hits) console.log('  ' + h.slice(0, 420))
}
console.log(`${n} entries matched`)
