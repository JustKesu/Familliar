// How printed 2024 monsters summon others: which blocks, uses, and wording (for the AI summon action).
import { readFileSync } from 'node:fs'
const monsters = JSON.parse(readFileSync(new URL('../data/monsters.json', import.meta.url), 'utf8'))
const plain = (s) => s.replace(/\{@\w+ ([^|}]*)[^}]*\}/g, '$1')
const hits = []
for (const m of monsters)
	for (const kind of ['trait', 'action', 'bonus', 'reaction', 'legendary'])
		for (const b of m[kind] ?? []) {
			const text = plain(JSON.stringify(b.entries ?? []))
			if (/\bsummon|\braises?\b|\banimate|appears? in (an )?unoccupied|rises? as/i.test(`${b.name} ${text}`)) hits.push({ m, kind, name: b.name ?? '', text })
		}
console.log(`${hits.length} blocks on ${new Set(hits.map((h) => h.m.name)).size} monsters`)
for (const h of hits) console.log(`${h.m.name} CR ${h.m.cr} ${h.kind}: ${h.name}`)
for (const h of hits.filter((h) => /summon/i.test(h.name)).slice(0, 3)) console.log('\n' + h.m.name, h.text.slice(0, 500))
