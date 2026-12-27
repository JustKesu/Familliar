// Which Warlock patrons put spells of level 6 or higher on an expanded list, and what the text says Mystic Arcanum picks from.
import { readFileSync } from 'node:fs'
const load = (file) => JSON.parse(readFileSync(`data/${file}.json`, 'utf8'))
const spells = load('spells')
const strip = (text) => text.replace(/\{@\w+ ([^{}]*)\}/g, (_, body) => { const p = body.split('|'); return p[2] || p[0] })
const strings = (node, out = []) => { if (typeof node === 'string') out.push(strip(strip(node))); else if (Array.isArray(node)) node.forEach((n) => strings(n, out)); else if (node && typeof node === 'object') Object.values(node).forEach((n) => strings(n, out)); return out }
for (const sub of load('classes').filter((c) => c.entryType === 'subclass' && c.className === 'Warlock')) {
	const high = (sub.additionalSpells ?? []).flatMap((entry) => ['expanded', 'prepared', 'known', 'innate'].flatMap((key) => Object.entries(entry[key] ?? {}).flatMap(([level, value]) => strings(value).filter((ref) => (spells.find((s) => s.name.toLowerCase() === ref.split('|')[0].split('#')[0].toLowerCase())?.level ?? 0) >= 6).map((ref) => `${entry.name ?? '-'} ${key} ${level}: ${ref}`))))
	console.log(`${sub.name} [${sub.source}, ${sub.classSource}] keys ${[...new Set((sub.additionalSpells ?? []).flatMap((entry) => Object.keys(entry.expanded ?? {})))].join(',') || '-'} | ${high.join('; ') || 'nothing above level 5'}`)
}
const features = [...load('class-features'), ...load('subclass-features')].filter((f) => f.className === 'Warlock')
for (const f of features) for (const line of strings(f.entries).join(' ').split(/(?<=\.)\s+/)) if (/arcanum|expanded|wish\b|added to the warlock spell list|warlock spell list/i.test(line)) console.log(`${f.name} [${f.subclassShortName ?? '-'} ${f.level} ${f.source}] ${line.slice(0, 380)}`)
