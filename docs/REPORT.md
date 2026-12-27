# Report: check of the fixes merged since 26. 12. 21:15 UTC (27. 12. 2026)

Compared the app before them (commit before f9dde1f, schema 80) with today's main (schema 83) in a real browser, on characters and fights saved by the old version.

Fixed:
- Edit Character stopped at ASI / Feat for a character saved with Eldritch Adept before D502: the new ability choice blocked Next, although D502
  says these choices may wait. `featsRequiringAbilityChoice` leaves the feat out. e2e `featChoices` d.
- Fight on a phone: a group's saves ran into its title ("one initiative rollS+1"), and the "down, may regenerate" label broke in two.

No other fault found:
- 987 sheets, old against new text: 232 generated (every subclass, levels 3 to 20) and 755 left by the old e2e run, 97 of them multiclass. Every
  difference belongs to D480 to D502.
- 16 hand-made combinations (armour, shield, Martial Arts, Armorer, death saves): differences checked by hand.
- About 4700 clicks on 10 sheets at 1366 and 390 px, 74 saved encounters played at both widths: no error, no sideways scroll.
- Edit Character walked through and saved without a change on the 232 generated characters: apart from the fault above, only the schema version and key order changed.
- Level up opened on 47: same result as before the changes. Most stop at the first step that needs a pick, so whole level ups rest on e2e.
- D497 caching, on a local server sending the headers of `vercel.json`: a second build with changed data shows it after reopening or reload. A tab left
  open keeps the old version until it is reloaded, as before. The live site was not checked, the cloud session cannot reach it.

Verified: typecheck, 4296 unit tests, validate-data, full e2e 1162 of 1162 (9.4 min, 3 workers in the cloud).

Rozhodnutí v kódu: the comparison method is described in TESTING.md; two duplicate notes left STATUS.md to keep it near its size limit.

For the user to decide: nothing new. Still waiting: Human (Resourceful) and Heroic Inspiration on every Long Rest (D167; recommended on).

Still open from other tasks (`git log -p docs/REPORT.md`): party sheets of different levels in the XP bar, stat blocks for companions and
summons, counters for uses that come back for a spell slot, Dueling's +2 (D76), use boxes on phones 16 or 26 px (MN-1).

Manual browser check for the user: none.
