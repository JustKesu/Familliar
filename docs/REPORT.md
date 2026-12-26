# Report: Divine Soul affinity spell swap (26. 12. 2026, D465)

The user picked "Doplnit výměnu": the affinity spell of D460 can be replaced by a Cleric spell, as XGE allows.

- `Character.divineSoulSpell` `{ name, source, grantedAtLevel }`, schema 78 (77 → 78 only tags)
- `src/divineSoul/AffinitySpellSwap.tsx`, a select inside `ClassSpellsManager`, so it is in Manage Spells and in the Spells
  step of the wizard (creation, Edit, level up), from Sorcerer 4
- `extractSubclassAlwaysPreparedSpells` puts the swapped spell in place of the affinity's own; a spell missing from the
  data leaves the original
- Remove level of the level it was swapped at lists it and brings the original back; another affinity or subclass clears it
- DECISIONS D465 added on the user's choice; STATUS updated

Merged with the parallel DM task (D464; its report is `git show 763d0f9:docs/REPORT.md`).

Verified: full e2e (1024, two shards) before the merge. After it typecheck, validate-data, all unit tests and the e2e files
`dm*`, `hexblade*` and `divineSoulAffinity` were run again. All passed. New e2e D465 a-c in `divineSoulAffinity.spec.ts`.
The wizard step was looked at once at 390 px.

Rozhodnutí v kódu:
- The app does not check that a level was just gained or that only one spell was swapped, the same as for every other
  prepared spell (D208). A line under the select states the rule
- The original spell stays in the list, so a swap can be taken back
- A spell the character already has is shown but cannot be picked
- After two swaps at different levels, Remove level returns to the original spell, not to the first swap

For the user to decide:
- Nature's Ward by land (QUESTIONS.md)

Manual browser check for the user: none.
