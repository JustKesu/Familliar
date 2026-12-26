# Report: magic items against their own text (26. 12. 2026)

Every item in items.json with a bonus, resistance, speed, sense, immunity or Advantage in its fields or text was compared with what the
sheet does. Clear bugs fixed (D482), all in one hand table `src/inventory/itemTextEffects.ts`:
- Added too much: Quarterstaff of the Acrobat +5 AC all the time, Rod of Alertness +1 AC and saves, Arrow-Catching Shield +2 against
  everything, Teeth of Dahlver-Nar +2 AC, Ring of Warmth Resistance to Cold, speed of one custom item split in two rows
- Added nothing: base AC of the Robe of the Archmagi and Barrier Tattoos; Wraps of Unarmed Power and Eldritch Claw Tattoo; steady
  climb / swim / fly speeds; Boots of Striding; Goggles of Night and other senses; condition immunities; Armor of Invulnerability,
  Sword of Kas, Book of Exalted Deeds resistances; Gloves of Thievery; Harkon's Bite checks; Axe of the Dwarvish Lords Constitution
- Stone of Good Luck (any bonus to all ability checks) did not reach Initiative
- Staff, Wooden Staff and Wand of Orcus could not be held or attacked with
- Advantage from items is written at Initiative, the skill, or under Saving Throws

Verified: typecheck, unit tests, validate-data, full e2e. New: `itemTextEffects.test.ts` (each row against the real text),
`e2e/itemTextEffects.spec.ts` (one scenario at 390 px).

Rozhodnutí v kódu:
- the Belt of Dwarvenkind's extras for non-dwarves are given to everyone: a dwarf has them from the species already
- a copy of a real item (Copy item) carries the new steady effects and drops the conditional bonuses
- proficiencies from real items now load with the item list (`loadWeaponAttackData`)

Death saves (D484, Daniel: follow the rules): the PHB says "Unlike other saving throws, this one isn't tied to an ability score", so bonuses
to every saving throw from worn items count, no ability modifier. Held items are left out: an Unconscious character drops them. The
Paladin's own Aura of Protection is left out: it is inactive while Incapacitated. Bless and another Paladin's aura are not tracked.

For the user to decide: nothing.

Known gaps left: Ioun Stone of Mastery raises no number (stated in the breakdown); charges of real items are not counted (D218);
an attuned item works in the backpack too (D216); Sword of Kas's critical range is only in its text.
Left from the previous report: the Armorer's model weapons have no attack line (needs a stored armour model); the fight estimate counts
one line of a spell with two different rolls (Ice Storm).

Manual browser check for the user: from D483, with the real AI key: "fire mage" (asks for a level), "fire mage, level 5".
