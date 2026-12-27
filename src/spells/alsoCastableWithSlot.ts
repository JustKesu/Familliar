import type { SpellUsage } from './subclassPreparedSpells'

/*
 * D190 hand table (D21/D70 style, like chosenSpellUsage.ts): may a spell a
 * source grants as a free cast ALSO be cast with a spell slot? The data has no
 * field for it — the same `daily:{"1":…}` wrapper sits on sources that say yes
 * and on ones that say nothing (docs/DATA.md, "Free casts"). Keyed by the
 * granting source's name as the spell grant carries it (subclass, feat,
 * optional-feature or stored species name); each entry quotes its rules text.
 * A source not listed is NO. spellsTabData.test.ts lists every reachable
 * free-use source, so a new one fails the test instead of reading as NO.
 */
const ALSO_CASTABLE_WITH_SLOT: Record<string, boolean> = {
	// "You can also cast it/these spells using any spell slots you have (of the appropriate level)." (all 12 marks, EFA)
	'Mark of Detection': true,
	'Mark of Finding': true,
	'Mark of Handling': true,
	'Mark of Healing': true,
	'Mark of Hospitality': true,
	'Mark of Making': true,
	'Mark of Passage': true,
	'Mark of Scribing': true,
	'Mark of Sentinel': true,
	'Mark of Shadow': true,
	'Mark of Storm': true,
	'Mark of Warding': true,

	// "You can also cast the spell using any spell slots you have." (the "; Class" variants are hidden but carry the same text — chosenSpellUsage.ts)
	'Magic Initiate': true,
	'Magic Initiate; Cleric': true,
	'Magic Initiate; Druid': true,
	'Magic Initiate; Wizard': true,
	// "You can also cast the spell using any spell slots you have."
	'Artificer Initiate': true,
	// "You can also cast this spell using any spell slots you have." (EFA)
	'Aberrant Dragonmark': true,
	// "You can also cast these spells using spell slots you have of the appropriate level."
	'Fey-Touched': true,
	'Shadow-Touched': true,
	// "You can also cast the spell using any spell slots you have." (SCC)
	'Strixhaven Initiate': true,
	// D204. "You can also cast the spell using any spell slots you have." (RHW)
	'Gathered Whispers': true,
	// "You can also cast it using spell slots you have of the appropriate level." (RHW)
	'Second Skin': true,
	// "You can also cast these spells using spell slots you have of the appropriate level." (RHW)
	Watchers: true,
	// "You can also cast it using spell slots you have of the appropriate level."
	Telepathic: true,
	// "You can also cast the spell using any spell slots you have of the appropriate level." (FRHoF)
	'Boon of Revelry': true,

	// "You can also cast the spell using any spell slots you have of the appropriate level." (XPHB Tiefling legacies, Elf lineages)
	'Tiefling; Abyssal Legacy': true,
	'Tiefling; Chthonic Legacy': true,
	'Tiefling; Infernal Legacy': true,
	'Elf; Drow Lineage': true,
	'Elf; High Elf Lineage': true,
	'Elf; Wood Elf Lineage': true,
	// "You can also cast these spells using any spell slots you have of the appropriate level." / "…using spell slots you have…"
	Duergar: true,
	Triton: true,
	// D500, MPMM. "You can also cast either of those spells / these … using any spell slots you have of the appropriate level."
	'Deep Gnome': true,
	Fairy: true,
	Firbolg: true,
	Githyanki: true,
	Githzerai: true,
	Air: true,
	Fire: true,
	Water: true,
	// "You can also cast it using any spell slots you have of 2nd level or higher."
	'Yuan-Ti': true,
	Aarakocra: true,
	Earth: true,
	// "You also always have the Speak with Animals spell prepared." — prepared, so slot-castable (accepted by Daniel).
	'Gnome; Forest Gnome Lineage': true,
	// Misty Step is also an ordinary Archfey Spells grant (prepared["3"]) — "always prepared".
	'Archfey Patron': true,
	// "You learn the spell … You can also cast it once without a spell slot…" — a learned spell.
	'The Fathomless': true,
	// "You always have the Telekinesis spell prepared."
	'Psi Warrior': true,
	// "You always have the Spirit Guardians spell prepared." (Empowered Channeling, RHW)
	'College of Spirits': true,
	// "You always have the Moonbeam spell prepared." (Blessing of Moonlight, FRHoF)
	'College of the Moon': true,
	// "You always have the Disguise Self and Hex spells prepared. … You can also cast the spell using any spell slots you have of the appropriate level." (RHW)
	Hexblood: true,

	// D503: "You always have the … spells prepared"; the free cast is on top.
	'Fey Wanderer': true,
	'Draconic Sorcery': true,
	Illusionist: true,
	'Circle of the Stars': true,

	// D193, class-record grants (2024 PHB, decided by Daniel): "always prepared" spells, so slot-castable too. Keyed by class name.
	Druid: true,
	Paladin: true,
	Ranger: true,
	Warlock: true,
	// D454: Spell Mastery and Signature Spells (D425) — "always prepared", and Signature is cast from a slot after the free use.
	Wizard: true,

	// Only "without expending a spell slot …"; nothing says it is prepared or slot-castable.
	Alchemist: false,
	// "You learn the … spell and can cast it once without expending a spell slot."
	'Drow High Magic': false,
	'Fey Teleportation': false,
	// "… each of which you can cast once without expending a spell slot."
	'Wood Elf Magic': false,
	// "… once without expending a spell slot."
	'Gift of the Depths': false,
	"Trickster's Escape": false,
	'Undying Servitude': false,
	// "You can cast X without expending a spell slot." — no limit, no slot.
	'Armor of Shadows': false,
	'Ascendant Step': false,
	'Far Scribe': false,
	'Fiendish Vigor': false,
	'Mask of Many Faces': false,
	'Master of Myriad Forms': false,
	'Misty Visions': false,
	'One with Shadows': false,
	'Otherworldly Leap': false,
	'Shroud of Shadow': false,
	'Visions of Distant Realms': false,
	'Whispers of the Grave': false,
	// "… but only as a Ritual."
	'Path of the Wild Heart': false,
	// "You can cast the Comprehend Languages spell but only as a Ritual." (FRHoF)
	Banneret: false,
	// "without expending a spell slot" (Find Familiar as a Magic action)
	'Pact of the Chain': false,
	// "spend 2 ki points to cast …" / Focus Points
	'Way of the Sun Soul': false,
	'Warrior of Shadow': false,
	// D370: TGS2 hand table, ruled like Warrior of Shadow and Path of the Wild Heart (Focus Points; ritual only).
	'Way of the Aether': false,
	'Steel Hawk': false,
	// "You can spend 3 Sorcery Points to cast Summon Beast … without expending a spell slot, without preparing the spell …" (Beasts of Ill Omen, RHW)
	'Shadow Sorcery': false,
	// "without using a spell slot or material components" (Consult the Spirits, XGE)
	'Path of the Ancestral Guardian': false,
	// D503: Faerie Fire is prepared through its own plain grant; Find the Path is only "without expending a spell slot, without preparing the spell" (EFA).
	Cartographer: false,
	// "You can cast See Invisibility without expending a spell slot." (The Third Eye)
	Diviner: false,
	// "once without expending a spell slot" (Raise Dead, RHW)
	Reanimator: false,
	// "without expending a spell slot or requiring material components" (Walker in Dreams, XGE)
	'Circle of Dreams': false,
	// "You can cast Speak with Dead once without a spell slot" (Voice of Death, RHW)
	Phantom: false,
}

export function alsoCastableWithSlot(sourceName: string): boolean {
	return ALSO_CASTABLE_WITH_SLOT[sourceName] === true
}

/** A subclass's grants that are really prepared. A free cast alone (Circle of Dreams' Scrying, D503) leaves the spell to be prepared as a pick. */
export function preparedSubclassGrants<T extends { usage?: SpellUsage | null }>(grants: readonly T[], subclassName: string): T[] {
	return grants.filter(({ usage }) => !usage || (!('slotless' in usage && usage.slotless) && alsoCastableWithSlot(subclassName)))
}

/** For the coverage test only. */
export const ALSO_CASTABLE_WITH_SLOT_SOURCES = Object.keys(ALSO_CASTABLE_WITH_SLOT)
