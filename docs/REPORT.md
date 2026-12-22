# Report: fixed use counts checked (22. 12. 2026)

Investigation only. No code changed. DATA.md has a new section "Fixed use counts stated in prose".

- The September list of 55 "FIXED NUMBER STATED" records was never committed, so it was rebuilt from today's data and
  each count compared with what `computeCharacterResources` returns.
- No wrong number found. Correct at levels 1-20: Channel Divinity (both classes), Wild Shape, Second Wind, Action Surge,
  Indomitable, Favored Enemy, Innate Sorcery, Lay on Hands, Launch.
- Missing numbers: Arcane Shot (2, short rest), Fighting Spirit (3, long rest), 6 Rune Knight runes (1 each, 2 each from
  Fighter 15, short rest), Portent (2 dice, 3 from 14).
- Missing single uses: at least 28 more, almost all XGE/TCE texts whose rest is untagged. Names in DATA.md.

Verified: script comparison and `resources.test.ts` (129 passed). The reference is the rules text in our 5etools data,
not the printed books. Sentences about casting a spell were not searched.

For the user to decide: whether to add the missing counters. It means new rows in the hand tables of
`calculation/resources.ts` (`LEVEL_SCALED_USES`, `UNTAGGED_SINGLE_USE`) and a new entry in DECISIONS.md. Portent needs
its own ruling: it stores rolled values, not uses.

The previous report (documentation cleanup) is at `git show ff21469:docs/REPORT.md`.

Manual browser check for the user: none.
