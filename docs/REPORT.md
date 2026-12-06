# F-SS — opravy z bug huntu sheet-spells (D454)

HEAD před úkolem 3024d80 (ff, už aktuální). Podklad: docs/REPORT-BUGS-sheet-spells.md.

## Co se změnilo
- **C1** `alsoCastableWithSlot.ts`: řádek `Wizard: true`. Mastery/Signature, které nejsou pickem, mají CAST s upcastem; Signature jde po volném USE seslat ze slotu. Coverage test v `alsoCastableWithSlot.test.ts` přidává „Wizard“ ručně (grant staví combinedSpells.ts, ne data).
- **C2** `classSpellLimits.ts`: chosen záznam s `classOrigins` této třídy nebo `subclassOwners` této třídy (bez owners: jakýkoli subclassOrigin, single-class) se nepočítá. Shoda s alsoGranted v Manage Spells.
- **C3** `optionalFeatureSpells.ts`: nová `itemOnlyInvocationGrants(selection, inventory)` zahodí grant z předmětu, pokud je invokace zároveň zvolená (case-insensitive jméno). Jeden USE řádek a jeden čítač.
- **C4** `withSpellbookSpells` drží záznam s prázdnými `spells`, dokud má mastery/signature. Nová `withClassBookPicks` (wizardBookPicks.ts): přepínač založí `{className, classSource, spells: []}`, když chybí, a záznam zahodí, když nezbude nic. CharacterSheet.tsx ji volá místo `.map(withBookPicks)`.
- **C5** `loadHeldClassPrepared(classes, spellSlotsClassData, genieKind)`: pact tabulka + `genieEntryFor`, stejně jako combinedSpells.ts. Wizard předává `spellSlotsClassData` a `character?.genieKind ?? state.data.genieKind`.
- **C6** `KnownSpellInputs.speciesGrantedSpells`: label `formatSpeciesName(speciesName)` („Tiefling (Infernal Legacy)“), pickerKey null; species cantrip pick se z této části vynechá (zůstává pod svým klíčem). Wizard nově načítá `loadRaceSpells` (draft classes + speciesChoice), chyba načtení zvedá existující D43 poznámku; list předává `raceSpells.spells` do obou volání collectKnownSpells.
- **P2** Summary skript: `range.type` special v datech 0× → beze změny. `permanent` s `ends: [dispel, trigger]` 2× (Glyph of Warding, Symbol) → `formatDuration` ukazuje „Until dispelled or triggered“; `SpellDuration.ends` přidáno do typu. Zapsáno v DATA.md.
- PLAUSIBLE 1 (Circle of the Land, Divine Soul) nedotčeno.

## Ověření
- npm test: 209 souborů, 3827 testů OK (nové: spellsTabData ×2, classSpellLimits, customItemGrants, wizardBookPicks ×2, heldPreparedSpells (reálná data, Genie Warlock 5 Efreeti → Fireball jen s pact tabulkou), knownSpells, spellFormatting).
- npm run typecheck OK, npm run lint jen dřívější warningy.
- npm run e2e: 958 testů, plný běh 3,0 min; 1 pád `WM-1b a` (očekávaný důsledek C1: první řádek Sleep je teď CAST, ne At will) → aserce přesměrována na label řádek, soubor znovu 7/7 OK.
- Nový `e2e/sheetSpellsFSS.spec.ts`: a) Wizard 18 Mastery Sleep + Shatter: Sleep 1 CAST, Shatter 8 CAST (sloty 2–9, Shatter má higher-level text, Sleep ne – ověřeno skriptem); b) Wizard 20 Signature Counterspell + Fly: po Use Counterspell je Cast Counterspell enabled, Fly 7 CAST řádků; c) Life Cleric 3 s 7 leveled picky vč. Bless: žádné `.sheet__spell-count-over`, Manage Spells „Cantrips: 2/3“, „Prepared: 6/6“; d) Tiefling (Infernal Legacy) Wizard 1: Add Fire Bolt disabled s „(already have it from Tiefling (Infernal Legacy))“.
- Subagenti: žádní.

## Rozhodnutí v kódu
- Label pevného kouzla druhu je `formatSpeciesName` (D362 formát), ne surové „Tiefling; Infernal Legacy“.
- Pevná kouzla druhu jsou ve wizardu brána podle draft úrovně postavy (raceSpellsFor gate); kouzla odemčená až vyšší úrovní se nezamykají.
- C3 filtruje podle jména volby ve všech uložených optional-feature volbách (stejně jako itemOnlyInvocations), ne jen EI.
- C2 v single-class bez `subclassOwners` bere každý subclass grant jako grant téže třídy (jiná třída neexistuje).
- Genie kind pro držené třídy ve wizardu: `character?.genieKind`, jinak draft `state.data.genieKind`.

## Otázky / rozhodnutí pro uživatele
- Žádné nové. PLAUSIBLE 1 (Circle of the Land) je další úkol.
- DECISIONS.md D454 přidáno podle zadání; DATA.md doplněno o průzkum range/duration.

## Změněné obrazovky
- Záložka Spells (Wizard 18+/20: CAST řádky u Mastery/Signature; Life Cleric/Ranger: zmizí falešné varování o limitu; invokace z předmětu + pick: jeden USE řádek; Glyph of Warding/Symbol: text trvání).
- Manage Spells (zamčená pevná kouzla druhu; Mastery/Signature u Savant-only knihy).
- Wizard – výběr kouzel (zamčená pevná kouzla druhu; „Already prepared by Warlock“ u Hexblade/Fathomless/Genie).

## Manual browser check for the user
Žádný – vzhled kontroluje plánovací chat ze screenshotů.
