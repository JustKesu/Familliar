# Report: Undead Fortitude and Regeneration reminders in a fight (26. 12. 2026, D491)

Added `src/encounters/survival.ts` (traits read from the monster's own text) and its UI in `EncounterRun.tsx`:
- A drop from above 0 to 0 HP opens a CON save in the row: DC 5 + damage taken, exceptions, roll (respects ADV), Set to 1 HP, close
- A turn start of a wounded monster with Regeneration shows a strip: amount, the printed exception, Heal N, close
- Troll, Troll Limb, Revenant and Relentless Juggernaut regenerate from 0 HP, so `nextTurn` no longer skips them until "Dies";
  the mark is `combat.uses[id].rises`, no schema change

Checked first: no earlier decision or KNOWN-ACCEPTED entry left these two out on purpose.

Rozhodnutí v kódu:
- The roll never changes HP by itself; "Set to 1 HP" is offered before the roll too, for physical dice
- An open Fortitude save survives Next turn but not a reload, like the recharge strip
- A fight saved before this change keeps a troll already at 0 HP as dead
- Lowering a troll's CR mid-fight to 0 HP (D464) does not mark it as able to rise

Verified: typecheck, unit tests (every holder in the data), validate-data, full e2e (new `dmSurvival`, desktop and 390 px); then main moved (D490, armor model
counters): typecheck, unit tests and the touched e2e files again.

For the user to decide: nothing; D491 is Claude's choice and can be reverted.

Manual browser check for the user: how the Undead Fortitude lines look in a row on a phone.
