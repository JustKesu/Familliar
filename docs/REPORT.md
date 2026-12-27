# Report: check of D511 to D529 together, room for the notes on the Actions tab (27. 12. 2026)

Task: check that the day's fixes work together, open old saves, look at the Actions tab, fix clear errors.

Checked on main at 88934f1, before any change:
- typecheck, unit tests, validate-data and the full e2e (1285 passed).
- 137 characters made by the version before D511 (every subclass, eight built so that several changes meet: Warlock with Hex, pact weapon and two
  Rings of Elemental Command, Moon Druid, Eldritch Knight with True Strike, Phantom, Ranger, Paladin, Bladesinger, Cleric / Barbarian).
  The text of the whole sheet compared line by line at 1366 px: every difference belongs to one of the decisions, no page error.
- Three running fights with 36 NPCs, opened in both versions: only the D526 lines and the higher damage estimate for D520 and D522 differ.

Found and fixed (D530):
- Desktop: the pact weapon's damage text squeezed the Notes column to 68 px, one attack was over 600 px high. New column widths in `index.css`.
- 761 to 950 px and 1101 to 1250 px: the table scrolled sideways. The notes now run under their row.
- `weaponSpellRiders.ts` names only slots the character has (`RiderCaster.maxSlot`), Bestow Curse on a Concentration spell only with a slot 5.
- An item's Advantage stands before "If cast" on weapon rows too, as it did on spell rows.

Saved data did not change, schemas stay at 85 and 9.

Verified after the change: typecheck, validate-data, unit tests and the full e2e. New scenario in `e2e/spellAtSlot.spec.ts` at 360, 768, 1101 and
1366 px, new unit test in `weaponSpellRiders.test.ts`, screenshots at 1366 and 1101 looked at.

Rozhodnutí v kódu:
- All of D530 was chosen by Claude, the user can revert it.

The user has to decide:
- Shorten "If cast" on the attack rows to the spell names, with the bonuses in the drawer of the attack (recommended). Pictures are in the
  project files, `poznamky-utoku/`. Today `ActionBreakdown` does not show the notes, so the drawer needs them first.

Edit Character and Save without a change on 15 of the old characters: 13 stored the same data. The other two (Moon Druid, Cleric / Barbarian)
stopped on a step because the check itself had edited them by hand and left a choice missing, so they say nothing about the app.

Manual browser check for the user: none needed.
