# Report: NPC level from the party and the difficulty (26. 12. 2026, D475)

- `src/encounters/npcLevel.ts`: CR per class level, level for an XP budget, texts
- `npcCr.ts`: `loadNpcCr` returns the higher of the sheet estimate (D439) and the level's CR; tooltip names both
- `npcGen/`: `createNpc` takes an `NpcFight`; the concept call also asks for a party named in the sentence; `fittedLevel` in
  the result. `CharacterGenerator.tsx`: fields Fight, Players, Their level, Enemies this strong (NPCs only)
- `EncounterSetup.tsx`: the NPC card names the level that makes the fight Low, Moderate and High
- DATA.md: how level and CR relate in the older books

- `dmGenerator.spec.ts`: a random proposal with both Hyena and Giant Hyena failed the test about once in 60 runs; fixed

No schema change. Encounters already saved keep their CR.

Verified: typecheck, validate-data, unit tests, full e2e; after merging D474 typecheck, unit and the DM and touched e2e again. Both widths looked at in screenshots. Not verified: a real Gemini answer.

Rozhodnutí v kódu:
- A party in the sentence wins over the form; a stated NPC level wins over both
- The default is Moderate, one enemy, party of the last saved encounter that has one
- Levels sharing a CR: the lowest is taken

Known and left: the fight estimate (rounds, danger) still reads an NPC's damage from weapons and cantrips only, so it stays
mild for spellcasters.

For the user to decide: nothing new.

Manual browser check for the user: create a few NPCs with the real key and judge whether the level fits the table.
