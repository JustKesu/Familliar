// Summary for the one-sentence NPC: the XPHB "starting at higher levels" item table and the magic items on offer per rarity.
const { readFileSync } = require('node:fs')
const { join } = require('node:path')

const read = (path) => JSON.parse(readFileSync(join(__dirname, path), 'utf8'))

const strip = (text) => String(text).replace(/\{@\w+ ([^|}]+)[^}]*\}/g, '$1')
const found = []
function walk(node, trail) {
	if (Array.isArray(node)) return node.forEach((child) => walk(child, trail))
	if (typeof node !== 'object' || node === null) return
	const here = typeof node.name === 'string' ? [...trail, node.name] : trail
	if (node.type === 'table' && Array.isArray(node.rows) && /higher level/i.test([...here, node.caption ?? ''].join(' > '))) found.push({ here, node })
	Object.values(node).forEach((child) => walk(child, here))
}
walk(read('../data-source/5etools-src-main/5etools-src-main/data/book/book-xphb.json'), [])
for (const { here, node } of found) {
	console.log(`${here.slice(-2).join(' > ')} | ${node.caption ?? ''} | ${(node.colLabels ?? []).map(strip).join(' / ')}`)
	for (const row of node.rows.slice(0, 6)) console.log('  ', row.map((cell) => strip(typeof cell === 'object' ? JSON.stringify(cell).slice(0, 60) : cell)).join(' | '))
}

const items = read('../data/items.json')
const rarities = {}
for (const item of items) {
	const row = (rarities[item.rarity] ??= { count: 0, attune: 0, consumable: 0, chars: 0, examples: [] })
	row.count++
	row.chars += item.name.length + 2
	if (item.reqAttune) row.attune++
	if (/^(P|SC)(\||$)/.test(item.type ?? '')) row.consumable++
	if (row.examples.length < 3) row.examples.push(item.name)
}
for (const [rarity, row] of Object.entries(rarities)) console.log(rarity, JSON.stringify(row))
