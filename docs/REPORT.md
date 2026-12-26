# Report: three missing choices added (26. 12. 2026, D463)

Daniel picked "Dodělat všechny tři" (findings 10, 11 and the Blessed Strikes conflict of `docs/REPORT-BUGS-levelup.md`).

- Blessed Strikes: `UNMARKED_CHOICES` in classFeatureChoiceData.ts; grantedClassFeatures.ts leaves the parent and both options out
- Mystic Arcanum: four choices in `classFeatureChoicesFrom` (`spellLevel`), stored in `classFeatureChoices` with `optionSource`
  (schema 77, tag only); `MysticArcanumPicker` in the Class step; `loadArcanumGrants` in combinedSpells.ts feeds the sheet, the
  encounter and level removal; usage `onceFreePerLongRest` with `slotless`, so no slot cast row
- Arcanum swap: `overwrittenHeldPicks` allows one per level up
- Champion 7: `subclassStyleProgression` turns the subclass `featProgression` into a subclass option group `FS:C`; the two style
  pickers block each other's pick; `hasFightingStyle` and Manage Feats read subclass styles too (College of Swords included)
- A class step is walked when an earlier level still owes a class feature choice or an arcanum is held (`withClassStepSwap`)
- Features tab: "Not chosen yet" for an owed choice; a subclass style sits under the subclass feature
- Review lists class feature choices among the added and removed options

Found on the way and fixed: since D461 every College of Swords style was disabled ("Requires the Fighting Style feature").

Verified: typecheck, validate-data, 3933 unit tests, full e2e in three shards: 1011 passed, 10 failed. All 10 built a Champion 7+
without the new pick; `createFighter` in `e2e/wizard.ts` now takes Interception, and those 10 pass (only they were rerun).
New: `e2e/missingChoices.spec.ts`, `src/calculation/subclassStyle.test.ts`.

Rozhodnutí v kódu:
- the arcanum is picked in the Class step, not the Spells step
- the Champion's second style cannot be replaced at a level up; the text gives that only to the Fighter 1 feature
- an older Champion without the pick gets no notice on the sheet; the next level up and Edit Character ask for it

For the user to decide: nothing.

Manual browser check for the user: nothing.
