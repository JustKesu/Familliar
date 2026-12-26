# Report: sheet cut off on a tablet (26. 12. 2026)

At about 800 px wide the whole sheet was wider than the window and cut off on the right. Two causes, both CSS:

- `.sheet-view` is a flex item with auto margins, so it was sized by its content: any wide tab pushed the page out
  (Actions to 1051 px, a Wizard's Spells to 1292 px, so also at 1280). `max-width` is now `min(--page-max-width, 100%)`;
  the tables use the inner horizontal scroll they already had
- The left column is a fixed 580 px. At 761-1100 px it is now one 280 px column (Skills under Proficiencies, still one
  scroll), so the tabs get 425 px and more instead of 125

Verified: typecheck, validate-data, unit 3899, full e2e 993, all passed. New `e2e/tabletSheet.spec.ts` (six tabs of a Wizard at 761, 800, 1024, 1180; one column at 800; two
at 1366). Screenshots of all six tabs of a Fighter and a Wizard at 1366, 1440 and 1920 are byte-identical before and
after. Viewed at 800: Fighter Actions, Wizard Spells.

Rozhodnutí v kódu:
- Tablet range 761-1100 px, column 280 px. The phone layout (D428) starts at 760 px as before

Noticed, not changed:
- On a desktop the sheet moves sideways by 7 to 27 px when switching tabs (same content-based sizing); fixing it would
  change the desktop look
- At 800 px the Spells table still scrolls sideways inside its panel to reach Effect and Notes
- At 800 px the header is tall, its buttons stack under the name

For the user to decide: nothing.

Manual browser check for the user: the sheet on a real tablet, upright.
