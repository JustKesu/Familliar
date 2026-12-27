# Report: soul trinkets of the Phantom, and Ghost Walk bought back with one (27. 12. 2026)

Task: the one feature D515 left out. The app had no counter for Tokens of the Departed. Text checked with `scripts/investigate-soul-trinkets.mjs`.

Changed (D516):
- `src/soulTrinkets/`: maximum by Rogue level (2 / 3 / 4 at 9 / 13 / 17), held count, `SoulTrinketBoxes` in the Tokens of the Departed row (Actions, Features).
- Saved data: `play.soulTrinkets`, schema 85, the 84 to 85 step only tags. It stores trinkets HELD, absent = 2. A spent count would hand out a third
  trinket on reaching level 13 and could not say that a Long Rest fills up only to two.
- `POOL_REFRESHES` has Ghost Walk; the button "Regain: 1 soul trinket" writes the use and the trinket.
- Life Essence: with a trinket left the sheet lists Advantage on Constitution and Death saves, the death save rolls two dice, the Concentration
  reminder says it. This changes the last sentence of D492 (c), which had left it out as conditional.
- Remove level and a changed subclass take the trinkets over the new maximum; Remove level lists them.
- `portentRolls` prop became `ownTrackers`, a map of rows with a tracker of their own.

Verified: typecheck, validate-data, unit tests (4484 passed), full e2e (1254 passed). New `soulTrinkets.test.ts` compares the numbers with the data,
new `e2e/soulTrinkets.spec.ts` (6) covers the button at 1366, 390 and 360 px, Long Rest, reload, Life Essence, level 8. Looked at on screenshots at 1366 and 390 px.

Rozhodnutí v kódu:
- A filled box is a destroyed trinket, like every spent use on the sheet. A click on it gains one.
- The recharge label says "/ Long Rest up to 2" from level 13, where the maximum is higher than what the rest gives.
- Death's Knell, Spirit Query, the Reaction on a death and Death's Friend on Initiative are clicked by hand, no buttons of their own.

Not covered: an NPC Phantom in a fight does not get the Life Essence line in the DM's Concentration reminder.

Manual browser check for the user: none needed.
