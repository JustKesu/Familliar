# Report: spell attacks name the spells that would strengthen them (27. 12. 2026)

Task: extend the "If cast (not included)" reminder (D524) from weapons and Unarmed Strike to spell attacks, checking each spell's text.

Changed (D525):
- `featureValues.ts`: `AttackTraits.spell` marks a spell attack and whether its spell needs Concentration; `spellAttackTraits` builds it.
- `weaponSpellRiders.ts`: weapon-only spells skip spell attacks, `withSpellRiders` adds the note to a spell's Actions row.
- `spellActionRowData.ts`: a row carries `spellAttack` (melee, ability). `subclassWeapons.ts`: `melee` per attack and a `riders` argument.
- Rows of the character's spells, of custom item spells and of subclass spell attacks all get the note.

No numbers and no saved data changed, schemas stay at 85 and 9. DATA.md lists which spells reach which attacks.

Verified: typecheck, validate-data, unit tests, full e2e on 4 workers (two old expectations of Eldritch Blast's exact note updated and passing). After
merging the parallel D523: typecheck, validate-data, unit tests and the e2e files both changes touch. New scenario in
`e2e/spellAtSlot.spec.ts` at 1280 and 390 px, screenshots looked at in both.

Rozhodnutí v kódu:
- All of D525 was chosen by Claude, the user can revert it.
- A spell that needs Concentration does not name spells that need it too: Witch Bolt never runs beside Hex.
- Booming Blade and Green-Flame Blade rows name nothing, the weapon's own line does.

Left as it is:
- Bestow Curse also adds 1d8 to a damaging spell without an attack roll (Fireball); save-only rows do not say so.
- The Spells tab has no reminder, the same as D524.
- From D523, still open: items that give attackers Disadvantage against their bearer are not named at Armour Class; attacks of a Wild
  Shape form carry neither the ring's note nor this one. Passive Perception +5 waits on the user (D521).

Manual browser check for the user: none needed.
