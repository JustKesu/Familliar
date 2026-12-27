// Which spells make or change a weapon attack: name, structured fields and the matching sentences, markup stripped.
import { readFileSync } from 'node:fs'
const parsed = JSON.parse(readFileSync('data/spells.json', 'utf8'))
const spells = Array.isArray(parsed) ? parsed : Object.values(parsed).find(Array.isArray)
const strip = (text) => {
	let out = text
	while (/\{@\w+ ?[^{}]*\}/.test(out)) out = out.replace(/\{@(\w+) ?([^{}]*)\}/g, (_, tag, body) => body.split('|')[0])
	return out
}
const texts = (node) => (typeof node === 'string' ? [node] : node && typeof node === 'object' ? Object.values(node).flatMap(texts) : [])
const PHRASE = /(make|makes|making|made) (a|an|one|the) (\w+ ){0,3}(attack|Unarmed Strike)|attack with (the|that|this|a) weapon|weapon('s)? attack|weapon used/i
const only = process.argv[2]
let hits = 0
for (const spell of spells) {
	const sentences = texts([spell.entries, spell.entriesHigherLevel]).flatMap((t) => strip(t).split(/(?<=\.) /))
	const found = only ? (spell.name === only ? sentences : []) : sentences.filter((s) => PHRASE.test(s) && !/spell attack/i.test(s))
	if (found.length === 0) continue
	hits++
	console.log(`${spell.name} [${spell.source}] L${spell.level} ${spell.time?.[0]?.unit} atk=${spell.spellAttack ?? '-'} save=${spell.savingThrow ?? '-'} dmg=${spell.damageInflict ?? '-'}`)
	if (only) console.log(JSON.stringify({ scaling: spell.scalingLevelDice, misc: spell.miscTags, range: spell.range, components: spell.components }))
	for (const s of found.slice(0, only ? 20 : 2)) console.log('   ' + s.slice(0, only ? 500 : 180))
}
console.log(`${hits} of ${spells.length}`)
