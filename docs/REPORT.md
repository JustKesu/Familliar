# Report: leveled spells of NPCs in the fight estimate (26. 12. 2026, D476)

- `src/encounters/npcCr.ts`: `loadNpcTurns` (the at-will turn and the strongest spell per slot, upcast), `diceLineAverage`;
  `loadNpcOffence` is now its `atWill` and gives the same numbers as before, so the CR estimate did not move
- `fightEstimate.ts`: `Combatant.spells`, `damageOver` weighs the rounds one by one; equal rounds give the D441 formula
- `EncounterSetup.tsx`: `loadSheetCombatant` passes the spells only for NPCs
- `spellDetailData.ts`: `areaTags`

No earlier decision excluded this: D439 leaves the spells out of the CR only, D441 reused its number.
Checked on built NPCs: Wizard 10 against four level 6 went from 8 to 47 damage, "Nobody should drop" to "Someone might drop".
Fighters and Paladins did not change. The app reads the dice of every leveled spell in the data.

Verified: typecheck, validate-data, unit tests, full e2e; after merging the bug hunt fixes typecheck,
unit and the DM and online e2e again. New e2e in `dmFightEstimate`. No layout change.

Rozhodnutí v kódu: see D476 a-d.

For the user to decide: nothing new.

Manual browser check for the user: nothing.
