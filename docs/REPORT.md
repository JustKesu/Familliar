# Report: standing effects that exist only in rules text (26. 12. 2026)

A scan of class, subclass, feat, option and species texts against what the sheet computes. 22 features were missing and are
now counted (list in DATA.md, "Standing effects, second scan"; decision D477): four Armour Class rules, two initiative bonuses,
six proficiencies, five movement modes, four Unarmed Strike dice, two spell grants (Dragon Hide counts in two groups).
Advantage on Initiative and Athletics, the Champion's critical range and the Bugbear's reach are now stated, without a number.

Verified: typecheck, unit tests, validate-data, full e2e. New: `src/sheet/standingEffects.test.ts` (real data) and
`e2e/standingEffects.spec.ts` (sheet at 1280 and 390 px). Two old expectations changed: a Champion's weapon notes now carry
the critical range, and the count of single-use features rose by one (Potent Dragonmark's slot).

Rozhodnutí v kódu:
- Alert and Hare-Trigger add the Proficiency Bonus once between them
- the Unarmed Strike row shows the best option, the others stand in its breakdown
- Unarmed Fighting reads any held row as a full hand, a torch too
- Iron Mind on a character who already has Wisdom saves states that another save is to be chosen, it does not store it
- Potent Dragonmark's spells use the ability picked for the mark; its extra slot is a counter on the feat

For the user to decide:
- Roving (Ranger 6) also gives Climb and Swim Speeds equal to Speed. He once chose to leave that out, but the same kind of
  speed now shows for five other features. Showing it is one row per mode in `SPEED_MODE_FEATURES`.

Manual browser check for the user: nothing.
