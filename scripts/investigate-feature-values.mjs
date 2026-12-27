// Lists the growing dice and numbers (featureValues.ts) and subclass attacks (subclassWeapons.ts) each class and subclass gets on the sheet, at one level.
// Argument: the class level (default 20). Prints one line per class or subclass, then the table rows no character reaches.
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
const level = Number(process.argv[2] ?? 20)
globalThis.__DATA_VERSIONS__ = {}
globalThis.fetch = async (url) => new Response(readFileSync(String(url).split('?')[0].replace(/^\//, ''), 'utf8'))
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' })
const { loadGrantedClassFeatures } = await server.ssrLoadModule('/src/sheet/grantedClassFeatures.ts')
const { FEATURE_VALUES, featureValue } = await server.ssrLoadModule('/src/calculation/featureValues.ts')
const { subclassWeapons, subclassSpellAttacks } = await server.ssrLoadModule('/src/calculation/subclassWeapons.ts')
const inputs = { modifiers: { strength: 3, dexterity: 3, constitution: 3, intelligence: 3, wisdom: 3, charisma: 3 }, martialArtsDie: '1d12', bardicDie: '1d12' }
const reached = new Set()
for (const sub of JSON.parse(readFileSync('data/classes.json', 'utf8')).filter((c) => c.entryType === 'subclass' && ['XPHB', 'EFA'].includes(c.classSource))) {
	const character = { id: 'x', name: 'x', classes: [{ className: sub.className, classSource: sub.classSource, subclass: sub.name, level }], play: {} }
	const granted = await loadGrantedClassFeatures(character)
	const values = granted.flatMap((feature) => {
		const value = featureValue(feature, character.classes, inputs)
		if (value) reached.add(`${feature.name}|${feature.className}|${feature.subclassShortName}`)
		return value && feature.subclassShortName ? [`${feature.name} ${value.line}`] : []
	})
	const attacks = [...subclassWeapons(character), ...subclassSpellAttacks(character, '1d12')].map((attack) => attack.name)
	if (values.length + attacks.length > 0) console.log(`${sub.className}/${sub.name}: ${values.join('; ')}${attacks.length ? ` | attacks: ${attacks.join(', ')}` : ''}`)
}
console.log('Not reached:', FEATURE_VALUES.filter((row) => !reached.has(`${row.name}|${row.className}|${row.subclass}`)).map((row) => row.name).join(', ') || 'none')
await server.close()
