// Compares what the text of every feature, feat, option and species trait says comes back on a rest with what the app returns.
// Prints one line per record: name | owner | what the app does | the rest sentences, shortened. Argument: features, others, or a name to filter by.
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
const load = (file) => JSON.parse(readFileSync(`data/${file}.json`, 'utf8'))
const [mode = 'features', only] = process.argv.slice(2)
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' })
const { computeCharacterResources, plainText } = await server.ssrLoadModule('/src/calculation/resources.ts')
const REST = /\b(short|long)\b[^.]{0,20}\brest\b|\bdawn\b|\broll initiative\b/i
const LIMIT = /regain|again until|can't|restore|recover|expended|until you finish|number of times|once per|unused|\buses?\b/i
const sentences = (entry) => plainText(entry.entries).join(' ').split(/(?<=\.)\s+/).filter((s) => REST.test(s) && LIMIT.test(s)).map((s) => s.replace(/\s+/g, ' ').slice(0, 210))
const scores = Object.fromEntries(['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'].map((a) => [a, { status: 'known', value: { score: 18, modifier: 4 }, breakdown: [] }]))
const classes = load('classes')
const show = (r) => `${r.name}: ${r.max.status === 'known' ? r.max.value : '?'}/${r.shortRest ?? 'LR'}`
function run(owner, records, classList, optional = []) {
	const character = { classes: classList, play: { armorModel: 'Guardian' } }
	const list = computeCharacterResources(character, classes, [...records, ...optional], [], scores)
	for (const record of records) {
		const lines = sentences(record)
		if (lines.length === 0 || (only && record.name !== only)) continue
		const own = list.filter((r) => r.dataNames.includes(record.name)).map(show)
		console.log(`${record.name} | ${owner} ${record.level ?? ''} | ${own.join(', ') || '-'}\n${lines.map((l) => `    ${l}`).join('\n')}`)
	}
	return list
}
const classFeatures = Object.values(load('class-features')).flat()
const subFeatures = Object.values(load('subclass-features')).flat()
if (mode === 'features') {
	for (const c of classes.filter((e) => e.entryType === 'class')) {
		const own = classFeatures.filter((f) => f.className === c.name && f.classSource === c.source)
		const base = { className: c.name, classSource: c.source, level: 20 }
		console.log(`== ${c.name} ${c.source}: ${run(c.name, own, [base]).map(show).join('; ')}`)
	}
} else if (mode === 'subclasses') {
	const seen = new Set()
	for (const s of classes.filter((e) => e.entryType === 'subclass')) {
		const own = classFeatures.filter((f) => f.className === s.className && f.classSource === s.classSource).map((f) => ({ ...f, base: true }))
		const mine = subFeatures.filter((f) => f.className === s.className && f.subclassShortName === s.shortName && f.subclassSource === s.source)
		const key = `${s.shortName}|${s.source}|${s.className}`
		if (seen.has(key)) continue
		seen.add(key)
		const character = { classes: [{ className: s.className, classSource: s.classSource, subclass: s.name, subclassSource: s.source, level: 20 }], play: { armorModel: 'Guardian' } }
		const list = computeCharacterResources(character, classes, [...own, ...mine], [], scores)
		for (const record of mine) {
			const lines = sentences(record)
			if (lines.length === 0) continue
			console.log(`${record.name} | ${s.shortName} ${s.source} ${record.level} | ${list.filter((r) => r.dataNames.includes(record.name)).map(show).join(', ') || '-'}\n${lines.map((l) => `    ${l}`).join('\n')}`)
		}
	}
} else {
	for (const file of ['feats', 'optional-features']) for (const record of Object.values(load(file)).flat()) run(`${file} ${record.source}`, [record], [{ className: 'Fighter', classSource: 'XPHB', level: 20 }])
}
await server.close()
