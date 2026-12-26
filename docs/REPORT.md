# Report: all 22 wizard findings fixed (26. 12. 2026, D461)

Daniel picked "Opravit všech 22" for `docs/REPORT-BUGS-wizard.md`; its four questions follow the recommendations.
Numbers are that report's.

- Hit points and scores (1, 2, 3): draft and maxHp key carry subclass, options and class features; `abilityScoresBelowLevel`
  no longer applies level-20 class features
- Lowered level (4, 5, 18, 20): `pruneClassPicks` also drops Expertise, subclass spell picks, ineligible runes; new action
  `pruneSpellsAboveLevel` (new character only); `setSubclass` drops the old subclass's tool picks
- Wild Shape (6): illegal forms listed and removable, `wildShapeFormsLegal` gates the Class step and a multiclass Edit
- Pickers (7, 8, 19): a chosen skill granted elsewhere can be unchecked; multiclass and Khoravar picks and fixed class tools
  count as held
- Multiclass Edit (10, 22): Genie kind, affinity and Courtier save read every held class; Review lists each class's spells
- Drafts (11, 12, 21): Divine Order, Kensei and fighting-style cantrips reach Review; optional features fall back to stored
  ones only in a level up
- Loads and rolls (9, 13, 14): `AbilityScorePicker` is controlled (`AbilityScoreDraft` lives in the wizard); a level up
  writes the stored background; three failed loads retry on step change, species step waits for its list
- Runes (17): `subclassOptionPrerequisites`
- Stamps (15, 16): `keepRecordedCopies`, new `creation/grantSlots.ts`; `levelRemoval.ts` drops all options of a removed
  class or subclass

Verified on the tree merged with 60bf104 (then merged with the DM hunt 806615a, its report is `git show 806615a:docs/REPORT.md`, and
re-checked by typecheck, all unit tests and the dm* and wizardFixesFW specs): typecheck, validate-data, all unit tests, full e2e in two shards (998 passed).
FW d was extended and FW f and g added after that run and passed on their own; app code did not change in between.
New: `e2e/wizardFixesFW.spec.ts` (a–g), `src/creation/wizardFixesFW.test.ts`.

Rozhodnutí v kódu:
- Slots are given to picks in the order they were chosen; Save waits while the new class's slots load
- A never-activated class of a multiclass Edit is not checked for illegal Wild Shape forms (as its other picks, M9)
- No test of their own: 3 (subclass in the maxHp key), 12, 19, 21, the origin-feat retry of 14

For the user to decide: nothing.

Manual browser check for the user: Edit of a multiclass character, step Review: are the spells grouped by class readable?
