# REPORT — AI-1: fill the encounter generator from a sentence with Gemini (D448)

Setup: fetch + ff-merge (already up to date, HEAD 1a34345), `npm ci`, `e2e:install` — all OK.

## What changed
- `src/ai/provider.ts` (`AiProvider.generateJson(prompt, schema)`, `AiError {kind, message, detail}`), `src/ai/gemini.ts`
  (`geminiRequest`, `parseGeminiResponse`, `geminiProvider(settings, fetch)`), `src/ai/aiSettings.ts` (`familliar:ai`).
- `src/encounters/aiFill.ts`: `aiFillPrompt`, `aiFillSchema`, `validateAiFill`. `generator.ts`: `limitPool(pool, names)`
  (filter after `monsterPool(..., null, null, library)`, no logic copied); `proposalEncounter(..., mainGroupName)`.
- `src/dm/EncounterGenerator.tsx`: AI settings panel, Describe the fight + Fill from description, AI asks, Needs you,
  Preferred monsters chips, Main group name, pool note. CSS appended after `.encounter-generator__vibe` in index.css.
- Changed places: 7 source files + 1 CSS block (well under the ~25 stop limit).
- Docs: D448 added to DECISIONS.md; STATUS.md AI-1 entry; DATA.md: monster names unique across sources (648/0 shared).

## Verified
- typecheck OK; unit 3784 + new (gemini.test.ts 7, aiFill.test.ts 6, generator.test.ts +2) pass (first run had 1 bad
  assertion in my own test, fixed, file re-run green); validate-data 195/195.
- e2e `dmAiFill.spec.ts` a–f + phone b: 7/7 (Gemini mocked with `page.route`, no real call); `dmGenerator.spec.ts` updated
  (Vibe assertion → Fill from description disabled). Full e2e: 916 passed (10.3 min, over the ~3 min guideline).

## Rozhodnutí v kódu
- 400 is mapped to "invalid key" as the prompt says, though Gemini also uses 400 for a bad request; the API text is shown
  under it. 401 too. Other non-200 → "server" ("Google AI returned an error. Try again later.").
- Remove deletes the whole `familliar:ai` entry; the model goes back to the default.
- Needs you: Players/Level only when no sheet is picked and the field is still empty; Length/Danger/Shape when the AI
  returned null (the pill keeps its current value). Badge is `aria-hidden` and referenced by `aria-describedby`.
- With sheets picked, the AI's party numbers are ignored entirely. Type/Environment are overwritten (null → Any).
- Preferred monsters replace the type/environment filters (not intersected); matched case-insensitively, canonical name
  kept, max 6. Unknown names listed: "Not in the bestiary: X. Picked by type and environment instead." If preferred
  names exist but none has stats at Generate: note in the Proposal region, filters used.
- A limited pool that cannot form the shape (e.g. Boss + minions with one monster) gives the existing "No combination"
  error; the prompt asks for a weaker monster for Boss + minions and two for Mixed group.
- AI encounter name = default proposal name (editable there); no separate form field. Main group name: form field,
  frozen into the proposal at Generate; first proposal row shows "Pyromancer Zara (Mage)". Members renamed too.
- Library entries are sent as "My monsters (name | CR | based on)". Schema uses Gemini upper-case types, `nullable`, all
  fields required; monster names are not an enum (648+ values), validated in the app.
- Exact prompt (lists then description are appended line by line):
```
You fill in the form of a D&D 5e (2024 rules) encounter generator from the Dungeon Master's description. The description can be in any language, Czech included.
Rules:
- Use only values from the lists below. Set a field to null when the description does not say it or clearly imply it. Never guess the party size or level.
- partySize = number of player characters (1-20), partyLevel = their level (1-20).
- danger: easy = "Nobody should drop", medium = "Someone might drop", hard = "Someone will likely drop", deadly = "Party could die".
- length: quick fight = "Short", normal = "Medium", long or attrition fight = "Long".
- shape: one strong enemy = "Solo boss", a leader with followers = "Boss + minions", many of one kind = "Horde", several different kinds = "Mixed group".
- preferredMonsters: up to 6 exact names copied from the Monsters or My monsters list that fit the description; an empty array when none fits. For "Boss + minions" include a weaker monster for the minions, for "Mixed group" at least two monsters.
- mainGroupName: a short name for the boss or the main enemy when the description gives or suggests one (e.g. "Pyromancer Zara"), else null.
- encounterName: a short title for the encounter.
- question: one short question to the Dungeon Master only when something the generator needs is missing (e.g. the party level), else null.
- Write mainGroupName, encounterName and question in the language of the description.

Lengths: … / Dangers: … / Shapes: … / Types: … / Environments: …
Monsters (name | CR | type):   ← all 648, ~15.9 k chars
My monsters (name | CR | based on):   ← only when the library has entries

Description:
<text>
```

## Needs the user's decision
- Not verified against the real Gemini API (no key here): model name `gemini-3.5-flash-lite` and acceptance of the schema
  (nullable enums) are unconfirmed; a 400 on the first real call would show as "invalid key" with Google's text.
- Uncommitted user doc changes: none found.

Manual browser check for the user: none - the planning chat checks the looks from screenshots.
Changed screens: DM → Encounters → Generate (form column: AI settings panel, Describe the fight, Fill from description,
AI asks, Needs you badges, Preferred monsters, Main group name; Proposal row with the main group name).
