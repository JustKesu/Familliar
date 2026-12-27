# Report: the CR estimate counts a cantrip in place of one attack (27. 12. 2026)

Task: Eldritch Knight, Bladesinger and College of Valor may replace one attack of the Attack action with a cantrip; the CR and fight
estimates ignored it, also for Booming Blade and True Strike.

Changed (D527):
- `npcCr.ts`: hand table `CANTRIP_FOR_ATTACK`, `withCantrip`. Every attack line of the Attack action with two or more attacks is also
  tried with one attack swapped for each allowed cantrip. The strongest option wins, as before.
- `scripts/investigate-cantrip-in-attack.mjs` searches the data for such features: three, plus Improved War Magic. DATA.md has the texts.

The sheet itself, saved data and stored NPC CRs did not change, schemas stay at 85 and 9.

Verified: typecheck, validate-data, unit tests (4546 passed) and the full e2e in two halves (1276 passed). New unit tests per subclass and level,
new scenario in `e2e/dmNpcCr.spec.ts`. Nothing visual changed, no screenshots taken.

Rozhodnutí v kódu:
- All of D527 was chosen by Claude, the user can revert it.
- "Wizard cantrip" is read as a cantrip on the Wizard spell list, whatever granted it.
- The mixed turn takes the attack bonus or DC of the part that deals more, because the estimate has room for one.

Left as it is:
- Improved War Magic (Eldritch Knight 18) is not counted.
- The level sets the lowest CR (D475), so the shown CR often stays the same and only the tooltip's offence CR moves.

Manual browser check for the user: none needed.
