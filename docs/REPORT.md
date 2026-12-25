# Report: Portent rolls (25. 12. 2026, D459)

The user picked "Políčka s hozenými čísly" for Portent, the last item left open by D458.
Merged with the parallel header wrap task; its report is `git show aeb06bc:docs/REPORT.md`. After the merge only
typecheck, `portent.spec.ts` and `layoutF30.spec.ts` were run again.

- Schema 75: `Character.play.portentDice`, up to 3 places, each `{ value 1-20, used?: true }` or null. The migration
  only tags. Validated in `validate.ts`, and the three e2e specs with a hard-coded version were bumped
- `src/portent/portent.ts`: `portentDieCount` (Diviner 3: 2, 14: 3), `portentDiceWithin`. `PortentRolls.tsx` is the row
  control on Actions and Features: number fields, a used box each, a Roll button while a place is empty
- `CharacterStore.setPortentDice`; `update` trims to what the class has; `RestFields.portentDice: null` from
  `afterLongRest`; `levelRemoval.ts` drops and lists lost rolls
- DECISIONS D459 added on the user's choice; DATA.md and STATUS.md updated

Verified: typecheck, validate-data 195/195, full e2e in two shards (980) passed. Unit: 3884 of 3885 in the full run; the
one failure was a load race in the "Pact of the Chain" Notes test of `CharacterSheet.test.tsx`, unrelated to Portent. It
now waits for the text, and the whole file passes; the full unit suite was not run again after that. New `e2e/portent.spec.ts`
(a typing, use, reload, both rests; b invalid number; c three dice at 390 px). Checked by eye at 1366 and 390 px.

Rozhodnutí v kódu:
- A Long Rest only empties the fields, it does not roll, so a player with physical dice types them in
- Roll fills only empty places and goes to the roll history; a value outside 1-20 is not stored
- A used roll is struck through and can be undone
- The text of Greater Portent keeps its own row without a control

For the user to decide:
- Features usable again for a spell slot (Universal Speech, Performance of Creation and 5 more, DATA.md) have no counter

Manual browser check for the user: none.
