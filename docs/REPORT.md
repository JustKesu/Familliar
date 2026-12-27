# Report: bug hunt in the encounter generator (27. 12. 2026)

Checked against the book data: the XP budget table, XP by CR, "spend up to the budget" and the party size multiplier are right, as is
the sum over monsters, scaled groups, NPCs and possible summons. Generator probed on all shapes, lengths and dangers for parties of 1, 4
and 6 at levels 1, 3, 5, 11, 20: always a proposal. AI answers were canned, no live call to Gemini was made.

Fixed (D498):
- `generator.ts`: the named boss is the solo boss and leads a mixed group with count 1; `named` lets described monsters mix at any CR.
- `aiFill.ts` `resolveCreature`: name copied with its CR, plural of a bestiary name.
- `EncounterGenerator.tsx`: a new Fill drops the AI's old main group name; a change answered without `creatures` keeps the picks.
- `gemini.ts` / `provider.ts`: kinds `refused`, `minute-limit`, `timeout` (2 min); limit kept when the lite model fails otherwise. Applies to
  the notes, NPC and character generators too. The fallback note says "limit of", not "daily limit of".

Verified: typecheck, 4276 unit tests, validate-data, full e2e: 1151 of 1152 passed. FS-1 c failed there and in 5 of 12 repeats: its helper
looked for the Fighting style list before the wizard's data arrived (since D497). The helper now waits, 24 of 24 on repeat. The app was not at fault.

Rozhodnutí v kódu: everything in D498. The quota ids (`PerMinute`, `PerDay`) are from knowledge of the API, its docs were not reachable; an
answer without them keeps the daily message.

For the user to decide: party sheets of different levels. The XP bar multiplies the typed level by the player count (D433) and ignores the
levels of the picked sheets; the fight estimate below it does use them. The book only knows one party level. Recommended: count each sheet
at its own level, the rest at the typed one, and show the bar with sheets alone. Places: `partyThresholds` callers in `EncounterSetup`,
`EncounterGenerator`, `EncounterList`, `EncounterRun`.

Left alone: two very different CRs clamp at ±4 rows of scaling (D447), so an Adult Red Dragon for level 5 stays "Closest match found".

Still open from other tasks (`git log -p docs/REPORT.md`): stat blocks for companions and summons, counters for uses that come back for a
spell slot, Dueling's +2 (D76), use boxes on phones 16 or 26 px (MN-1).

Manual browser check for the user: none.
