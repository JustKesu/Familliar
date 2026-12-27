import type { Character, CharacterClass, CharacterLanguage, CharacterSubclassSkill, FeatureLanguageSource, SubclassSkillSource } from '../storage/character'
import { ALL_SKILLS } from './classSkillData'

export interface SubclassSkillGrant {
	className: string
	/** Absent for a class feature (Primal Knowledge, D392), which `featureName` names instead. */
	subclass?: string
	featureName?: string
	/** Class level the grant arrives at: 3 for a subclass's first features, whatever level the 2014 feature carries (D176). */
	level: number
	fixed?: readonly string[]
	/** Survivalist (Scout) and Medic (Grim Surgeon) double the proficiency bonus for their fixed skills. */
	expertise?: true
	/**
	 * `count` picks (default 1) from `from`; with `orLanguage`, a language instead (Cavalier, Samurai).
	 * With `expertise` the picks also get Expertise, so a skill held elsewhere is still offered (Knowledge Domain, D203).
	 */
	choice?: { grantedBy: SubclassSkillSource; from: readonly string[]; orLanguage?: FeatureLanguageSource; count?: number; expertise?: true }
}

type ClassRef = Pick<CharacterClass, 'className' | 'classSource' | 'level' | 'subclass'>

// "from the skills available to Fighters at level 1" — XPHB Fighter's startingProficiencies.skills (DATA.md).
const FIGHTER_SKILLS = ['acrobatics', 'animal handling', 'athletics', 'history', 'insight', 'intimidation', 'persuasion', 'perception', 'survival']

// D177: prose only (DATA.md). XPHB class, keyed by subclass name, which no two offered subclasses of a class share.
export const SUBCLASS_SKILL_GRANTS: readonly SubclassSkillGrant[] = [
	{ className: 'Monk', subclass: 'Way of the Drunken Master', level: 3, fixed: ['performance'] },
	{ className: 'Rogue', subclass: 'Scout', level: 3, fixed: ['nature', 'survival'], expertise: true },
	{ className: 'Monk', subclass: 'Warrior of Mercy', level: 3, fixed: ['insight', 'medicine'] },
	// D477: TGS2.
	{ className: 'Rogue', subclass: 'Grim Surgeon', level: 3, fixed: ['medicine'], expertise: true },
	{ className: 'Paladin', subclass: 'Oath of the Spelldrinker', level: 3, fixed: ['arcana'] },
	{ className: 'Fighter', subclass: 'Steel Hawk', level: 10, fixed: ['perception'] },
	{ className: 'Fighter', subclass: 'Battle Master', level: 3, choice: { grantedBy: 'battleMaster', from: FIGHTER_SKILLS } },
	{ className: 'Cleric', subclass: 'Order Domain', level: 3, choice: { grantedBy: 'orderDomain', from: ['intimidation', 'persuasion'] } },
	{ className: 'Cleric', subclass: 'Peace Domain', level: 3, choice: { grantedBy: 'peaceDomain', from: ['insight', 'performance', 'persuasion'] } },
	{ className: 'Fighter', subclass: 'Arcane Archer', level: 3, choice: { grantedBy: 'arcaneArcher', from: ['arcana', 'nature'] } },
	{
		className: 'Fighter',
		subclass: 'Cavalier',
		level: 3,
		choice: { grantedBy: 'cavalier', from: ['animal handling', 'history', 'insight', 'performance', 'persuasion'], orLanguage: 'cavalier' },
	},
	{ className: 'Fighter', subclass: 'Samurai', level: 3, choice: { grantedBy: 'samurai', from: ['history', 'insight', 'performance', 'persuasion'], orLanguage: 'samurai' } },
	// D203: RHW/FRHoF, prose only too.
	{ className: 'Wizard', subclass: 'Bladesinger', level: 3, choice: { grantedBy: 'bladesinger', from: ['acrobatics', 'athletics', 'performance', 'persuasion'] } },
	{ className: 'Cleric', subclass: 'Knowledge Domain', level: 3, choice: { grantedBy: 'knowledgeDomain', from: ['arcana', 'history', 'nature', 'religion'], count: 2, expertise: true } },
	{ className: 'Fighter', subclass: 'Banneret', level: 3, choice: { grantedBy: 'banneret', from: ['insight', 'intimidation', 'performance', 'persuasion'] } },
	{ className: 'Paladin', subclass: 'Oath of the Noble Genies', level: 3, choice: { grantedBy: 'nobleGenies', from: ['acrobatics', 'intimidation', 'performance', 'persuasion'] } },
	{
		className: 'Bard',
		subclass: 'College of the Moon',
		level: 3,
		choice: { grantedBy: 'collegeOfTheMoon', from: ['animal handling', 'insight', 'medicine', 'nature', 'perception', 'survival'] },
	},
	// D393: Bonus Proficiencies, "three skills of your choice".
	{ className: 'Bard', subclass: 'College of Lore', level: 3, choice: { grantedBy: 'collegeOfLore', from: ALL_SKILLS, count: 3 } },
	// D393: Otherworldly Glamour.
	{ className: 'Ranger', subclass: 'Fey Wanderer', level: 3, choice: { grantedBy: 'feyWanderer', from: ['deception', 'performance', 'persuasion'] } },
	// D392: "from the skill list available to Barbarians at level 1" — XPHB Barbarian's startingProficiencies.skills.
	{
		className: 'Barbarian',
		featureName: 'Primal Knowledge',
		level: 3,
		choice: { grantedBy: 'primalKnowledge', from: ['animal handling', 'athletics', 'intimidation', 'nature', 'perception', 'survival'] },
	},
]

export function subclassSkillChoiceCount(grant: SubclassSkillGrant): number {
	return grant.choice?.count ?? 1
}

/** The subclass, or the class feature for a grant without one. */
export function subclassSkillGrantOwner(grant: SubclassSkillGrant): string {
	return grant.subclass ?? grant.featureName ?? grant.className
}

/** How a skill's proficiency source names the grant. */
export function subclassSkillGrantSource(grant: SubclassSkillGrant): string {
	return grant.subclass ? `subclass (${grant.subclass})` : `${grant.className} (${grant.featureName ?? ''})`
}

export const SUBCLASS_LANGUAGE_SOURCES: ReadonlySet<string> = new Set(SUBCLASS_SKILL_GRANTS.flatMap((grant) => (grant.choice?.orLanguage ? [grant.choice.orLanguage] : [])))

export function subclassSkillGrantsFor(classes: readonly ClassRef[]): SubclassSkillGrant[] {
	return SUBCLASS_SKILL_GRANTS.filter((grant) =>
		classes.some((cls) => cls.className === grant.className && cls.classSource === 'XPHB' && (!grant.subclass || cls.subclass === grant.subclass) && cls.level >= grant.level),
	)
}

/** The skills a grant can still teach. An Expertise pick is worth taking on a skill held elsewhere (D203), so nothing is held against it. */
export function openSubclassSkills(choice: NonNullable<SubclassSkillGrant['choice']>, skills: readonly CharacterSubclassSkill[], heldSkills: readonly string[]): string[] {
	const taken = new Set([...(choice.expertise ? [] : heldSkills), ...skills.filter((pick) => !choice.expertise && pick.grantedBy !== choice.grantedBy).map((pick) => pick.name)])
	return choice.from.filter((name) => !taken.has(name))
}

/** The picks a grant owes: a short list the character already knows from elsewhere leaves fewer, or none. A language is always left. */
export function owedSubclassSkillCount(grant: SubclassSkillGrant, skills: readonly CharacterSubclassSkill[], heldSkills: readonly string[]): number {
	if (!grant.choice || grant.choice.orLanguage) return subclassSkillChoiceCount(grant)
	return Math.min(subclassSkillChoiceCount(grant), openSubclassSkills(grant.choice, skills, heldSkills).length)
}

/** Whether a choice grant is filled: a stored skill, or for a skill-or-language grant a stored language. */
export function isSubclassSkillChoiceMade(grant: SubclassSkillGrant, skills: readonly CharacterSubclassSkill[], languages: readonly CharacterLanguage[], heldSkills: readonly string[] = []): boolean {
	const choice = grant.choice
	if (!choice) return true
	return skills.filter((pick) => pick.grantedBy === choice.grantedBy).length >= owedSubclassSkillCount(grant, skills, heldSkills) || (choice.orLanguage !== undefined && languages.some((language) => language.grantedBy === choice.orLanguage))
}

/** The grants whose fixed skill or stored pick gives `skill`. */
export function subclassSkillGrantsGiving(skill: string, character: Character): SubclassSkillGrant[] {
	return subclassSkillGrantsFor(character.classes).filter(
		(grant) => grant.fixed?.includes(skill) || (grant.choice && (character.subclassSkills ?? []).some((pick) => pick.grantedBy === grant.choice?.grantedBy && pick.name === skill)),
	)
}

/** The subclasses (or class features) whose fixed grant or stored pick gives `skill`. */
export function subclassSkillSourceNames(skill: string, character: Character): string[] {
	return subclassSkillGrantsGiving(skill, character).map(subclassSkillGrantOwner)
}

/** Skills a subclass gives expertise in outright (Scout) or through its own pick (Knowledge Domain) — never offered by an expertise picker. */
export function subclassExpertiseSkills(classes: readonly ClassRef[], picks: readonly CharacterSubclassSkill[] = []): string[] {
	return subclassSkillGrantsFor(classes).flatMap((grant) => [
		...(grant.expertise ? (grant.fixed ?? []) : []),
		...(grant.choice?.expertise ? picks.filter((pick) => pick.grantedBy === grant.choice?.grantedBy).map((pick) => pick.name) : []),
	])
}

/** Stored picks whose grant no longer applies (class, subclass or level changed) are dropped. */
export function keepHeldSubclassSkills(skills: readonly CharacterSubclassSkill[], grants: readonly SubclassSkillGrant[]): CharacterSubclassSkill[] {
	const held = new Set(grants.flatMap((grant) => (grant.choice ? [grant.choice.grantedBy] : [])))
	return skills.filter((pick) => held.has(pick.grantedBy))
}

/** The grantedBy keys of every subclass grant of `className`, whichever subclass — what a new subclass pick for that class invalidates (D340). */
export function classSubclassGrantSources(className: string): ReadonlySet<string> {
	return new Set(
		SUBCLASS_SKILL_GRANTS.filter((grant) => grant.className === className && grant.subclass).flatMap((grant) =>
			grant.choice ? [grant.choice.grantedBy, ...(grant.choice.orLanguage ? [grant.choice.orLanguage] : [])] : [],
		),
	)
}

/** The same for a skill-or-language grant's language. */
export function keepHeldSubclassLanguages(languages: readonly CharacterLanguage[], grants: readonly SubclassSkillGrant[]): CharacterLanguage[] {
	const held = new Set<string>(grants.flatMap((grant) => (grant.choice?.orLanguage ? [grant.choice.orLanguage] : [])))
	return languages.filter((language) => held.has(language.grantedBy))
}
