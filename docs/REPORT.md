# Report: random fights in the encounter runner (27. 12. 2026)

Two robots with fixed seeds. The first calls the functions of the fight screen (`src/encounters/randomFights.test.ts`, kept with 200 fights;
3000 fights of 60 steps passed after the fixes) and compares each step with a second, simpler account of turn, round, HP, conditions and rounds,
after a save and a read. It covers groups with one or more rolls, NPCs, summons, players, saves, Magic and Legendary Resistance, Evasion,
healing, conditions with rounds, uses, lair, regeneration, and creatures and players added or removed. The second (temporary, removed) clicked
60 fights in the built app, 30 at 1366 px and 30 at 390 px, with reloads and setup edits: no page or console error, no HP out of range.

Fixed (D511, saved data keep their shape):
- With everybody at 0 HP, Next turn took a round from every condition in the fight although the turn moved by one (`tickConditions`).
- Taking out the acting creature passed over creatures at 0 HP without their round passing (`removeEntry`).
- A player added in the setup during a fight could not join it; a removed one kept getting turns. A removed creature that was acting left the
  fight with nobody marked. `missingFromOrder` takes players, new `removeAbsent` runs when the setup is saved.
- A Regeneration or Recharge reminder stayed open after its creature died in its own turn, so Heal raised a dead Oni.
- An NPC knocked out by a second hit kept the Concentration save of the first; it came back if the same spell was cast again.
- A refused write (storage full) no longer shows reminders for a turn that was not saved.
- Phone: a save with "auto-fail (Unconscious)" broke the name into single letters and pushed the card button off the screen. The save result now
  stands under the name, condition chips stay on one line.

Not simulated: a CR change in the fight (D464, has unit tests), temporary HP of an NPC and its spell slots (written on its sheet).

Verified: typecheck, validate-data, unit tests (4457 passed), full e2e in two halves: 1225 of 1226. The one failure was a race in the F-6
test of `wizardW9.spec.ts` (5 of 40 runs under load), which looked for a radio before the step appeared; it now waits, 40 of 40 passed.
New tests: `randomFights.test.ts`, `combat.test.ts` (D511, D485), e2e in `dmCombat`, `dmSurvival`, `dmSaveHelp` (360 px).

Rozhodnutí v kódu:
- A late player's initiative starts blank, as at the start of a fight, and may stay blank.
- Leaving the setup is applied when the setup is saved, so an old fight with leftovers cleans up on the next save.

For the user to decide: nothing new. The pinned Damage / Next turn bar was left alone, it waits on an earlier question.

Manual browser check for the user: none.
