# Report: portrait library (26. 12. 2026), on branch claude/project-thread-d5glgq, NOT on main

Waiting for Daniel's answer to two cards: publish the library, and pictures for monsters.

- `public/portraits/`: 260 WebP images (6.8 MB) from the core portraits of The Battle for Wesnoth 1.18.0, `CREDITS.txt` (artist and
  license per image, from Wesnoth's `copyrights.csv`, MD5 of every source file matched), `GPL-2.0.txt`.
  GPL v2+ or CC BY-SA 4.0. Left out: ships, images with an unknown artist, one made from a third-party photo.
- `src/portrait/portraitLibrary.json` (catalogue, loaded on demand), `libraryPortrait.ts`, `PortraitLibraryDialog.tsx`;
  `usePortraitUpload` has `browse()`. "Choose from library" in the sheet's portrait menu, "Library" under the wizard square.
  The pick goes through the crop dialog, starting at the top of the figure, and is stored as before (D264, D267): no schema change,
  and online storage grows by the same 256x256 JPEG as with an uploaded picture.
- `src/npcGen/aiPortrait.ts`: an NPC or character made from a sentence gets a portrait the AI picks by name within its species' group.
  Species the library does not show keep the letter. Change with AI never touches the portrait.

Verified: typecheck, validate-data; full unit run before the AI part, then `src/portrait` and `src/npcGen`; e2e `portraitLibrary`, `portrait`
(before `renderPortrait` moved to its own file), `dmNpcAi`. Screenshots at 1280 and 390 px.
NOT run: the full e2e. Run it after merging main and before the push to main.

Rozhodnutí v kódu: groups and names of the pictures, Drow, Duergar, Tiefling, Halfling, Gnome and others get no automatic picture.

Before publishing: a DECISIONS entry for the library with Daniel's answer.

Manual browser check for the user: whether the style of the pictures suits him.
