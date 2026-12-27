// Compares the spells each class and subclass feature names in its text with the spells the app's sheet holds at that level, for a character with no picks.
// Prints every mention: feature | spell | how the sheet casts it (or "not held") | the sentence, shortened. Argument: a name to filter by.
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
const load = (file) => JSON.parse(readFileSync(`data/${file}.json`, 'utf8'))
const only = process.argv[2]
globalThis.__DATA_VERSIONS__ = {}
globalThis.fetch = async (url) => new Response(readFileSync(String(url).split('?')[0].replace(/^\//, ''), 'utf8'))
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' })
const { loadCombinedSpells } = await server.ssrLoadModule('/src/sheet/combinedSpells.ts')
const { formatSpellUsage } = await server.ssrLoadModule('/src/sheet/SpellList.tsx').catch(() => ({}))
const { alsoCastableWithSlot } = await server.ssrLoadModule('/src/spells/alsoCastableWithSlot.ts')
const strings = (node, out = []) => { if (typeof node === 'string') out.push(node); else if (Array.isArray(node)) node.forEach((n) => strings(n, out)); else if (node && typeof node === 'object') Object.entries(node).forEach(([k, v]) => !['name', 'type', 'source'].includes(k) && strings(v, out)); return out }
const classes = load('classes')
const all = [...Object.values(load('class-features')).flat(), ...Object.values(load('subclass-features')).flat()]
let compared = 0
for (const f of all) {
	if (only && f.name !== only) continue
	const lines = strings(f.entries).flatMap((s) => s.split(/(?<=\.)\s+/)).filter((s) => /\{@spell/.test(s))
	if (!lines.length) continue
	const sub = f.subclassShortName ? classes.find((c) => c.entryType === 'subclass' && c.className === f.className && c.shortName === f.subclassShortName && c.source === f.subclassSource) : null
	if (f.subclassShortName && !sub) continue
	const cls = classes.find((c) => c.entryType === 'class' && c.name === f.className)
	const level = Math.max(f.level, sub ? 3 : 1)
	const character = { id: 'x', name: 'x', classes: [{ className: cls.name, classSource: cls.source, subclass: sub?.name ?? null, level }], play: {}, species: null, spellChoices: [] }
	const held = await loadCombinedSpells(character)
	for (const line of lines) for (const [, body] of line.matchAll(/\{@spell ([^}]*)\}/g)) {
		const name = body.split('|')[0].toLowerCase()
		compared++
		const entry = held.find((e) => e.name.toLowerCase() === name)
		const how = entry ? (entry.usages.map((u) => formatSpellUsage?.(u) ?? JSON.stringify(u)).join(' + ') || 'prepared') + (entry.usages.length && entry.grants.some((g) => alsoCastableWithSlot(g.originName)) ? ' +slot' : '') : 'NOT HELD'
		console.log(`${f.name} [${f.className}/${f.subclassShortName ?? '-'} ${level}] ${name}: ${how} | ${line.replace(/\{@\w+ ([^|}]*)[^}]*\}/g, '$1').slice(0, 190)}`)
	}
}
console.log(`${compared} spell mentions`)
await server.close()
