# Report: portrait library and monster pictures (26. 12. 2026, D481)

- `public/portraits/`: 260 WebP images (6.8 MB) from the core portraits of The Battle for Wesnoth 1.18.0, GPL v2+ or CC BY-SA 4.0.
  `CREDITS.txt` has artist and license per image, from Wesnoth's `copyrights.csv` (MD5 of every source file matched). Left out: ships,
  images with an unknown artist, one made from a third-party photo.
- `src/portrait/`: `portraitLibrary.json` (loaded on demand), `libraryPortrait.ts`, `PortraitLibraryDialog.tsx`, `renderPortrait.ts`
  (moved out of the crop dialog). "Choose from library" in the sheet's portrait menu, "Library" under the wizard square. The pick goes
  through the crop dialog and is stored as before (D264, D267): no schema change, online storage grows as with an uploaded picture.
- `src/npcGen/aiPortrait.ts`: an NPC or character made from a sentence gets a portrait the AI picks by name within its species' group.
  Species the library does not show keep the letter. Change with AI never touches the portrait.
- `src/monsters/monsterPicture.ts`: a manual table, 71 monsters (Daniel: only where the picture fits). Shown in the stat block and in
  the fight. A renamed monster gets none, it may be reskinned. NPCs in a fight show their own portrait.

Verified: typecheck, unit tests, validate-data, full e2e (before the last small merge of main, D480; then unit and the touched e2e again). New e2e `portraitLibrary`, `monsterPictures`, one case in `dmNpcAi`.
Screenshots at 1280 and 390 px.

Rozhodnutí v kódu: names and groups of the pictures, which monsters have one, no thumbnails in the bestiary list (most rows have none),
Drow, Duergar, Tiefling, Halfling, Gnome and others get no automatic picture.

Manual browser check for the user: whether the pictures suit him.
