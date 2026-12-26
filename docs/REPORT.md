# Report: bug hunt in saving (26. 12. 2026)

Scope: data in this browser only (characters, NPCs, encounters, monster library, settings). Online saving (D472) was left out.
Fixes are D493.

Fixed:
- Two tabs: every screen kept its old copy and the next click wrote it back. New `src/storage/useStoredElsewhere.ts` re-reads on the
  browser's `storage` event; used by CharacterManager, EncounterList, EncounterRun, its NPCs and `useMonsterLibrary`.
- Notes, Appearance, Backstory (`TextSection`): the draft ignored a newer stored text and typing wrote the old one back.
- Edit and level up replaced the whole character with the state from when the wizard opened, hit points and inventory included.
  `src/creation/changedElsewhere.ts`; the wizard keeps the character it opened (`AsOpened`) and compares at save.
- Encounter setup replaced a setup saved elsewhere without a word. First Save now warns, second replaces.
- Fight: a refused write to an NPC's sheet was followed by a successful save of the fight, which cleared the error. Now nothing changes.
- "Clear encounter data" was offered for data saved by a newer app version.
- Phone: the error of a refused save stood above the sheet, out of sight after scrolling.
- Export released the file right after the click, which Safari on iPhone may answer with an empty file. Precaution, not reproduced here.
- Import file pickers accept `.json` by name too, some phones do not know its type. Precaution, not reproduced here.

Checked, no bug found:
- Import and stored data: about 20 000 damaged variants of 4 built characters (every field, 11 wrong values, one-off script, not kept).
  Each was refused with a readable message or loaded and stayed editable; export and import returned the same character.
- Failed import leaves the store as it was. Damaged and newer characters survive every write. Read in code: migrations, NPC copy, delete.

Verified: typecheck, unit tests, validate-data, full e2e (1127). New `e2e/twoTabs.spec.ts`: every scenario fails on the old code.

Rozhodnutí v kódu: English wording of the three new messages; theme and flame do not follow another tab, nothing is lost there.

For the user to decide: nothing.
Gap left as is: a note refused on a full storage stays only in the text field; leaving the sheet loses it (the error says it was not saved).

Manual browser check for the user: Export on an iPhone, if there is one at hand.
