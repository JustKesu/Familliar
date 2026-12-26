# Report: "Change it" keeps what was entered by hand (26. 12. 2026)

Follow-up to the bug hunt of the same day (663a677). "Change it" (D466 e) rebuilds the character; three things typed by hand were lost:
- a magic bonus set on a starting weapon, armour or shield when the character's level would not give it (`handBonuses`,
  `withHandBonuses` in `npcGear.ts`). When the new build has no such item, the item itself stays too
- hit points per level: rolled and manual dice stay for the levels they were rolled for, new levels get the average. A new class
  starts from the average, its hit die differs
- the background bonus (+1/+1/+1 or another +2/+1) stays while the background and the order of abilities stay

Verified: typecheck, unit tests, validate-data, full e2e; after merging D476 again types, units and the NPC and DM e2e. New unit test in `npcJob.test.ts` covers all three on one level up.

Rozhodnutí v kódu:
- a change that asks for other main abilities still deals the scores and the background bonus anew
- a hand-made bonus does not count among the magic items of the level, and the AI's own "+1 Weapon" goes to another weapon
- `dmFightEstimate` D476 e2e failed once in the merged run: it read the estimate before the NPC's sheet had loaded. It now waits

Known limit: a quantity edited on a starting item goes back to what the package gives.

For the user to decide: nothing.

Manual browser check for the user: nothing.
