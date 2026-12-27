# Report: uses bought back with Sorcery Points, Bardic Inspiration and other pools (27. 12. 2026)

Task: the D507 button for features whose use comes back for a pool instead of a spell slot. It did not exist yet.
`scripts/investigate-pool-refresh.mjs` finds 17 such features, all in subclasses; 16 are covered (D515).

Changed:
- `src/calculation/poolRefresh.ts`: hand table `POOL_REFRESHES` (pool, cost, sentence the text must say), `poolRefreshes` for the held ones.
- `CharacterSheet.tsx`: `poolRegainButton` through the existing `slotRegainFor`, so Actions and Features & Traits both have it. Both counts go in one write.
- `resourceCandidateName`: these features are filed under their own use. 11 of them carry `consumes`, so their row showed the pool
  and the free first use could not be ticked anywhere (Dragon Wings, Trance of Order, Psi-Powered Leap…).
- Telekinetic Master shares one counter with the Telekinesis spell (`SHARED_OWNERS`); a use spent under the old key is still read.
- DATA.md: list, costs, and the trap that Crown of Spellfire's `consumes` says 7 while its text says 5.

Verified: typecheck, validate-data, unit tests (4470 passed), full e2e (1248 passed). New `poolRefresh.test.ts` compares the table with the data in
both directions, new `e2e/poolRegain.spec.ts` (7) covers all five pools, a pool split between two classes, too few points, 390 and 360 px.

Rozhodnutí v kódu:
- The button names the price ("Regain: 3 Sorcery Points") and is grey when the pool is short, as in D507.
- Sorcery Incarnate (Innate Sorcery for 2 points when none is left) has no button: the text spends points instead of giving a use back,
  and its row already has the Sorcery Points counter.

Not covered: Ghost Walk (Phantom 13) is paid with a soul trinket, which the app does not count. A counter for Tokens of the Departed would
be a small task of its own.

Manual browser check for the user: none needed.
