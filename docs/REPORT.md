# Report: bug hunt in AI creation (27. 12. 2026)

Reviewed: player character and NPC from a sentence, "Change it", AI summons, against D448 to D451, D466 to D468, D471, D475, D483, D498. How: canned
answers (cut-off JSON, unknown names, missing fields, bad levels, 429, 500, lost connection, edits and level change while waiting) and a throwaway
fuzz: one random character per subclass, created, changed with an empty answer, with a repeated answer, with one new feat and to another level.

Changed (D510, no schema change):
- "Change it" reshuffled what nobody asked about: names were ranked in one flat list, so a class skill could move to the species, a feat's tools changed,
  prepared spells of a Wizard were swapped. `NamePicker.had` now gives every choice what it took before (`NpcPlan.previous`, `asked`).
- A repeatable feat (Skilled) from the background or asked for once filled every feat level and pushed out other feats. One wish, one level.
- Sold items came back, counts, worn gear, the pact weapon mark and a swapped Divine Soul spell were lost. `mergeInventory` moves only what the change moved.
- Edits made on the sheet while the AI was answering were overwritten. They stay; a changed level, class or subclass stops the change.
- An answer without a part of the notes deleted that part. The old notes stay whole.
- A Cleric with feats that took many Cleric cantrips could not be finished ("could not be finished: spells") after both AI calls.
- "Level 25" said "names no level" for a player character and silently became 5 for an NPC.
- A key with a space or an accent read as a lost internet connection. A portrait list that fails to load no longer stops the creation.

Found right, no change: failed and unusable answers save nothing, wrong names are replaced and listed, a deleted character is reported, AI summons
(unknown, too strong, wrong count, malformed groups).

Verified: typecheck, 4426 unit tests, validate-data, full e2e 1205 of 1205.
New tests in `npcJob.test.ts`, `buildNpc.test.ts`, `gemini.test.ts` and two in `e2e/characterAi.spec.ts` (errors at 390 px, Change it).
No real Gemini key was used, so how the real model behaves is not verified.

Rozhodnutí v kódu:
- A new feat goes to a new level, then replaces a feat the answer left out, then an ability score increase.
- A class whose cantrip list is used up by feats repeats a cantrip, since the count is owed.
- The merge follows items by name and source.

For the user to decide: nothing new. Open from earlier tasks: game evening proposals (fight toolbar, potions, Cast in Actions on a phone), Wish as
a Mystic Arcanum option for the Genie, Human (Resourceful) and Heroic Inspiration on every Long Rest (D167).

Manual browser check for the user: one "Change it" with the real key, whether the AI's answer does what was asked.
