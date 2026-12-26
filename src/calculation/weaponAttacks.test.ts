import { describe, expect, it } from 'vitest'
import type { Character } from '../storage/character'
import type { WeaponProficiencyGrant } from '../weapons/weaponProficiency'
import { noMagicBonus, resolveMagicBonus, type MagicBonus } from './magicBonus'
import { computeAttacksPerAction, computeWeaponAttacks, UNARMED_STRIKE_KEY, type HeldWeapon, type ResolvedWeapon, type WeaponAttack } from './weaponAttacks'

/** STR 16 (+3), DEX 14 (+2), PB +2 at level 1. */
const scores: Character['abilityScores'] = {
	method: 'standardArray',
	scores: { strength: 16, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 },
}

/** DEX 18 (+4) beats STR 12 (+1) — the finesse default. */
const nimbleScores: Character['abilityScores'] = {
	method: 'standardArray',
	scores: { strength: 12, dexterity: 18, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 },
}

function character(className: string, level: number, abilityScores = scores): Character {
	return {
		id: '1',
		name: className,
		classes: [{ className, classSource: 'XPHB', subclass: null, level }],
		abilityScores,
	}
}

/* Field values copied from items.json via scripts/investigate-weapon-attack-fields.js. */
const longsword: ResolvedWeapon = {
	name: 'Longsword',
	source: 'XPHB',
	typeCode: 'M',
	weaponCategory: 'martial',
	dmg1: '1d8',
	dmg2: '1d10',
	dmgTypeFull: 'slashing',
	propertyFull: ['Versatile'],
	masteryFull: ['Sap'],
}

const rapier: ResolvedWeapon = {
	name: 'Rapier',
	source: 'XPHB',
	typeCode: 'M',
	weaponCategory: 'martial',
	dmg1: '1d8',
	dmgTypeFull: 'piercing',
	propertyFull: ['Finesse'],
	masteryFull: ['Vex'],
}

const javelin: ResolvedWeapon = {
	name: 'Javelin',
	source: 'XPHB',
	typeCode: 'M',
	weaponCategory: 'simple',
	dmg1: '1d6',
	dmgTypeFull: 'piercing',
	propertyFull: ['Thrown'],
	masteryFull: ['Slow'],
	range: '30/120',
}

const shortbow: ResolvedWeapon = {
	name: 'Shortbow',
	source: 'XPHB',
	typeCode: 'R',
	weaponCategory: 'simple',
	dmg1: '1d6',
	dmgTypeFull: 'piercing',
	propertyFull: ['Ammunition', 'Two-Handed'],
	masteryFull: ['Vex'],
	range: '80/320',
}

/** Simple Melee, not Finesse — a Monk weapon with no choice to make. */
const quarterstaff: ResolvedWeapon = {
	name: 'Quarterstaff',
	source: 'XPHB',
	typeCode: 'M',
	weaponCategory: 'simple',
	dmg1: '1d6',
	dmg2: '1d8',
	dmgTypeFull: 'bludgeoning',
	propertyFull: ['Versatile'],
	masteryFull: ['Topple'],
}

/** Simple Melee AND Finesse — a Monk weapon that keeps its selector. */
const dagger: ResolvedWeapon = {
	name: 'Dagger',
	source: 'XPHB',
	typeCode: 'M',
	weaponCategory: 'simple',
	dmg1: '1d4',
	dmgTypeFull: 'piercing',
	propertyFull: ['Finesse', 'Light', 'Thrown'],
	masteryFull: ['Nick'],
	range: '20/60',
}

const martialGrants: WeaponProficiencyGrant[] = [
	{ kind: 'category', category: 'simple' },
	{ kind: 'category', category: 'martial' },
]

function held(
	weapon: ResolvedWeapon,
	chosenAbility: HeldWeapon['chosenAbility'] = null,
	magicBonus: MagicBonus = noMagicBonus(weapon.name),
	grip: HeldWeapon['grip'] = 'one-handed',
): HeldWeapon {
	return { key: `${weapon.name}|${weapon.source}`, name: weapon.name, source: weapon.source, weapon, chosenAbility, magicBonus, grip }
}

function attackNamed(attacks: WeaponAttack[], name: string): WeaponAttack {
	const found = attacks.find((attack) => attack.name === name)
	if (!found) throw new Error(`no attack named ${name}`)
	return found
}

function toHitOf(attack: WeaponAttack): number | string {
	return attack.toHit.status === 'known' ? attack.toHit.value : attack.toHit.reason
}

function damageTextOf(attack: WeaponAttack): string | null {
	return attack.damage.status === 'known' ? attack.damage.value.text : null
}

describe('computeWeaponAttacks — proficiency', () => {
	it('adds the proficiency bonus for a fighter proficient with a longsword', () => {
		const attacks = computeWeaponAttacks(character('Fighter', 1), [held(longsword)], martialGrants)
		const attack = attackNamed(attacks, 'Longsword')
		expect(toHitOf(attack)).toBe(5)
		expect(attack.toHit.status === 'known' && attack.toHit.breakdown).toEqual([
			{ source: 'strength modifier', amount: 3 },
			{ source: 'proficiency bonus', amount: 2 },
		])
		expect(attack.notes).not.toContain('Not proficient — no proficiency bonus on the attack roll')
	})

	it('withholds the proficiency bonus from a wizard holding the same longsword, and says why', () => {
		const wizardGrants: WeaponProficiencyGrant[] = [{ kind: 'category', category: 'simple' }]
		const attacks = computeWeaponAttacks(character('Wizard', 1), [held(longsword)], wizardGrants)
		const attack = attackNamed(attacks, 'Longsword')
		expect(toHitOf(attack)).toBe(3)
		expect(attack.toHit.status === 'known' && attack.toHit.breakdown[1]).toEqual({
			source: 'proficiency bonus',
			amount: 0,
			note: 'not proficient with Longsword',
		})
		expect(attack.notes).toContain('Not proficient — no proficiency bonus on the attack roll')
		// Damage never takes the proficiency bonus either way (SPEC section B).
		expect(damageTextOf(attack)).toBe('1d8 + 3 slashing')
	})
})

describe('computeWeaponAttacks — a custom item’s weapon attack/damage bonus (R14a1)', () => {
	const itemBonuses = { attack: [{ source: 'Band of Aim', amount: 1 }], damage: [{ source: 'Band of Aim', amount: 2 }] }

	it('reaches every weapon row, melee and ranged, as its own line — the damage text included', () => {
		const attacks = computeWeaponAttacks(character('Fighter', 1), [held(longsword), held(shortbow)], martialGrants, [], null, itemBonuses)
		const sword = attackNamed(attacks, 'Longsword')
		expect(toHitOf(sword)).toBe(6)
		expect(sword.toHit.status === 'known' && sword.toHit.breakdown).toContainEqual({ source: 'Band of Aim', amount: 1 })
		expect(damageTextOf(sword)).toBe('1d8 + 5 slashing')
		expect(sword.damage.status === 'known' && sword.damage.breakdown).toContainEqual({ source: 'Band of Aim', amount: 2 })
		// DEX +2, PB +2, item +1; damage DEX +2, item +2.
		expect(toHitOf(attackNamed(attacks, 'Shortbow'))).toBe(5)
		expect(damageTextOf(attackNamed(attacks, 'Shortbow'))).toBe('1d6 + 4 piercing')
	})

	it('leaves the Unarmed Strike alone (D216)', () => {
		const unarmed = attackNamed(computeWeaponAttacks(character('Fighter', 1), [], martialGrants, [], null, itemBonuses), 'Unarmed Strike')
		expect(toHitOf(unarmed)).toBe(5)
		expect(damageTextOf(unarmed)).toBe('4 bludgeoning')
	})
})

describe('computeWeaponAttacks — magic bonuses (slice e)', () => {
	const own = (name: string, bonus: number, requiresAttunement = false, attuned = false) =>
		resolveMagicBonus({ name, itemBonus: bonus, playerBonus: null, requiresAttunement, attuned })

	it('a weapon bonus from the data reaches BOTH the attack roll and the damage roll', () => {
		const attacks = computeWeaponAttacks(character('Fighter', 1), [held(longsword, null, own('Longsword', 1))], martialGrants)
		const attack = attackNamed(attacks, 'Longsword +1')
		expect(toHitOf(attack)).toBe(6)
		expect(attack.toHit.status === 'known' && attack.toHit.breakdown).toEqual([
			{ source: 'strength modifier', amount: 3 },
			{ source: 'proficiency bonus', amount: 2 },
			{ source: "magic bonus (Longsword's own)", amount: 1 },
		])
		expect(damageTextOf(attack)).toBe('1d8 + 4 slashing')
	})

	it('a bonus the player set applies to a plain weapon', () => {
		const bonus = resolveMagicBonus({ name: 'Longsword', itemBonus: null, playerBonus: 2, requiresAttunement: false, attuned: false })
		const attack = attackNamed(computeWeaponAttacks(character('Fighter', 1), [held(longsword, null, bonus)], martialGrants), 'Longsword +2')
		expect(toHitOf(attack)).toBe(7)
		expect(damageTextOf(attack)).toBe('1d8 + 5 slashing')
	})

	it('a player-set bonus replaces the weapon’s own instead of adding to it, and the breakdown says so', () => {
		const bonus = resolveMagicBonus({ name: 'Longsword', itemBonus: 1, playerBonus: 1, requiresAttunement: false, attuned: false })
		const attack = attackNamed(computeWeaponAttacks(character('Fighter', 1), [held(longsword, null, bonus)], martialGrants), 'Longsword +1')
		expect(toHitOf(attack)).toBe(6)
		expect(
			attack.toHit.status === 'known' && attack.toHit.breakdown.find((row) => row.source === "magic bonus (Longsword's own)")?.note,
		).toBe('considered (+1) — not applied: replaced by the +1 set on this item')
	})

	it('withholds the bonus while the weapon is not attuned and applies it once it is (D76)', () => {
		const withheld = attackNamed(
			computeWeaponAttacks(character('Fighter', 1), [held(longsword, null, own('Longsword', 3, true, false))], martialGrants),
			'Longsword +3',
		)
		expect(toHitOf(withheld)).toBe(5)
		expect(damageTextOf(withheld)).toBe('1d8 + 3 slashing')

		const applied = attackNamed(
			computeWeaponAttacks(character('Fighter', 1), [held(longsword, null, own('Longsword', 3, true, true))], martialGrants),
			'Longsword +3',
		)
		expect(toHitOf(applied)).toBe(8)
		expect(damageTextOf(applied)).toBe('1d8 + 6 slashing')
	})
})

describe('computeWeaponAttacks — pact weapon (D401)', () => {
	const both = { improvedPactWeapon: true, lifedrinker: true }
	const pact = (weapon: ResolvedWeapon, magicBonus?: MagicBonus): HeldWeapon => ({ ...held(weapon, null, magicBonus), pactWeapon: true })

	it('Improved Pact Weapon adds +1 to hit and damage on the marked weapon only, as its own line', () => {
		const attacks = computeWeaponAttacks(character('Warlock', 9), [pact(longsword), held(dagger)], martialGrants, [], null, undefined, [], { improvedPactWeapon: true, lifedrinker: false })
		const sword = attackNamed(attacks, 'Longsword')
		expect(toHitOf(sword)).toBe(8)
		expect(sword.toHit.status === 'known' && sword.toHit.breakdown).toContainEqual({ source: 'Improved Pact Weapon', amount: 1 })
		expect(damageTextOf(sword)).toBe('1d8 + 4 slashing')
		expect(sword.damage.status === 'known' && sword.damage.breakdown).toContainEqual({ source: 'Improved Pact Weapon', amount: 1 })
		expect(toHitOf(attackNamed(attacks, 'Dagger'))).toBe(7)
		expect(damageTextOf(attackNamed(attacks, 'Dagger'))).toBe('1d4 + 3 piercing')
	})

	it('Improved Pact Weapon gives nothing to a weapon that already has a magic bonus, and says so', () => {
		const bonus = resolveMagicBonus({ name: 'Longsword', itemBonus: 1, playerBonus: null, requiresAttunement: false, attuned: false })
		const sword = attackNamed(computeWeaponAttacks(character('Warlock', 9), [pact(longsword, bonus)], martialGrants, [], null, undefined, [], both), 'Longsword +1')
		expect(toHitOf(sword)).toBe(8)
		expect(sword.toHit.status === 'known' && sword.toHit.breakdown.find((row) => row.source === 'Improved Pact Weapon')?.amount).toBe(0)
		expect(damageTextOf(sword)).toBe('1d8 + 4 slashing + 1d6 Necrotic, Psychic, or Radiant')
	})

	it('Lifedrinker adds its dice to the marked weapon’s damage text only, never to the modifier', () => {
		const attacks = computeWeaponAttacks(character('Warlock', 9), [pact(longsword), held(dagger)], martialGrants, [], null, undefined, [], { improvedPactWeapon: false, lifedrinker: true })
		const sword = attackNamed(attacks, 'Longsword')
		expect(damageTextOf(sword)).toBe('1d8 + 3 slashing + 1d6 Necrotic, Psychic, or Radiant')
		expect(sword.damage.status === 'known' && sword.damage.value.modifier).toBe(3)
		const daggerDamage = attackNamed(attacks, 'Dagger').damage
		expect(daggerDamage.status === 'known' && daggerDamage.value.extraDamage).toBeUndefined()
	})

	it('changes nothing when no weapon is marked', () => {
		const attacks = computeWeaponAttacks(character('Warlock', 9), [held(longsword)], martialGrants, [], null, undefined, [], both)
		expect(damageTextOf(attackNamed(attacks, 'Longsword'))).toBe('1d8 + 3 slashing')
		expect(toHitOf(attackNamed(attacks, 'Longsword'))).toBe(7)
	})

	it('Improved Pact Weapon and Lifedrinker together: +1 in the modifier, the 1d6 only in the text and the roll note (D408)', () => {
		const sword = attackNamed(computeWeaponAttacks(character('Warlock', 9), [pact(longsword)], martialGrants, [], null, undefined, [], both), 'Longsword')
		expect(toHitOf(sword)).toBe(8)
		expect(damageTextOf(sword)).toBe('1d8 + 4 slashing + 1d6 Necrotic, Psychic, or Radiant')
		expect(sword.damage.status === 'known' && sword.damage.value.rollNote).toBe('+ 1d6 Lifedrinker (roll separately)')
	})

	it('an unattuned weapon whose own bonus is withheld gets the Improved Pact Weapon +1 instead (D453)', () => {
		const bonus = resolveMagicBonus({ name: 'Longsword', itemBonus: 1, playerBonus: null, requiresAttunement: true, attuned: false })
		const sword = attackNamed(computeWeaponAttacks(character('Warlock', 9), [pact(longsword, bonus)], martialGrants, [], null, undefined, [], both), 'Longsword +1')
		expect(toHitOf(sword)).toBe(8)
		expect(sword.toHit.status === 'known' && sword.toHit.breakdown).toContainEqual({ source: 'Improved Pact Weapon', amount: 1 })
		expect(damageTextOf(sword)).toBe('1d8 + 4 slashing + 1d6 Necrotic, Psychic, or Radiant')
	})

	it('a marked Longbow with Improved Pact Weapon and Bracers of Archery adds both (+1 and +2)', () => {
		const longbow: ResolvedWeapon = { ...shortbow, name: 'Longbow', weaponCategory: 'martial', dmg1: '1d8' }
		const bracers = [{ source: 'Bracers of Archery', amount: 2 }]
		const run = (marked: boolean) => attackNamed(computeWeaponAttacks(character('Warlock', 9), [marked ? pact(longbow) : held(longbow)], martialGrants, [], null, undefined, [], both, bracers), 'Longbow')
		const plain = run(false)
		const marked = run(true)
		expect(marked.damage.status === 'known' && plain.damage.status === 'known' && marked.damage.value.modifier - plain.damage.value.modifier).toBe(1)
		expect(marked.damage.status === 'known' && marked.damage.breakdown).toEqual(expect.arrayContaining([{ source: 'Bracers of Archery', amount: 2 }, { source: 'Improved Pact Weapon', amount: 1 }]))
		expect(toHitOf(marked)).toBe(Number(toHitOf(plain)) + 1)
	})

	it('a marked ranged weapon is no pact weapon without Improved Pact Weapon, nor with it outside its four bows and crossbows (D408)', () => {
		const sling: ResolvedWeapon = { ...shortbow, name: 'Sling', dmg1: '1d4', dmgTypeFull: 'bludgeoning' }
		const noIpw = attackNamed(computeWeaponAttacks(character('Warlock', 9), [pact(shortbow)], martialGrants, [], null, undefined, [], { improvedPactWeapon: false, lifedrinker: true }), 'Shortbow')
		expect(noIpw.damage.status === 'known' && noIpw.damage.value.extraDamage).toBeUndefined()
		const slingAttack = attackNamed(computeWeaponAttacks(character('Warlock', 9), [pact(sling)], martialGrants, [], null, undefined, [], both), 'Sling')
		expect(slingAttack.damage.status === 'known' && slingAttack.damage.breakdown.some((row) => row.source === 'Improved Pact Weapon' || row.source === 'Lifedrinker')).toBe(false)
	})
})

describe('computeWeaponAttacks — pact weapon uses Charisma (D417)', () => {
	/** STR 16 (+3), DEX 14 (+2), CHA 18 (+4) — the Hexadin. */
	const hexadin: Character['abilityScores'] = {
		method: 'standardArray',
		scores: { strength: 16, dexterity: 14, constitution: 13, intelligence: 8, wisdom: 10, charisma: 18 },
	}
	const none = { improvedPactWeapon: false, lifedrinker: false }
	const run = (row: HeldWeapon, abilityScores = hexadin) => attackNamed(computeWeaponAttacks(character('Warlock', 9, abilityScores), [row], martialGrants, [], null, undefined, [], none), row.name)
	const pact = (weapon: ResolvedWeapon, chosen: HeldWeapon['chosenAbility'] = null): HeldWeapon => ({ ...held(weapon, chosen), pactWeapon: true })

	it('D421: with no weapon grants the pact Longsword is still proficient (PB +3 at level 5), the unmarked one is not', () => {
		const run5 = (row: HeldWeapon) => attackNamed(computeWeaponAttacks(character('Warlock', 5, hexadin), [row], [], [], null, undefined, [], none), row.name)
		const marked = run5(pact(longsword, 'strength'))
		expect(toHitOf(marked)).toBe(6)
		expect(marked.toHit.status === 'known' && marked.toHit.breakdown).toContainEqual({ source: 'proficiency bonus', amount: 3, note: 'Pact of the Blade' })
		expect(marked.notes.join(' ')).not.toContain('Not proficient')
		expect(toHitOf(run5(held(longsword, null)))).toBe(3)
	})

	it('a pact Longsword defaults to Charisma when it is highest: +7 becomes +8, and the breakdown names the pact', () => {
		const sword = run(pact(longsword))
		expect(sword.abilityChoice).toEqual({ using: 'charisma', options: ['strength', 'charisma'], isDefault: true })
		expect(toHitOf(sword)).toBe(8)
		expect(sword.toHit.status === 'known' && sword.toHit.breakdown[0]).toEqual({ source: 'charisma modifier (Pact of the Blade)', amount: 4 })
		expect(damageTextOf(sword)).toBe('1d8 + 4 slashing')
		expect(sword.damage.status === 'known' && sword.damage.breakdown).toContainEqual({ source: 'charisma modifier (Pact of the Blade)', amount: 4 })
	})

	it('a stored Strength pick switches back to Strength', () => {
		const sword = run(pact(longsword, 'strength'))
		expect(sword.abilityChoice).toEqual({ using: 'strength', options: ['strength', 'charisma'], isDefault: false })
		expect(toHitOf(sword)).toBe(7)
		expect(damageTextOf(sword)).toBe('1d8 + 3 slashing')
	})

	it('defaults to Strength when Strength is higher than Charisma', () => {
		const sword = run(pact(longsword), scores)
		expect(sword.abilityChoice).toEqual({ using: 'strength', options: ['strength', 'charisma'], isDefault: true })
	})

	it('a pact Finesse weapon offers all three', () => {
		expect(run(pact(rapier)).abilityChoice?.options).toEqual(['strength', 'dexterity', 'charisma'])
	})

	it('the same Longsword without the mark has no choice, and a stored Charisma pick is ignored', () => {
		expect(run(held(longsword)).abilityChoice).toBeNull()
		expect(toHitOf(run(held(longsword, 'charisma')))).toBe(7)
		const rapierAttack = run(held(rapier, 'charisma'))
		expect(rapierAttack.abilityChoice).toEqual({ using: 'strength', options: ['strength', 'dexterity'], isDefault: true })
	})

	it('a marked ranged weapon that cannot be a pact weapon gets no Charisma (D408)', () => {
		expect(run(pact(shortbow)).abilityChoice).toBeNull()
	})
})

describe('computeWeaponAttacks — Bracers of Archery (D402)', () => {
	const bracers = [{ source: 'Bracers of Archery', amount: 2 }]
	const longbow: ResolvedWeapon = { ...shortbow, name: 'Longbow', weaponCategory: 'martial', dmg1: '1d8' }
	const modifierOf = (attack: WeaponAttack) => (attack.damage.status === 'known' ? attack.damage.value.modifier : NaN)
	const run = (weapons: ResolvedWeapon[], withBracers: boolean) =>
		computeWeaponAttacks(character('Fighter', 1), weapons.map((weapon) => held(weapon)), martialGrants, [], null, undefined, [], undefined, withBracers ? bracers : [])

	it('adds a named +2 damage line to the Longbow and the Shortbow only', () => {
		const base = run([longbow, shortbow, longsword], false)
		const withBracers = run([longbow, shortbow, longsword], true)
		for (const name of ['Longbow', 'Shortbow']) {
			const attack = attackNamed(withBracers, name)
			expect(modifierOf(attack)).toBe(modifierOf(attackNamed(base, name)) + 2)
			expect(attack.damage.status === 'known' && attack.damage.breakdown).toContainEqual({ source: 'Bracers of Archery', amount: 2 })
		}
		expect(modifierOf(attackNamed(withBracers, 'Longsword'))).toBe(modifierOf(attackNamed(base, 'Longsword')))
	})
})

describe('computeWeaponAttacks — finesse', () => {
	it('defaults to whichever of Strength and Dexterity is higher', () => {
		const strong = attackNamed(computeWeaponAttacks(character('Rogue', 1), [held(rapier)], martialGrants), 'Rapier')
		expect(strong.abilityChoice).toEqual({ using: 'strength', options: ['strength', 'dexterity'], isDefault: true })
		expect(toHitOf(strong)).toBe(5)

		const nimble = attackNamed(computeWeaponAttacks(character('Rogue', 1, nimbleScores), [held(rapier)], martialGrants), 'Rapier')
		expect(nimble.abilityChoice).toEqual({ using: 'dexterity', options: ['strength', 'dexterity'], isDefault: true })
		expect(toHitOf(nimble)).toBe(6)
		expect(damageTextOf(nimble)).toBe('1d8 + 4 piercing')
	})

	it('uses the player’s stored pick over the default, and marks it as no longer the default', () => {
		const switched = attackNamed(computeWeaponAttacks(character('Rogue', 1, nimbleScores), [held(rapier, 'strength')], martialGrants), 'Rapier')
		expect(switched.abilityChoice).toEqual({ using: 'strength', options: ['strength', 'dexterity'], isDefault: false })
		expect(toHitOf(switched)).toBe(3)
		expect(damageTextOf(switched)).toBe('1d8 + 1 piercing')
	})

	it('offers no choice on a weapon without Finesse', () => {
		expect(attackNamed(computeWeaponAttacks(character('Fighter', 1), [held(longsword)], martialGrants), 'Longsword').abilityChoice).toBeNull()
	})
})

describe('computeWeaponAttacks — weapon properties', () => {
	/* Slice b-fix: the die follows the grip, rather than both being printed and neither being the weapon's damage. */
	it('a versatile weapon rolls dmg1 in one hand and dmg2 in two, and says which', () => {
		const oneHanded = attackNamed(computeWeaponAttacks(character('Fighter', 1), [held(longsword)], martialGrants), 'Longsword')
		expect(damageTextOf(oneHanded)).toBe('1d8 + 3 slashing')
		expect(oneHanded.damage.status === 'known' && oneHanded.damage.value.grip).toBe('one-handed')
		expect(oneHanded.damage.status === 'known' && oneHanded.damage.breakdown).toEqual([
			{ source: 'Longsword damage dice', amount: 0, note: '1d8' },
			{ source: 'strength modifier', amount: 3 },
			{ source: 'Versatile', amount: 0, note: 'held in one hand' },
		])

		const twoHanded = attackNamed(
			computeWeaponAttacks(character('Fighter', 1), [held(longsword, null, noMagicBonus('Longsword'), 'two-handed')], martialGrants),
			'Longsword',
		)
		expect(damageTextOf(twoHanded)).toBe('1d10 + 3 slashing')
		expect(twoHanded.damage.status === 'known' && twoHanded.damage.value.grip).toBe('two-handed')
		expect(twoHanded.damage.status === 'known' && twoHanded.damage.breakdown).toContainEqual({ source: 'Versatile', amount: 0, note: 'held in two hands' })
	})

	it('a weapon without Versatile has no grip and ignores one stored on the row', () => {
		const attack = attackNamed(
			computeWeaponAttacks(character('Fighter', 1), [held(javelin, null, noMagicBonus('Javelin'), 'two-handed')], martialGrants),
			'Javelin',
		)
		expect(attack.damage.status === 'known' && attack.damage.value.grip).toBeNull()
		expect(damageTextOf(attack)).toBe('1d6 + 3 piercing')
	})

	it('shows a thrown weapon’s range as the data writes it, and a plain melee weapon none', () => {
		const attacks = computeWeaponAttacks(character('Fighter', 1), [held(javelin), held(longsword)], martialGrants)
		expect(attackNamed(attacks, 'Javelin').range).toBe('30/120')
		expect(attackNamed(attacks, 'Longsword').range).toBeNull()
	})

	it('attacks with Dexterity with a ranged weapon and lists its mastery and properties', () => {
		const fighter = { ...character('Fighter', 1), masteries: [{ name: 'Shortbow' }] }
		const attack = attackNamed(computeWeaponAttacks(fighter, [held(shortbow)], martialGrants), 'Shortbow')
		expect(toHitOf(attack)).toBe(4)
		expect(damageTextOf(attack)).toBe('1d6 + 2 piercing')
		expect(attack.range).toBe('80/320')
		expect(attack.notes).toEqual(['Mastery: Vex', 'Properties: Ammunition, Two-Handed'])
	})

	it('R5a (D181): notes the mastery only for a weapon kind the character has mastered', () => {
		const fighter = { ...character('Fighter', 1), masteries: [{ name: 'Longsword', level: 1 }] }
		const attacks = computeWeaponAttacks(fighter, [held(longsword), held(rapier)], martialGrants)
		expect(attackNamed(attacks, 'Longsword').notes).toEqual(['Mastery: Sap', 'Properties: Versatile'])
		expect(attackNamed(attacks, 'Rapier').notes).toEqual(['Properties: Finesse'])
	})

	it('R5a (D181): a character with no masteries gets no Mastery note at all', () => {
		const attack = attackNamed(computeWeaponAttacks(character('Wizard', 1), [held(shortbow)], []), 'Shortbow')
		expect(attack.notes.some((note) => note.startsWith('Mastery'))).toBe(false)
	})
})

describe('computeWeaponAttacks — unarmed strike', () => {
	it('is always present, proficient, and does 1 + Strength bludgeoning', () => {
		const attacks = computeWeaponAttacks(character('Fighter', 1), [], [])
		expect(attacks).toHaveLength(1)
		const unarmed = attacks[0]
		expect(unarmed.key).toBe(UNARMED_STRIKE_KEY)
		expect(unarmed.name).toBe('Unarmed Strike')
		expect(toHitOf(unarmed)).toBe(5)
		expect(damageTextOf(unarmed)).toBe('4 bludgeoning')
		expect(unarmed.notes).toEqual([])
	})

	it('takes the Monk’s Martial Arts die in place of the flat 1', () => {
		const attacks = computeWeaponAttacks(character('Monk', 5), [], [], [], '1d8')
		const unarmed = attacks[0]
		expect(damageTextOf(unarmed)).toBe('1d8 + 3 bludgeoning')
		expect(unarmed.damage.status === 'known' && unarmed.damage.breakdown[0]).toEqual({ source: 'Martial Arts die', amount: 0, note: '1d8' })
		expect(unarmed.notes).toEqual(['Martial Arts die (Monk): 1d8'])
	})

	it('comes last, after the weapons in hand', () => {
		const attacks = computeWeaponAttacks(character('Fighter', 1), [held(longsword)], martialGrants)
		expect(attacks.map((attack) => attack.name)).toEqual(['Longsword', 'Unarmed Strike'])
	})
})

describe('computeWeaponAttacks — Martial Arts ability (D77)', () => {
	/** A level-1 Monk: PB +2, and DEX 18 (+4) over STR 12 (+1) with nimbleScores. */
	const monkDie = '1d6'

	it('a Monk with Dexterity higher uses it for the Unarmed Strike, and the breakdown says why', () => {
		const unarmed = attackNamed(computeWeaponAttacks(character('Monk', 1, nimbleScores), [], martialGrants, [], monkDie), 'Unarmed Strike')
		expect(toHitOf(unarmed)).toBe(6)
		expect(damageTextOf(unarmed)).toBe('1d6 + 4 bludgeoning')
		expect(unarmed.abilityChoice).toBeNull()
		expect(unarmed.toHit.status === 'known' && unarmed.toHit.breakdown[0]).toEqual({ source: 'dexterity modifier (Martial Arts)', amount: 4 })
		expect(unarmed.damage.status === 'known' && unarmed.damage.breakdown[1]).toEqual({ source: 'dexterity modifier (Martial Arts)', amount: 4 })
	})

	it('uses Dexterity for a non-Finesse Monk weapon with no selector', () => {
		const qs = attackNamed(computeWeaponAttacks(character('Monk', 1, nimbleScores), [held(quarterstaff)], martialGrants, [], monkDie), 'Quarterstaff')
		expect(qs.abilityChoice).toBeNull()
		expect(toHitOf(qs)).toBe(6)
		expect(damageTextOf(qs)).toBe('1d6 + 4 bludgeoning')
		expect(qs.toHit.status === 'known' && qs.toHit.breakdown[0]).toEqual({ source: 'dexterity modifier (Martial Arts)', amount: 4 })
	})

	it('keeps the selector on a Finesse Monk weapon, defaulting to the higher ability', () => {
		const dg = attackNamed(computeWeaponAttacks(character('Monk', 1, nimbleScores), [held(dagger)], martialGrants, [], monkDie), 'Dagger')
		expect(dg.abilityChoice).toEqual({ using: 'dexterity', options: ['strength', 'dexterity'], isDefault: true })
		expect(toHitOf(dg)).toBe(6)
		// Finesse framing — the selector explains the choice, so the contribution is bare.
		expect(dg.damage.status === 'known' && dg.damage.breakdown[1]).toEqual({ source: 'dexterity modifier', amount: 4 })
	})

	it('falls back to Strength when the Monk’s Strength is higher', () => {
		const attacks = computeWeaponAttacks(character('Monk', 1, scores), [held(quarterstaff)], martialGrants, [], monkDie)
		const unarmed = attackNamed(attacks, 'Unarmed Strike')
		expect(toHitOf(unarmed)).toBe(5)
		expect(damageTextOf(unarmed)).toBe('1d6 + 3 bludgeoning')
		expect(unarmed.toHit.status === 'known' && unarmed.toHit.breakdown[0]).toEqual({ source: 'strength modifier', amount: 3 })
		const qs = attackNamed(attacks, 'Quarterstaff')
		expect(toHitOf(qs)).toBe(5)
		expect(qs.toHit.status === 'known' && qs.toHit.breakdown[0]).toEqual({ source: 'strength modifier', amount: 3 })
	})

	it('leaves a Martial Melee weapon without Light on Strength in a Monk’s hands', () => {
		const ls = attackNamed(computeWeaponAttacks(character('Monk', 1, nimbleScores), [held(longsword)], martialGrants, [], monkDie), 'Longsword')
		expect(ls.abilityChoice).toBeNull()
		expect(toHitOf(ls)).toBe(3)
		expect(ls.toHit.status === 'known' && ls.toHit.breakdown[0]).toEqual({ source: 'strength modifier', amount: 1 })
	})

	it('leaves a non-Monk holding a Quarterstaff on Strength', () => {
		const qs = attackNamed(computeWeaponAttacks(character('Fighter', 1, nimbleScores), [held(quarterstaff)], martialGrants), 'Quarterstaff')
		expect(qs.abilityChoice).toBeNull()
		expect(toHitOf(qs)).toBe(3)
		expect(qs.toHit.status === 'known' && qs.toHit.breakdown[0]).toEqual({ source: 'strength modifier', amount: 1 })
	})

	it('lets an explicit stored pick beat the Martial Arts default on a Finesse Monk weapon', () => {
		const dg = attackNamed(computeWeaponAttacks(character('Monk', 1, nimbleScores), [held(dagger, 'strength')], martialGrants, [], monkDie), 'Dagger')
		expect(dg.abilityChoice).toEqual({ using: 'strength', options: ['strength', 'dexterity'], isDefault: false })
		expect(toHitOf(dg)).toBe(3)
		// A3: the Martial Arts die (1d6) replaces the Dagger's 1d4.
		expect(damageTextOf(dg)).toBe('1d6 + 1 piercing')
	})

	it('a ranged Kensei weapon stays on Dexterity even when Strength is higher (D453)', () => {
		const longbow: ResolvedWeapon = { ...shortbow, name: 'Longbow', weaponCategory: 'martial', dmg1: '1d8' }
		const kensei: Character = { ...character('Monk', 3, scores), classes: [{ className: 'Monk', classSource: 'XPHB', subclass: 'Way of the Kensei', level: 3 }], kenseiWeapons: [{ name: 'Longbow', level: 3 }] }
		const bow = attackNamed(computeWeaponAttacks(kensei, [held(longbow)], martialGrants, [], monkDie), 'Longbow')
		expect(bow.abilityChoice).toBeNull()
		expect(toHitOf(bow)).toBe(4)
		expect(damageTextOf(bow)).toBe('1d8 + 2 piercing')
		expect(bow.toHit.status === 'known' && bow.toHit.breakdown[0]).toEqual({ source: 'dexterity modifier', amount: 2 })
		const stored = computeWeaponAttacks(kensei, [held(longbow, 'strength')], martialGrants, [], monkDie)[0]
		expect(toHitOf(stored)).toBe(4)
		const pactBow = computeWeaponAttacks(kensei, [{ ...held(longbow), pactWeapon: true }], martialGrants, [], monkDie, undefined, [], { improvedPactWeapon: true, lifedrinker: false })[0]
		expect(pactBow.abilityChoice?.options).toEqual(['dexterity', 'charisma'])
	})

	it('honours a stored pick on a non-Finesse Monk weapon even though no selector is shown', () => {
		const qs = attackNamed(computeWeaponAttacks(character('Monk', 1, nimbleScores), [held(quarterstaff, 'strength')], martialGrants, [], monkDie), 'Quarterstaff')
		expect(qs.abilityChoice).toBeNull()
		expect(toHitOf(qs)).toBe(3)
	})
})

describe('computeWeaponAttacks — missing data (D43)', () => {
	it('names a held weapon the item data does not know instead of dropping it or crashing', () => {
		const attacks = computeWeaponAttacks(
			character('Fighter', 1),
			[
				{
					key: 'Sword of Nothing|HOMEBREW',
					name: 'Sword of Nothing',
					source: 'HOMEBREW',
					weapon: null,
					chosenAbility: null,
					grip: 'one-handed',
					magicBonus: noMagicBonus('Sword of Nothing'),
				},
			],
			martialGrants,
		)
		const attack = attacks[0]
		expect(attack.name).toBe('Sword of Nothing')
		expect(attack.toHit.status).toBe('unknown')
		expect(attack.damage.status).toBe('unknown')
		expect(attack.notes).toEqual(['"Sword of Nothing" (HOMEBREW) is held but was not found in the item data.'])
		// The unarmed strike is still worked out — one bad row does not take the section with it.
		expect(attacks[1].toHit.status).toBe('known')
	})

	it('reports every attack as unresolved when ability scores have not been set', () => {
		const noScores: Character = { id: '1', name: 'Blank', classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 1 }] }
		const attacks = computeWeaponAttacks(noScores, [held(longsword)], martialGrants)
		expect(attacks.map((attack) => attack.toHit.status)).toEqual(['unknown', 'unknown'])
	})

	/*
	 * Slice e2b: every weapon in items.json carries dmg1, so only a custom one can
	 * reach here without dice. The to-hit is real and is kept; the damage says it
	 * is not set rather than printing the flat 1 the formatter would fall back to.
	 */
	it('keeps the attack line of a weapon with no damage dice, and says the damage is not set', () => {
		const undeclared: ResolvedWeapon = { name: 'Bone Blade', source: 'Custom', typeCode: 'M', weaponCategory: 'martial' }
		const attack = attackNamed(computeWeaponAttacks(character('Fighter', 1), [held(undeclared)], martialGrants), 'Bone Blade')
		expect(toHitOf(attack)).toBe(5)
		expect(attack.damage.status).toBe('unknown')
		expect(attack.notes).toContain('Bone Blade has no damage dice set, so its damage cannot be worked out.')
	})
})

/*
 * A custom weapon (slice e2b) reaches this file as an ordinary ResolvedWeapon —
 * its definition synthesised the same fields items.json carries — so what is
 * tested here is that the three rules it depends on land on one: proficiency
 * from weaponCategory, D77's ability from the type code, and D79's bonus once.
 */
describe('computeWeaponAttacks — a custom weapon (slice e2b)', () => {
	const boneBlade: ResolvedWeapon = { name: 'Bone Blade', source: 'Custom', typeCode: 'M', weaponCategory: 'martial', dmg1: '1d8', dmgTypeFull: 'slashing' }
	const boneBow: ResolvedWeapon = { name: 'Bone Bow', source: 'Custom', typeCode: 'R', weaponCategory: 'simple', dmg1: '1d6', dmgTypeFull: 'piercing' }

	it('produces an attack line with proficiency and the melee Strength rule', () => {
		const attack = attackNamed(computeWeaponAttacks(character('Fighter', 1), [held(boneBlade)], martialGrants), 'Bone Blade')
		// STR +3 and PB +2, exactly as a Longsword would give.
		expect(toHitOf(attack)).toBe(5)
		expect(damageTextOf(attack)).toBe('1d8 + 3 slashing')
		expect(attack.abilityChoice).toBeNull()
	})

	it('uses Dexterity when its declared range is ranged (D77)', () => {
		const attack = attackNamed(computeWeaponAttacks(character('Fighter', 1), [held(boneBow)], martialGrants), 'Bone Bow')
		expect(toHitOf(attack)).toBe(4)
		expect(damageTextOf(attack)).toBe('1d6 + 2 piercing')
	})

	it('withholds the proficiency bonus when it declares no weapon category', () => {
		const uncategorised: ResolvedWeapon = { ...boneBlade, weaponCategory: undefined }
		const attack = attackNamed(computeWeaponAttacks(character('Fighter', 1), [held(uncategorised)], martialGrants), 'Bone Blade')
		expect(toHitOf(attack)).toBe(3)
		expect(attack.notes).toContain('Not proficient — no proficiency bonus on the attack roll')
	})

	/* D79: the player-set bonus is the only bonus a custom weapon can have, and it reaches each roll exactly once. */
	it('applies a player-set magic bonus once to the attack roll and once to the damage', () => {
		const bonus = resolveMagicBonus({ name: 'Bone Blade', itemBonus: null, playerBonus: 1, requiresAttunement: false, attuned: false })
		const attack = attackNamed(computeWeaponAttacks(character('Fighter', 1), [held(boneBlade, null, bonus)], martialGrants), 'Bone Blade +1')
		expect(toHitOf(attack)).toBe(6)
		expect(damageTextOf(attack)).toBe('1d8 + 4 slashing')
		expect(attack.toHit.status === 'known' && attack.toHit.breakdown.filter((row) => row.source.startsWith('magic bonus'))).toHaveLength(1)
	})
})

describe('computeAttacksPerAction', () => {
	it('gives one attack to a character with no Extra Attack feature', () => {
		const result = computeAttacksPerAction(['Second Wind', 'Action Surge'])
		expect(result).toMatchObject({ status: 'known', value: 1 })
		expect(result.status === 'known' && result.breakdown).toEqual([{ source: 'the Attack action', amount: 1 }])
	})

	it('gives a fighter at level 11 three attacks and says which feature lost', () => {
		const result = computeAttacksPerAction(['Extra Attack', 'Two Extra Attacks'])
		expect(result).toMatchObject({ status: 'known', value: 3 })
		expect(result.status === 'known' && result.breakdown).toEqual([
			{ source: 'the Attack action', amount: 1 },
			{ source: 'Two Extra Attacks', amount: 2 },
			{ source: 'Extra Attack', amount: 0, note: 'considered (2 attacks) — not applied: Two Extra Attacks gives 3' },
		])
	})

	it('gives two attacks for Extra Attack alone', () => {
		expect(computeAttacksPerAction(['Extra Attack'])).toMatchObject({ status: 'known', value: 2 })
	})

	it('gives a Warlock 5 with Thirsting Blade two attacks, noted as pact weapon only (D363)', () => {
		const result = computeAttacksPerAction(['Pact Magic', 'Eldritch Invocations'], ['Pact of the Blade', 'Thirsting Blade'])
		expect(result).toMatchObject({ status: 'known', value: 2 })
		expect(result.status === 'known' && result.breakdown).toEqual([
			{ source: 'the Attack action', amount: 1 },
			{ source: 'Thirsting Blade (pact weapon only)', amount: 1 },
		])
	})

	it('gives a Warlock 12 with Thirsting and Devouring Blade three attacks; Thirsting Blade is a considered row', () => {
		const result = computeAttacksPerAction([], ['Pact of the Blade', 'Thirsting Blade', 'Devouring Blade'])
		expect(result).toMatchObject({ status: 'known', value: 3 })
		expect(result.status === 'known' && result.breakdown).toEqual([
			{ source: 'the Attack action', amount: 1 },
			{ source: 'Devouring Blade (pact weapon only)', amount: 2 },
			{ source: 'Thirsting Blade (pact weapon only)', amount: 0, note: 'considered (2 attacks) — not applied: Devouring Blade (pact weapon only) gives 3' },
		])
	})

	it('does not stack Extra Attack with Thirsting Blade for a Fighter 5 / Warlock 5', () => {
		const result = computeAttacksPerAction(['Extra Attack'], ['Pact of the Blade', 'Thirsting Blade'])
		expect(result).toMatchObject({ status: 'known', value: 2 })
		expect(result.status === 'known' && result.breakdown).toEqual([
			{ source: 'the Attack action', amount: 1 },
			{ source: 'Extra Attack', amount: 1 },
			{ source: 'Thirsting Blade (pact weapon only)', amount: 0, note: 'considered (2 attacks) — not applied: Extra Attack gives 2' },
		])
	})

	it('gives a Warlock without the invocation one attack, and ignores Devouring Blade without Thirsting Blade', () => {
		expect(computeAttacksPerAction([], ['Pact of the Blade', 'Agonizing Blast'])).toMatchObject({ status: 'known', value: 1 })
		expect(computeAttacksPerAction([], ['Devouring Blade'])).toMatchObject({ status: 'known', value: 1 })
	})
})

describe('computeWeaponAttacks — species natural weapons (D358)', () => {
	const withSpecies = (base: Character, name: string, source: string): Character => ({ ...base, species: { name, source } })

	it('Aarakocra gets a Talons row beside Unarmed Strike: 1d6 + Str slashing, proficient', () => {
		const attacks = computeWeaponAttacks(withSpecies(character('Fighter', 1), 'Aarakocra', 'MPMM'), [], martialGrants)
		const talons = attackNamed(attacks, 'Talons')
		expect(talons.key).toBe('natural-weapon-Talons')
		expect(toHitOf(talons)).toBe(5)
		expect(damageTextOf(talons)).toBe('1d6 + 3 slashing')
		expect(damageTextOf(attackNamed(attacks, 'Unarmed Strike'))).toBe('4 bludgeoning')
	})

	it('a species without a natural weapon adds no row', () => {
		expect(computeWeaponAttacks(withSpecies(character('Fighter', 1), 'Human', 'XPHB'), [], martialGrants)).toHaveLength(1)
	})

	it('a Monk uses the larger Martial Arts die and Dexterity over the species die', () => {
		const monk = withSpecies(character('Monk', 5, nimbleScores), 'Centaur', 'MPMM')
		const hooves = attackNamed(computeWeaponAttacks(monk, [], martialGrants, [], '1d8'), 'Hooves')
		expect(damageTextOf(hooves)).toBe('1d8 + 4 bludgeoning')
		expect(toHitOf(hooves)).toBe(7)
		expect(hooves.damage.status === 'known' && hooves.damage.breakdown[0]).toMatchObject({ source: 'Martial Arts die', note: '1d8 (in place of 1d6)' })
	})

	it('a Monk keeps the species die when the Martial Arts die is not larger', () => {
		const monk = withSpecies(character('Monk', 1, nimbleScores), 'Centaur', 'MPMM')
		expect(damageTextOf(attackNamed(computeWeaponAttacks(monk, [], martialGrants, [], '1d6'), 'Hooves'))).toBe('1d6 + 4 bludgeoning')
	})

	it('Lupin turns the plain Unarmed Strike slashing', () => {
		const attacks = computeWeaponAttacks(withSpecies(character('Fighter', 1), 'Lupin', 'RHW'), [], martialGrants)
		expect(damageTextOf(attackNamed(attacks, 'Unarmed Strike'))).toMatch(/slashing$/)
		expect(attacks).toHaveLength(1)
	})

	it('Shifter; Longtooth gets a fangs row noted as only while shifted', () => {
		const fangs = attackNamed(computeWeaponAttacks(withSpecies(character('Fighter', 1), 'Shifter; Longtooth', 'EFA'), [], martialGrants), 'Elongated Fangs')
		expect(damageTextOf(fangs)).toBe('1d6 + 3 piercing')
		expect(fangs.notes).toContain('only while shifted')
	})
})

describe('Battle Ready of the Battle Smith (D479)', () => {
	const smith = (level: number, intelligence: number): Character => ({
		...character('Artificer', level),
		classes: [{ className: 'Artificer', classSource: 'EFA', subclass: 'Battle Smith', level }],
		abilityScores: { method: 'roll', scores: { ...scores!.scores, intelligence } },
	})
	const row = (magic: boolean): HeldWeapon => ({ key: 'r', name: 'Longsword', source: 'XPHB', weapon: longsword, chosenAbility: null, grip: 'one-handed', magicBonus: noMagicBonus('Longsword'), ...(magic ? { magic: true } : {}) })
	const damageOf = (subject: Character, magic: boolean) => {
		const { damage } = computeWeaponAttacks(subject, [row(magic)], [])[0]!
		return damage.status === 'known' ? damage.value.modifier : null
	}

	it('uses Intelligence with a magic weapon when it is higher, from level 3', () => {
		expect(damageOf(smith(3, 18), true)).toBe(4)
		expect(damageOf(smith(3, 18), false)).toBe(3)
		expect(damageOf(smith(3, 12), true)).toBe(3)
		expect(damageOf(smith(2, 18), true)).toBe(3)
	})
})
