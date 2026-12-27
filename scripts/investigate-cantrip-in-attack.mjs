// D527: which features let a cantrip replace an attack of the Attack action. Prints matching sentences only.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const strip = (text) => text.replace(/\{@\w+ ([^}|]*)[^}]*\}/g, '$1')
const files = (dir) => readdirSync(dir).flatMap((name) => {
	const path = join(dir, name)
	return statSync(path).isDirectory() ? files(path) : path.endsWith('.json') ? [path] : []
})
const own = (node) => (typeof node === 'string' ? [node] : Array.isArray(node) ? node.flatMap(own) : node && typeof node === 'object' && !node.name ? Object.values(node).flatMap(own) : [])
const seen = new Set()
function walk(node, path) {
	if (Array.isArray(node)) return node.forEach((item) => walk(item, path))
	if (!node || typeof node !== 'object') return
	if (node.name) {
		const text = strip([...own(node.entries), ...own(node.entriesHigherLevel)].join(' '))
		const hits = text.split(/(?<=\.) /).filter((s) => /cantrip|spell/i.test(s) && /(replace|forgo|in place of|instead of)[^.]*attack|attack[^.]*(replace|forgo|in place of)/i.test(s))
		const label = `${node.name} | ${node.source ?? ''} | ${node.className ?? ''} ${node.subclassShortName ?? ''} ${node.level ?? ''}`
		if (hits.length && !seen.has(label)) {
			seen.add(label)
			console.log(`${path}: ${label}\n   ${hits.join(' ').slice(0, 420)}`)
		}
	}
	Object.values(node).forEach((value) => walk(value, path))
}
for (const path of files('data').filter((p) => !/bestiary|monster/i.test(p))) walk(JSON.parse(readFileSync(path, 'utf8')), path)
