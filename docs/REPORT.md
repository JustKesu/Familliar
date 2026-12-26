# Report: use counters of the armor models (26. 12. 2026)

D490, the leftover of D486.
- Giant Stature's counter (feature "Dreadnaught") shows only with the Dreadnaught model chosen.
- Perfected Armor (Artificer 15) has a counter for Guardian (the pull) and Infiltrator (the flight), only the chosen model's:
  Intelligence modifier, at least 1, back on a Long Rest. Stored under "Perfected Armor (Guardian)" / "(Infiltrator)" through the
  two-limit mechanism (D405), no schema change. Uses spent with one model stay spent after a change of model.

Verified: typecheck, unit tests, validate-data, full e2e (then main moved once: unit and the touched e2e again). New: a case in `resources.test.ts` against the real data, scenario d in
`e2e/armorModel.spec.ts` (1366 and 390 px).

Rozhodnutí v kódu:
- without a chosen model an Armorer has no such counter; the note at the select asks for the model
- worn armour is not required for the counters, only for the weapon

For the user to decide: nothing.

Manual browser check for the user: nothing.
