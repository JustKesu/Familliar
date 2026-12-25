# Report: long line under the character name wraps (25. 12. 2026)

- `index.css`: `.sheet__identity` lost `white-space: nowrap` and has `min-width: 0; overflow-wrap: anywhere`. The
  `.sheet__size` nowrap rule is gone, it kept the long "unresolved" size note on one line. The phone overrides that
  undid the nowrap (M-1 ellipsis and its later reversal) are removed as redundant; the phone looks as before
- On desktop a line that does not fit pushes Edit / Level up / Remove level to their own row below it
- `e2e/layoutF30.spec.ts` F-30 f: four classes with subclasses plus an unresolved size, at 1366 and 390 px. It measures
  text rects, not only the element box
- `docs/TESTING.md`: the seed note no longer says the header overflows

Verified: typecheck, unit tests, validate-data, full e2e in two shards. Looked at screenshots at 1366, 800 and 390 px.

Rozhodnutí v kódu: the whole line wraps, nothing is shortened or hidden.

Found, not changed: at 800 px (between the phone layout, up to 760 px, and a full desktop) the whole desktop sheet is about
1111 px wide and is cut off on the right. It comes from the sheet body columns, not from the header line.

For the user to decide: whether the 761 to 1110 px width (tablet, narrow window) should get its own layout.

Manual browser check for the user: none.
