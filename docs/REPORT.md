# Report: Divine Soul affinity (25. 12. 2026, D460)

The user picked "Vybrat jednu": a Divine Soul Sorcerer chooses one affinity and gets only its spell, not all five.

- `Character.divineSoulAffinity`, schema 76 (75 → 76 only tags), validate, store, export / import
- New `src/divineSoul/` (helpers, radio picker). Asked on the Proficiencies step in creation and Edit, on the level up
  that brings the subclass, and on any level up while a stored Divine Soul has none (pattern of `genieKind`, D407, D408)
- `extractSubclassAlwaysPreparedSpells` reads only the chosen entry, for the sheet, the wizard and the notice about
  another class's prepared spells
- Subclass change or Remove level below Sorcerer 3 drops the field, and the dialog lists it
- DECISIONS D460 and QUESTIONS.md (Nature's Ward stays open as its own item) changed on the user's choice; STATUS, DATA,
  TESTING updated

Merged with the parallel Portent task (D459, schema 75; its report is `git show d2bda4d:docs/REPORT.md`).

Verified after the merge: typecheck, validate-data, unit 3899, full e2e 987 in two shards, all passed. New
`e2e/divineSoulAffinity.spec.ts` (a creation and Edit, b level up 2 → 3, c schema-75 character and its next level up,
d Remove level, e 390 px).

Rozhodnutí v kódu:
- The radio labels name the spell, e.g. "Law (Bless)"; a unit test checks the names against the data
- An already saved Divine Soul loses all five spells until the affinity is chosen; the Spells tab says so

For the user to decide:
- XGE lets the affinity spell be replaced later by a Cleric spell. The app has no such swap, before or after this task
- Nature's Ward by land (QUESTIONS.md)

Manual browser check for the user: none.
