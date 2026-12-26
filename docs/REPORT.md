# Report: NPC from one sentence (26. 12. 2026, D466, D467)

DM > NPCs has a field that turns one sentence into a finished NPC with a full sheet, and a field that changes it.

- `src/npcGen/buildNpc.ts` runs the wizard's own steps without screens and refuses to return an NPC any step would call
  unfinished. Every choice goes through `NamePicker`: wanted names first, then defaults. It returns the offers the AI chooses from
- `src/npcGen/aiNpc.ts`: concept call, picks-and-texts call, correction call (only when the texts name a refused pick)
- `src/npcGen/npcJob.ts`: job state outside React, change with the present choices as fallback, undo
- `src/npcGen/npcGear.ts`: magic items by level, attunement, armour, shield and weapon in use, `+N` bonus on the row
- UI `src/dm/NpcGenerator.tsx`; `AiSettingsPanel` moved out of `EncounterGenerator`; card menu "Change with AI"
- DECISIONS D466, D467 added on the user's choices; QUESTIONS, STATUS, DATA updated. No schema change

Verified: typecheck, validate-data, all unit tests, full e2e (two shards). New unit tests build every class and subclass
and run create, change, undo and failures with a mocked AI. New e2e `dmNpcAi` a-d. Panel looked at in 1366 and 390 px.
Not verified: a real Gemini answer. There is no key here, so the quality of the picks is untested.

Rozhodnutí v kódu:
- Standard Array, average hit points, no extra gold from the higher-level table
- A failed AI call saves nothing; a failed correction call keeps the texts and lists the refused picks
- A change resets hit points and spent uses; the panel says so
- Items on the sheet that a rebuild would not give count as added by hand and stay
- Lessons of the First Ones is never picked: its feat would need a slot of its own
- A second hand-set `+N` on another plain weapon is lost by a change; Undo brings it back

For the user to decide: nothing new.

Manual browser check for the user:
- Create two or three NPCs with the real key and judge whether the picks and notes are good
