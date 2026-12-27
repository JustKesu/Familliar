# Report: attacks name the spells that would strengthen them (27. 12. 2026)

Task: check whether the sheet reminds of weapon spells other than Shillelagh (Magic Weapon, Divine Favor…) beside the attacks, add what is
missing. Before this only class features did it (D505); no spell did.

Data: all 512 spells searched by their prose. 20 change the caster's own later attacks; no field marks them. Written to DATA.md.

Changed (D524):
- `src/sheet/weaponSpellRiders.ts` (new): hand table of the 20 spells, each with the attacks it applies to. Prepared or known spells and
  spells of custom items go in, one joined note "If cast (not included): …" comes out.
- `featureValues.ts`: `AttackRider` may have a `group` and a note that depends on the attack; `riderNotesFor` joins a group.
  `AttackTraits` has `ability`, `magic` and `ammunition`, filled in `weaponAttacks.ts`.

No numbers and no saved data changed, schemas stay at 85 and 9.

Verified: typecheck, validate-data, unit tests, full e2e on 4 workers. New scenario in `e2e/spellAtSlot.spec.ts` at 1280 and 390 px,
screenshots looked at in both. A test reads the prose of every spell and fails when one is missing in the table.

Rozhodnutí v kódu:
- All of D524 was chosen by Claude, the user can revert it.
- Smites are left out (cast after the hit, own row under Bonus Action), so are spells that give only Advantage.

Left as it is:
- Spell attacks (Eldritch Blast, Sun Bolt) do not name Hex, Hunter's Mark, Bless or Spirit Shroud, although these work there too.
- The CR estimate does not count these spells, as with Rage and Sneak Attack (D439).

Manual browser check for the user: none needed.
