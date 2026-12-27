import type { Skill } from '../calculation/skills'
import type { ItemRef } from './inventoryData'

/** A line shown at a value with no number of its own; `target` is spelled as FlatBonusTarget spells it. */
export interface ItemNote {
	target: 'initiative' | `skill:${Skill}`
	note: string
}

/** A base Armour Class an item sets while no armour is worn; `dexCap` null = no Dexterity at all. */
export interface ItemBaseArmourClass {
	base: number
	dexCap: number | null
}

/** D526: attack rolls against the bearer that have Disadvantage. `limit` holds no "you", since the DM's fight shows the line too. */
export interface ItemAttackersDisadvantage {
	rolls: string
	limit?: string
}

const INITIATIVE_ADVANTAGE: ItemNote = { target: 'initiative', note: 'Advantage on Initiative rolls' }
const PERCEPTION_ADVANTAGE: ItemNote = { target: 'skill:perception', note: 'Advantage on Wisdom (Perception) checks' }
const SIGHT_ADVANTAGE: ItemNote = { target: 'skill:perception', note: 'Advantage on Wisdom (Perception) checks that rely on sight' }
const STEALTH_ADVANTAGE: ItemNote = { target: 'skill:stealth', note: 'Advantage on Dexterity (Stealth) checks' }
/** The skills an Intelligence check to recall something can use: the creature and lore rows of the Study action. */
const LORE_SKILLS: readonly Skill[] = ['arcana', 'history', 'nature', 'religion']
/** The Influence action's Charisma skills; its Animal Handling row is for Beasts and Monstrosities only. */
const INFLUENCE_SKILLS: readonly Skill[] = ['deception', 'intimidation', 'performance', 'persuasion']
const notesFor = (skills: readonly Skill[], note: string): ItemNote[] => skills.map((skill) => ({ target: `skill:${skill}`, note }))
const SPELLS = 'spells'
const SPELLS_AND_MAGIC = 'spells and other magical effects'
const DRAGON_BREATH = 'the breath weapons of Dragons'
const DRAGON_SCALE_COLOURS = ['Black', 'Blue', 'Brass', 'Bronze', 'Copper', 'Gold', 'Green', 'Red', 'Silver', 'White']
const BY_ELEMENTALS: ItemAttackersDisadvantage = { rolls: 'attack rolls by Elementals' }
const CON_BY_2 = { ability: 'constitution' as const, effect: { kind: 'add' as const, amount: 2, max: 20 } }

/**
 * D482, a D70 hand table: what the named items do all the time according to their own text, where items.json has no
 * field, a field this app cannot read as it stands, or (`bonusConditions`, `resist: undefined`) a field that says more
 * than the text does. An effect that has to be switched on (Winged Boots, Boots of Speed) is not here (D76).
 * itemTextEffects.test.ts holds every row against the real item text.
 */
export const ITEM_TEXT_EFFECTS: Readonly<Record<string, Partial<ItemRef>>> = {
	'+1 Wraps of Unarmed Power': { unarmedBonus: 1, unarmedNote: 'Force damage or the normal type, your choice (Wraps of Unarmed Power)' },
	'+2 Wraps of Unarmed Power': { unarmedBonus: 2, unarmedNote: 'Force damage or the normal type, your choice (Wraps of Unarmed Power)' },
	'+3 Wraps of Unarmed Power': { unarmedBonus: 3, unarmedNote: 'Force damage or the normal type, your choice (Wraps of Unarmed Power)' },
	'Eldritch Claw Tattoo': { unarmedBonus: 1 },
	'Armor of Invulnerability': { resist: ['bludgeoning', 'piercing', 'slashing'] },
	'Arrow-Catching Shield': { bonusConditions: { armourClass: 'only against ranged attack rolls' } },
	'Axe of the Dwarvish Lords': {
		darkvision: 60,
		darkvisionAdditive: true,
		abilityEffects: [CON_BY_2],
		customProficiencies: [
			{ kind: 'tool', tool: "Brewer's Supplies" },
			{ kind: 'tool', tool: "Mason's Tools" },
			{ kind: 'tool', tool: "Smith's Tools" },
		],
	},
	'Barrier Tattoo (Large)': { baseArmourClass: { base: 18, dexCap: null } },
	'Barrier Tattoo (Medium)': { baseArmourClass: { base: 15, dexCap: 2 } },
	'Barrier Tattoo (Small)': { baseArmourClass: { base: 12, dexCap: Infinity } },
	// The last three hold for anyone but a dwarf, and a dwarf has all of them from the species already.
	'Belt of Dwarvenkind': { customProficiencies: [{ kind: 'language', language: 'Dwarvish' }], darkvision: 60, conditionAdvantage: ['Poisoned'], itemNotes: notesFor(['persuasion'], 'Advantage on Charisma (Persuasion) checks to interact with dwarves and duergar') },
	Blackrazor: { conditionImmune: ['Charmed', 'Frightened'], blindsight: 30 },
	'Book of Exalted Deeds': { conditionImmune: ['Charmed', 'Frightened'], resist: ['psychic'], attackersDisadvantage: { rolls: 'attack rolls by Fiends and Undead within 10 feet', limit: 'while the halo is present' }, itemNotes: notesFor(['persuasion'], 'Advantage on Charisma (Persuasion) checks while the halo is present') },
	'Book of Vile Darkness': { conditionImmune: ['Exhaustion'], itemNotes: notesFor(LORE_SKILLS, 'Advantage on Intelligence checks to recall information about some aspect of evil') },
	'Boots of Elvenkind': { itemNotes: [STEALTH_ADVANTAGE] },
	'Boots of Striding and Springing': { minimumSpeed: 30, ignoresArmourSpeedPenalty: true },
	'Cloak of Arachnida': { speedEqualToWalk: ['climb'] },
	'Cloak of Displacement': { attackersDisadvantage: { rolls: 'attack rolls', limit: 'except at Speed 0 and after taking damage until the next turn starts' } },
	'Cloak of Elvenkind': { itemNotes: [STEALTH_ADVANTAGE] },
	'Cloak of the Bat': { itemNotes: [STEALTH_ADVANTAGE] },
	'Cloak of the Manta Ray': { swimSpeed: 60 },
	...Object.fromEntries(DRAGON_SCALE_COLOURS.map((colour) => [`${colour} Dragon Scale Mail`, { saveAdvantage: DRAGON_BREATH }])),
	'Demonomicon of Iggwilv': {
		itemNotes: [
			...notesFor(LORE_SKILLS, 'Advantage on Intelligence checks to discern information about demons'),
			...notesFor(['survival'], 'Advantage on Wisdom (Survival) checks related to the Abyss'),
		],
	},
	Ebonbane: { saveAdvantage: SPELLS_AND_MAGIC },
	'Eye of Vecna': { truesight: 240 },
	'Eyes of Minute Seeing': { itemNotes: notesFor(['investigation'], 'Advantage on Intelligence (Investigation) checks to examine something within 1 foot') },
	'Eyes of the Eagle': { itemNotes: [SIGHT_ADVANTAGE] },
	'Garb of Light and Shadow': { itemNotes: notesFor(INFLUENCE_SKILLS, "Advantage on ability checks to influence Fey of the garb's Domain of Delight") },
	'Genie Robe': { itemNotes: notesFor(INFLUENCE_SKILLS, "Advantage on ability checks to influence Elementals of the robe's plane") },
	'Gloves of Thievery': { customBonuses: [{ target: 'skill', skill: 'sleight of hand', amount: 5 }] },
	'Goggles of Night': { darkvision: 60, darkvisionAdditive: true },
	"Harkon's Bite": { bonusAbilityCheck: 1 },
	'Helm of Awareness': { itemNotes: [INITIATIVE_ADVANTAGE] },
	'Ioun Stone, Awareness': { itemNotes: [INITIATIVE_ADVANTAGE, PERCEPTION_ADVANTAGE] },
	'Mantle of Spell Resistance': { saveAdvantage: SPELLS },
	'Necklace of Adaptation': { conditionAdvantage: ['Poisoned'] },
	'Periapt of Health': { conditionAdvantage: ['Poisoned'] },
	'Periapt of Proof against Poison': { conditionImmune: ['Poisoned'] },
	'Quarterstaff of the Acrobat': {
		bonusConditions: { armourClass: 'only as a Reaction, against one attack that hit you' },
		itemNotes: [{ target: 'skill:acrobatics', note: 'Advantage on Dexterity (Acrobatics) checks (Quarterstaff and 10-foot pole forms)' }],
	},
	'Ring of Elemental Command (Air)': { attackAdvantage: 'Elementals', attackersDisadvantage: BY_ELEMENTALS, customProficiencies: [{ kind: 'language', language: 'Auran' }], speedEqualToWalk: ['fly'] },
	'Ring of Elemental Command (Earth)': { attackAdvantage: 'Elementals', attackersDisadvantage: BY_ELEMENTALS, customProficiencies: [{ kind: 'language', language: 'Terran' }] },
	'Ring of Elemental Command (Fire)': { attackAdvantage: 'Elementals', attackersDisadvantage: BY_ELEMENTALS, customProficiencies: [{ kind: 'language', language: 'Ignan' }] },
	'Ring of Elemental Command (Water)': { attackAdvantage: 'Elementals', attackersDisadvantage: BY_ELEMENTALS, customProficiencies: [{ kind: 'language', language: 'Aquan' }], swimSpeed: 60 },
	'Ring of Spell Turning': { saveAdvantage: SPELLS },
	'Ring of Swimming': { swimSpeed: 40 },
	// The data says Resistance to Cold; the 2024 text takes 2d8 off the damage instead.
	'Ring of Warmth': { resist: undefined },
	'Robe of Eyes': { darkvision: 120, truesight: 120, itemNotes: [SIGHT_ADVANTAGE] },
	'Robe of the Archmagi': { baseArmourClass: { base: 15, dexCap: Infinity }, saveAdvantage: SPELLS_AND_MAGIC },
	'Rod of Alertness': {
		bonusConditions: { armourClass: 'only in the light of its Protective Aura', savingThrow: 'only in the light of its Protective Aura' },
		itemNotes: [INITIATIVE_ADVANTAGE, PERCEPTION_ADVANTAGE],
	},
	'Scarab of Protection': { saveAdvantage: SPELLS },
	'Sentinel Shield': { itemNotes: [INITIATIVE_ADVANTAGE, PERCEPTION_ADVANTAGE] },
	'Shadowfell Brand Tattoo': { darkvision: 60, itemNotes: [STEALTH_ADVANTAGE] },
	'Slippers of Spider Climbing': { speedEqualToWalk: ['climb'] },
	'Spellguard Shield': { saveAdvantage: SPELLS_AND_MAGIC, attackersDisadvantage: { rolls: 'spell attack rolls' } },
	'Staff of the Magi': { saveAdvantage: SPELLS },
	'Sword of Kas': { resist: ['necrotic'], itemNotes: [{ target: 'initiative', note: '+1d10 to Initiative rolls — roll it separately' }] },
	'Talisman of the Sphere': { itemNotes: notesFor(['arcana'], 'Advantage on Intelligence (Arcana) checks to control a Sphere of Annihilation') },
	'Teeth of Dahlver-Nar': { bonusConditions: { armourClass: 'only while the tooth that grants it is implanted' } },
	'Winter Camouflage': { itemNotes: notesFor(['stealth'], 'Advantage on Dexterity (Stealth) checks in an appropriate environment') },
	Wave: { itemNotes: [INITIATIVE_ADVANTAGE] },
}
