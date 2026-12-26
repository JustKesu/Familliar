# Report: 11 level-up findings fixed (26. 12. 2026, D462)

Daniel picked "Opravit všech 11" for `docs/REPORT-BUGS-levelup.md` (its 1, 3–6 were fixed with the wizard findings, D461; 10, 11 and
Blessed Strikes follow as a separate task). Numbers are that report's.

- 2: `lockedFeatAsiLevels` in WizardStepConditions; a locked incomplete feat card says "in Edit Character"
- 7: `replaceableExpertise` passed to `overwrittenHeldPicks`; `keepRecordedLevels` pairs replacements in a level up too;
  ExpertisePicker words a skill with Expertise from elsewhere correctly (`takenElsewhere`)
- 8: `levelsOf` in levelRemoval.ts counts the damaging-cantrip clause as met on both sides
- 9: `key` on both CharacterWizards, the Edit wizard and LevelUpWizardGate in CharacterManager.tsx
- 12: `setSubclass` has `withoutSpellcasting`; the Spells tab shows a notice for a class with picks and no spell counts
- 13: `takenStyles` on FightingStylePicker. 14: `heldFeatSkills` in the subclass, multiclass and Khoravar slots
- 15: `heldToolNames` in levelGains.ts. 16: `endLostConcentration` in levelRemoval.ts. 17: `parseRoute` catches URIError
- 18: `asksClassSkills` in CharacterWizard.tsx

Verified on this tree: typecheck, validate-data, 3924 unit tests, full e2e in three shards (1013 passed).
New: `e2e/fixesLevelUp.spec.ts` (one test per finding except 8, which is a unit test).

Rozhodnutí v kódu:
- 2: the extra ritual spell is added in Edit Character, not on the locked card
- 16: a spell list that fails to load ends no concentration (D43)
- 18: the level up skips the question instead of asking for the first class's skills

For the user to decide: nothing.

Manual browser check for the user: nothing.
