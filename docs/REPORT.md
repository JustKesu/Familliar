# Report: Divine Soul affinity (25. 12. 2026, D459)

The user picked "Vybrat jednu": a Divine Soul Sorcerer chooses one affinity and gets only its spell, not all five.

- `Character.divineSoulAffinity`, schema 75 (74 → 75 only tags), validate, store, export / import
- New `src/divineSoul/` (helpers, radio picker). Asked on the Proficiencies step in creation and Edit, on the level up
  that brings the subclass, and on any level up while a stored Divine Soul has none (pattern of `genieKind`, D407, D408)
- `extractSubclassAlwaysPreparedSpells` reads only the chosen entry, for the sheet, the wizard and the notice about
  another class's prepared spells
- Subclass change or Remove level below Sorcerer 3 drops the field, and the dialog lists it
- DECISIONS D459 and QUESTIONS.md (Nature's Ward stays open as its own item) changed on the user's choice; STATUS, DATA,
  TESTING updated

Verified: typecheck, validate-data, unit 3880, full e2e 982 in two shards, all passed. New `e2e/divineSoulAffinity.spec.ts` (a creation
and Edit, b level up 2 → 3, c schema-74 character and its next level up, d Remove level, e 390 px).

Rozhodnutí v kódu:
- The radio labels name the spell, e.g. "Law (Bless)"; a unit test checks the names against the data
- An already saved Divine Soul loses all five spells until the affinity is chosen; the Spells tab says so

For the user to decide:
- XGE lets the affinity spell be replaced later by a Cleric spell. The app has no such swap, before or after this task
- Nature's Ward by land (QUESTIONS.md)

Manual browser check for the user: none.
