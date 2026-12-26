# Report: online saving, hidden until there is a Firebase project (26. 12. 2026, D472)

Characters, NPCs, encounters, own monsters and settings sync to a Firebase account. Nothing is visible and the SDK is not
downloaded while `firebaseConfig` in `src/cloud/firebaseConfig.ts` is null.

- New `src/cloud/`, `src/storage/syncItems.ts`, `firestore.rules`; stores got `readForSync` and `applySync` and announce writes
- New dependency `firebase`, in its own chunk (180 kB gzip) loaded only with a config
- No schema change of saved data; new key `familliar:sync` only after signing in

Verified: typecheck, unit tests, validate-data, full e2e. Against the local Firebase emulator: access rules, and two real
browsers (1366 and 390 px) with first sign-in, live change, offline edit on both, the older copy, reload. Google's own
sign-in window was not tried, it needs the real project.

Rozhodnutí v kódu:
- On phones the button is a cloud icon, the words are only its label; header spacing is tighter when it is there
- An upload starts 1.5 s after an edit, or when the page is hidden
- One item over 1 MB is reported and skipped, the rest still syncs

Next, once the user sends the config:
- Fill in `firebaseConfig`, delete `e2e/cloudAccount.spec.ts`, the user pastes `firestore.rules` into the console
- Check that familliar.vercel.app is an authorized domain and try the sign-in on a phone

Known limits: a character moved between devices by Export and Import before the first sign-in will appear twice, because an
import gets a new id. The same encounter run on two devices at once ends as two versions.

Manual browser check for the user: none until the sign-in is switched on.
