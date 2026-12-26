# Report: DM decisions from BUGS-dm2 (26. 12. 2026, D464)

Daniel answered the two open questions of `docs/REPORT-BUGS-dm2.md`: "Zachovat utržené zranění" and "Odebrat postavy, které
už nehrají".

- `combat.ts` `keepDamageTaken`: saving the setup during a fight moves each member's HP by the change of the group's maximum;
  0 HP stays 0. `monsterMaxHp` moved there from `EncounterRun.tsx` so the setup and the fight share it
- `EncounterGenerator.tsx`: Replace drops the names of the encounter's previous party sheets unless picked again
- DECISIONS D464 records both, plus the CR 0 damage formula of 806615a, which Claude chose

Verified: typecheck, validate-data, unit 3935, full e2e 1023, all passed.

Rozhodnutí v kódu:
- A monster that already took at least its new, lower maximum drops to 0 HP
- The name of a character deleted or renamed since cannot be matched, so it stays in Players

For the user to decide: nothing.

Manual browser check for the user: none.
