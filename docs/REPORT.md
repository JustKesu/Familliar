# Report: missing use counters added (23. 12. 2026, D458)

The user picked "Doplnit všechna" after the check of fixed use counts (`git show fa717f0:docs/REPORT.md`).

- `calculation/resources.ts`: `UNTAGGED_SINGLE_USE` is now `UNTAGGED_USES`, 38 rows. Arcane Shot 2 (short rest), Fighting
  Spirit 3 (long rest), 6 Rune Knight runes 1, 2 from Fighter 15 Rune Knight (short rest), 29 new single uses and
  Hexblade's Curse. A row counts only when the held text has the recharge sentence, as before
- `actionTableFeatureData.ts`: 8 more rows in `UNTAGGED_BONUS_ACTION`. The rest with no tagged action land in Other
- The features now also have a row on the Actions tab (D415)
- DECISIONS D458 added on the user's choice; DATA.md and STATUS.md updated

Verified: typecheck, validate-data 195/195, unit 3866, full e2e in two shards, all passed. New `e2e/untaggedUses.spec.ts`
(a Samurai, b Arcane Archer, c runes at 3 and 15, d Second Chance and Tomb of Levistus). Unit tests check every row
against the real text.

Rozhodnutí v kódu:
- One with the Word (TCE) was added to the 28 named earlier; it has the same sentence
- Second Chance also recharges on initiative. The app has no initiative event, so the player clears the box by hand
- Untagged reactions stay in the Other group, as D415 left them

For the user to decide:
- Portent: it stores rolled d20 values, not uses
- Features usable again for a spell slot (Universal Speech, Performance of Creation and 5 more, DATA.md) have no counter

Manual browser check for the user: none.
