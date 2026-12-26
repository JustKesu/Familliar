# Report: faster loading on a phone (26. 12. 2026)

Measured on a build served like Vercel (brotli), 390 px, 1.6 Mb/s, 150 ms, CPU 4x slower, median of 3. Time until usable, before / after:

| Screen | First open | Next open |
|---|---|---|
| Character list | 2.6 s / 1.6 s | 0.6 s / 0.5 s |
| Sheet, Wizard 20 | 5.8 s / 5.7 s | 1.5 s / 1.2 s |
| Bestiary | 3.8 s / 3.7 s | 1.1 s / 0.9 s |
| Running fight | 3.7 s / 3.7 s | 1.2 s / 0.7 s |

Pictures were never the problem: the library loads them while scrolling, a fight only its own.

Changed (D497):
- `src/app/lazyView.tsx`: sheet, wizard, level up, DM page, NPC list, AI generator and markup demo are separate downloads. After the
  list loads the rest follows in the background; on the sheet and in a fight 10 s later. A failed download shows a message and Reload.
- `npcGen/npcJobState.ts`, `levelUp/editBlocked.ts` and `characterUpdateInput` in `characterStore.ts` were split out only so the list does
  not pull in the generator, the wizard and level removal. No behaviour changed.
- `dataLoader` asks for `?v=<content hash>` (`vite.config.ts`, empty in unit tests). New `vercel.json` with cache headers only.
- e2e `loading`; three specs that block a data file got `*` at the end of the pattern.

Verified: VERIFIED

Not verified: the headers on the live site, this session's network does not allow familliar.vercel.app. The "next open" numbers rely on them.

Left alone: the first open of a sheet is about 900 KB, mostly spells, items and subclass features. Splitting those files by class would
save roughly half a second once per change of the data, for a rebuild of every loader. Not recommended.

Manual browser check for the user: none.
