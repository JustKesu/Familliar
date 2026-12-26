# Report: conditional condition immunities in the Defenses drawer (26. 12. 2026)

"Only in certain conditions" in the Defenses drawer now also lists condition immunities with their condition: Aura of Courage,
Aura of Devotion, Mindless Rage, Form of Dread, Djinni's Escape, Frozen Haunt. They never reach the card or the Conditions
drawer note. Code: `onlyWhile` on `FEATURE_CONDITION_IMMUNITIES` and `ItemConditionGrant`; `conditionsGranted` skips it.

Damage table gaps found by the same scan and fixed:
- always on: Frigid Explorer (Winter Walker 3, Cold), Necrotic Husk (Undead 10, Necrotic; immunity in Form of Dread)
- conditional: Superior Dread, Djinni's Escape, Invincible Conqueror, Emissary of Redemption, Spell Resistance (Abjurer),
  Arcane Conduit

No schema change. Verified: typecheck, unit tests, validate-data, full e2e; after merging D471 typecheck, unit and touched e2e files again. `conditionImmunities` e2e extended (1280, 390 px).

Rozhodnutí v kódu:
- "Resistance to the damage of spells" is listed as every type with the condition "against damage from spells"
- The damage rows (eight features) were not in the task; same table, unambiguous text

Left out: features whose damage type is a choice nothing stores (Elemental Affinity, Fiendish Resilience, Aura of Elemental
Shielding, Dread Allegiance). Storing the choice changes saved data, so it needs its own task.

The user's files that are out of date, not edited: QUESTIONS.md still lists Nature's Ward as open, and the last
sentence of D455 says the sheet does not show it.

Manual browser check for the user: nothing.
