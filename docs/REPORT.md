# Report: level of a player character from one sentence (26. 12. 2026, D483)

Daniel's words after D471: without a level the app should say it is missing, or he describes what he expects of the character
and how strong it is, and AI proposes a level.

- `src/npcGen/aiNpc.ts`: a player character's concept has `levelFrom` (`stated` / `described` / `missing`) and `levelReason`
  instead of `levelStated`; rules in `PLAYER_LEVEL_RULES`. NPC prompts are unchanged (D466 c, D475)
- `npcJob.ts`: `missing` ends the run after the first call with `NO_LEVEL`, nothing is saved; `levelReason` on the result
- `CharacterGenerator.tsx`: hint, and "Level N, proposed by AI." with the reason
- "Change it" reads the same: a request about strength may move the level, any other keeps it
- DECISIONS: D483 added; D471 now names what Daniel chose

Verified: typecheck, validate-data, unit tests, full e2e; after merging the portrait library (D481) and the magic items (D482)
typecheck, unit tests and the touched e2e files again. New cases in `npcJob.test.ts` and `characterAi` (1280 and 390 px),
both looked at in screenshots. Gemini is always mocked, so whether the real model sorts sentences well is not verified.

Rozhodnutí v kódu:
- A stated level outside 1-20 counts as missing
- A party's level in the sentence is the character's level unless the text wants it stronger or weaker

For the user to decide: nothing.

Manual browser check for the user: with the real key, "fire mage" (asks for a level), "fire mage, level 5", "fire mage who can
fight a young dragon with three friends", "legendary paladin who has saved the world before".
