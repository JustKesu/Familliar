# Report: look check on desktop and tablet (27. 12. 2026)

Photographed and measured (overflow, clipped text, words broken inside, covered controls, contrast) in both themes: home, wizard (first step only
for a new character), Edit, level up (first steps), every sheet tab and most drawers for 10 characters of levels 1-20, bestiary, NPCs, encounter setup, fight, stat block,
NPC sheet from a fight, generator, portrait library. Widths 1280, 1366 (625 px tall), 1920, 768, 1024; the sheet also at 820. No dialog or drawer was cut off.

Fixed, all in `src/index.css`:
- 1101-1400 px: a two or three-digit HP pushed the HP card to its own line and took 96 px from the tabs. Smaller gaps, below 1340 px also narrower cards.
- 1280 px: the Spells table scrolled sideways by 12 px.
- 761-1100 px: a long name ran under the Normal / Advantage switch; the switch and the rests are now below the name.
- 761-1100 px: "+ Add condition" lay over the condition chips and Defenses was cut; a card with long content takes its own line.
- 761-960 px: names in a fight broke inside the word; the saves take two lines, the HP column is narrower.
- Wizard, Proficiencies: an empty box under the languages (`.wizard__card:empty` lost to a more specific rule).
- Wizard on a tablet: after a step change the heading could stay under the two-line step bar (`scroll-margin-top`).
- Wizard: "Class", "Level", "+2" and "+1" touched their selects.

Verified: typecheck, validate-data, unit tests (4461 passed), full e2e in three parts (1237 passed). New: 5 tests in `tabletSheet.spec.ts`, all five
fail on the old stylesheet.

Seen and left alone: tables of Actions, Spells and Extras scroll sideways on a portrait tablet; the sixth tab wraps there; `--text-mute` has contrast
4.1 on some surfaces; a defeated creature is dimmed on purpose; a long creature name does not fit its field in the setup (it scrolls).

Not verified: steps of a new character after the first, the Remove level dialog, a real tablet.

For the user to decide: nothing new. That the Damage / Heal bar of a fight scrolls away on a computer is already asked in another thread.

Manual browser check for the user: nothing.
