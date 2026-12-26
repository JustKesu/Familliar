# Report: player character from one sentence (26. 12. 2026, D471)

Step 9 of AI-GEN-PLAN. The home screen has "Create with AI": one sentence makes a finished one-class player character.

- `src/dm/NpcGenerator.tsx` moved to `src/npcGen/CharacterGenerator.tsx`, prop `kind` (`npc` / `character`)
- `npcJob.ts`: `kind` on the job, `plannedSubclass` on the result; one AI run at a time across both screens
- `aiNpc.ts`: prompts, `textsSchema` and `picksSchema` by `forPlayer`; a player character also gets `backstory`
- `buildNpc.ts`, `npcGear.ts`: `playerItemCounts`, `startingCopperAtLevel` from the PHB table, checked in book-xphb.json
- Also for NPCs: below level 3 the prompt no longer names a subclass the character does not have yet, and "Change it" no
  longer falls back to the first subclass in the list
- No schema change

Verified after merging Nature's Ward: typecheck, validate-data, unit tests, full e2e. After merging the condition immunities
(d0cd2bf): typecheck, unit tests and the e2e files of both changes. New e2e `characterAi` (1280 and 390 px),
new cases in `npcJob.test.ts` and `buildNpc.test.ts`. Both widths looked at in screenshots. Gemini is always mocked; no run
with a real key was made.

Rozhodnutí v kódu:
- Standard Array and average HP, as for NPCs; the table's 1d10 gold is its average
- "Change it" only for the character just made, not in the card menu, because it rebuilds the character and refills HP

For the user to decide (cards are in the project; built with the first option of each):
- Level when the sentence names none: 1, or an AI guess
- Extra gear above level 1: the book table, or normal equipment only
- Backstory written by AI: yes, or left empty

Manual browser check for the user: with the real key, whether the AI's choices and texts fit the sentence.
