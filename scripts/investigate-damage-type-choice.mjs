// Prints the rules text of the features whose damage type the player chooses, and other features with the same wording.
import { readFileSync } from 'node:fs'
const NAMED = ['Elemental Affinity', 'Fiendish Resilience', 'Aura of Elemental Shielding', 'Dread Allegiance']
const text = (node) => (typeof node === 'string' ? node.replace(/\{@\w+ ([^|}]*)[^}]*\}/g, '$1') : Array.isArray(node) ? node.map(text).join(' ') : node && typeof node === 'object' ? Object.entries(node).filter(([key]) => ['entries', 'items', 'entry', 'name', 'rows', 'colLabels'].includes(key)).map(([, value]) => text(value)).join(' ') : '')
const all = ['class', 'subclass'].flatMap((kind) => Object.values(JSON.parse(readFileSync(`data/${kind}-features.json`, 'utf8'))).flat())
for (const feature of all.filter((entry) => NAMED.includes(entry.name))) console.log(`${feature.name} | ${feature.subclassShortName ?? feature.className} | ${feature.source} | ${feature.level}\n  ${text(feature.entries)}`)
const similar = all.filter((entry) => !NAMED.includes(entry.name) && /(choose|choice)[^.]*(damage type|type of damage|Acid|Cold|Fire)/i.test(text(entry.entries)) && /resistance/i.test(text(entry.entries)))
console.log(`\nSimilar wording: ${similar.length}`)
for (const entry of similar) console.log(`${entry.name} | ${entry.subclassShortName ?? entry.className} | ${entry.source} | ${entry.level}`)
