# Report: Shillelagh has its own attack line (27. 12. 2026)

Task: an attack line for Shillelagh after the pattern of True Strike (D520), text checked in the data.

Data (`node scripts/investigate-weapon-spells.mjs Shillelagh`): Club or Quarterstaff in hand, spellcasting ability "instead of Strength"
for melee attacks, die d8 / d10 / d12 / 2d6 at character level 1 / 5 / 11 / 17, Force or the normal type, Bonus Action, 1 minute. Magic
staffs have no `baseItem`, so they are known by their numbers. Written to DATA.md.

Changed (D522):
- `src/sheet/shillelagh.ts` (new): one more `HeldWeapon` per held club or staff. `spell.enchants` in `weaponAttacks.ts` makes the
  ability an option (the higher one is used) and keeps the attack part of the Attack action.
- `trueStrike.ts`: `bestSpellSource`, `cantripDice` and `WeaponSpellSource` are shared by both spells.
- `CharacterSheet.tsx`, `npcCr.ts`: the line stands after the weapons; the estimate counts it with Extra Attack and Booming Blade.

No saved data changed, schemas stay at 85 and 9.

Verified: typecheck, validate-data, unit tests, full e2e on 4 workers; after merging the parallel D521 typecheck, unit tests and the e2e
files both changes touch. New scenario in `e2e/spellAtSlot.spec.ts` at 1280 and 390 px;
screenshots looked at in 1366, 390 and 360 px. A test compares the club and staff rule with every weapon in items.json.

Rozhodnutí v kódu:
- All of D522 was chosen by Claude. The plain weapon line stays, because the app does not know whether the spell is running (D76).
- The spell itself stays among the Bonus Actions, unlike True Strike's row, because it is cast there.

Left as it is:
- True Strike cast with a staff under Shillelagh shows the staff's own die; no combined line.
- A cantrip in place of one attack (Eldritch Knight, Bladesinger, Valor) is not in the estimate.

Still open from D521 (parallel task):
- For the user to decide: Passive Perception +5 with steady Advantage (Sentinel Shield, Rod of Alertness, Ioun Stone of Awareness).
- Not surveyed: item Advantage on attack rolls (Rings of Elemental Command against Elementals).

Manual browser check for the user: none needed.
