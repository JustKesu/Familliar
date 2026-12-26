# Report: always-on condition immunities (26. 12. 2026)

Follows Nature's Ward (same day). Defenses card, its drawer and the note in the Conditions drawer now also read:
- `FEATURE_CONDITION_IMMUNITIES`: Beguiling Defenses, Chemical Mastery, Inspiring Commander, Ancient Might
- feats: the structured `conditionImmune` field (Boon of Poison Mastery, Boon of Terror), `buildFeatConditionGrants`
- Frozen Haunt holds only in its form, so its cold immunity is a conditional row in the damage table

No schema change. The Conditions switches still work on an immune character, as with items (D217).

Verified: typecheck, unit tests, validate-data, full e2e. New e2e `conditionImmunities` (1280 and 390 px).

Rozhodnutí v kódu:
- The two boons were not in the task; same gap, found by the same scan
- Conditional condition immunities (Aura of Courage, Aura of Devotion, Mindless Rage, Form of Dread, Djinni's Escape, Frozen
  Haunt) are not listed: the sheet has a "only in certain conditions" list for damage types, none for conditions

The user's files that are out of date, not edited: QUESTIONS.md still lists Nature's Ward as open, and the last
sentence of D455 says the sheet does not show it.

Manual browser check for the user: nothing.
