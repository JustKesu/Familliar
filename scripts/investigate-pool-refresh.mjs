// Which features give a spent use back for something other than a spell slot (Sorcery Points, Bardic Inspiration, Hit Dice…).
// Usage: node scripts/investigate-pool-refresh.mjs
import { readFileSync } from 'node:fs'

const read = (name) => JSON.parse(readFileSync(`data/${name}.json`, 'utf8'))
const texts = (node) => (typeof node === 'string' ? [node] : Array.isArray(node) ? node.flatMap(texts) : node && typeof node === 'object' ? Object.entries(node).filter(([key]) => key !== 'name' && key !== 'type').flatMap(([, value]) => texts(value)) : [])
const plain = (text) => text.replace(/\{@\w+ ([^{}|]*)(?:\|[^{}]*)?\}/g, '$1')
const PAID = [
	/\bunless you (?:expend|spend|destroy|sacrifice|take|use|lose)\b[^.]*\b(?:restore|again)\b/i,
	/\bagain until\b[^.]*\bunless you (?:expend|spend|destroy|sacrifice|lose)\b/i,
	/\brestore (?:your|a|one|an expended) use\b/i,
	/\b(?:expend|spend|expending|spending|sacrifice|destroy)\b[^.]*\b(?:regain|give yourself|recover)\b[^.]*\buses?\b/i,
	/\b(?:regain|give yourself|recover)\b[^.]*\buses?\b[^.]*\b(?:by|if you|when you) (?:expend|spend|expending|spending|use|using)\b/i,
	/\bregains? (?:one|an|all|a)?\s?(?:expended )?(?:use|charge|Rage|Focus|Sorcery Point|Superiority)\b[^.]*\b(?:expend|spend)/i,
]

for (const file of ['class-features', 'subclass-features', 'optional-features', 'feats', 'species']) {
	const seen = new Set()
	for (const entry of read(file)) {
		for (const text of texts(entry.entries ?? [])) {
			for (const sentence of plain(text).split(/(?<=\.)\s+/)) {
				if (!PAID.some((pattern) => pattern.test(sentence))) continue
				const line = `${entry.name}|${entry.source}|${entry.subclassShortName ?? entry.className ?? ''} ${entry.level ?? ''}: ${sentence.slice(0, 260)}`
				if (/\bspell slot\b/i.test(sentence) || seen.has(line)) continue
				seen.add(line)
			}
		}
	}
	console.log(`\n${file}: ${seen.size}`)
	for (const line of seen) console.log(`  ${line}`)
}
