# Report: AI summoning action for monsters (26. 12. 2026, D468)

"Write with AI" and "Use this" can now give one monster a once-a-day action that summons bestiary creatures.

- `src/encounters/aiSummon.ts`: strength limit (`summonableCount`), rules text, summoned group, `withPossibleSummons` for XP
- `src/encounters/aiNotes.ts`: `summon` in the schema and prompt (list of allowed creatures only when some group qualifies),
  `allowedSummon` validation; the list makes the prompt longer, more so for high-CR summoners
- `src/encounters/combat.ts`: `Combat.summoned`, `fightGroups`, `summonIntoFight`, `dismissSummoned`
- `encounterStore.ts` schema 9: `group.aiSummon`, `group.summonedBy`, `combat.summoned`; migration passes entries through
- UI: SUMMON in Tracked uses, "Summoned by ... / Dismiss" in the turn order, AI action in the setup card and stat block
- `scripts/investigate-monster-summons.mjs` lists the printed summoning actions; DECISIONS D468 added on the user's choices

Verified: typecheck, validate-data, all unit tests, full e2e. New unit file `aiSummon.test.ts`, new e2e `dmAiSummon`.
Setup, card and fight looked at in 1366 and 390 px.
Not verified: a real Gemini answer. There is no key here, so whether the AI picks fitting creatures is untested.

Rozhodnutí v kódu:
- Limit: half the CR, a quarter of the XP, at most 6 creatures
- Possible summons count in the difficulty and the fight estimate from the start
- A dead summoner does not remove its creatures; the DM dismisses them
- "Save to my monsters" does not keep the action, same as AI traits
- NPCs with a full sheet do not get the action; they have spells

For the user to decide: nothing new.

Manual browser check for the user:
- Generate a fight with a necromancer using the real key and judge whether the summoning fits
