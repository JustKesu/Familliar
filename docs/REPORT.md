# Report: faster loading on a phone (26. 12. 2026)

Measured on a build served like Vercel (brotli), 390 px, 1.6 Mb/s, 150 ms, CPU 4x slower, median of 3. Time until usable, before / after:

| Screen | First open | Next open |
|---|---|---|
| Character list | 2.6 s / 1.6 s | 0.6 s / 0.6 s |
| Sheet, Wizard 20 | 5.8 s / 5.8 s | 1.4 s / 1.3 s |
| Bestiary | 3.8 s / 3.6 s | 1.2 s / 1.0 s |
| Running fight | 3.7 s / 3.7 s | 1.2 s / 0.8 s |

Pictures were never the problem: the library loads them while scrolling, a fight only its own.

Changed (D497):
- `src/app/lazyView.tsx`: sheet, wizard, level up, DM page, NPC list, AI generator and markup demo are separate downloads. After the
  list loads the rest follows in the background; on the sheet and in a fight 10 s later. A failed download shows a message and Reload.
- `npcGen/npcJobState.ts`, `levelUp/editBlocked.ts` and `characterUpdateInput` in `characterStore.ts` were split out only so the list does
  not pull in the generator, the wizard and level removal. No behaviour changed.
- `dataLoader` asks for `?v=<content hash>` (`vite.config.ts`, empty in unit tests). New `vercel.json` with cache headers only.
- e2e `loading`; three specs that block a data file got `*` at the end of the pattern, four level up specs wait for the wizard.

Verified after merging main (D496): typecheck, 4269 unit tests, validate-data, full e2e. 1148 of 1149 passed; the last one opened a list
before the wizard had arrived, its helper now waits (three specs, 192 of 192 on repeat). The app itself was not at fault.

Not verified: the headers on the live site, this session's network does not allow familliar.vercel.app. The "next open" numbers rely on them.

Left alone: the first open of a sheet is about 900 KB, mostly spells, items and subclass features. Splitting those files by class would
save roughly half a second once per change of the data, for a rebuild of every loader. Not recommended.

Still open from other tasks (details in the previous report, `git log -p docs/REPORT.md`): stat blocks for companions and summons, counters
for uses that come back for a spell slot, Dueling's +2 (D76), use boxes on phones 16 or 26 px (MN-1).

Manual browser check for the user: none.
