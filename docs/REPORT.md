# Report: Roving shows Climb and Swim Speeds (26. 12. 2026)

Daniel's answer to the open question of D477, recorded as D480. Two rows for Roving in `SPEED_MODE_FEATURES`
(`src/calculation/featureSpeed.ts`); the item is gone from KNOWN-ACCEPTED, DATA.md corrected.

Verified: typecheck, unit tests, validate-data, full e2e. New e2e scenario d in `standingEffects.spec.ts` (390 px).

Rozhodnutí v kódu:
- the two speeds hold in heavy armour too, the text limits only the +10 ft.

For the user to decide: nothing.

Manual browser check for the user: nothing.
