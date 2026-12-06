# LAND-1 — volba krajiny Circle of the Land na sheetu (D455)

HEAD před úkolem d47ade7 (ff, už aktuální). Podklad: docs/REPORT-BUGS-sheet-spells.md, PLAUSIBLE 1.

## Co se změnilo
- **A** Schéma 73 → 74: `Character.play.circleLand?: CircleLand` (`CIRCLE_LANDS` = „Arid Land“, „Polar Land“, „Temperate Land“, „Tropical Land“ = jména entries v datech). Validace v `describePlayError` (neznámá hodnota = chyba, jako `genieKind`), `toCharacterPlayState`, `storedPlayState`. Migrace 73→74 jen taguje.
- **B** `extractSubclassAlwaysPreparedSpells`: pro Circle of the Land|XPHB (Druid|XPHB) se `collectFixedGrants` volá jen na entry zvolené krajiny; bez krajiny žádná Circle Spells. Nový `src/land/land.ts` (`isLandClass`, `hasLand`, `landEntryFor`, `LAND_NOT_CHOSEN`). Volající předávají `genieEntryFor(…) ?? landEntryFor(…)`: combinedSpells.ts (sheet + encounter), wizard náhled subclass grantů a `loadHeldClassPrepared(…, circleLand)` (D331). Divine Soul a The Genie beze změny.
- **C** Záložka Spells: `<label>Land <select>` (—, Arid, Polar, Temperate, Tropical) u poznámky Genie; bez krajiny poznámka „unresolved — Choose your land to get Circle Spells“. Změna volá `CharacterStore.setCircleLand` (CharacterManager → `onEditCircleLand`), uloží se hned, bez kontroly odpočinku.
- **D** Nature's Ward na sheetu neexistuje (featureDamageResponses.ts ho záměrně vynechává jako „typ podle volby, kterou nic neukládá“). Nestavěno.
- **E** `buildCharacter` zahodí `circleLand`, když žádná třída není Circle of the Land (Edit na jinou subclass, level up, uložení po Remove level). `levelRemovalCore` při ztrátě subclass (Druid 3 → 2) krajinu odebere z `play` a hlásí „Land: Arid Land“ v seznamu ztrát. `setCircleLand` u postavy bez Land Druida nic neuloží.

## Data (scripts/land1-survey.js, nekomitnuto)
Subclassy s >1 pojmenovanou entry: Circle of the Land|XPHB (jen `prepared`, Druid 3/5/7/9), Divine Soul|XGE (Good/Evil/Law/Chaos/Neutrality, `known` + `expanded`), The Genie|TCE (`expanded`). Jména a úrovně kouzel všech čtyř krajin zapsány v DATA.md; všechna se v spells.json najdou.

## Ověření
- npm test: 210 souborů, 3840 testů OK. Nové: `src/land/land.test.ts` (reálná data: každá krajina na Druid 9 = přesně jejích 6 kouzel s úrovní, Temperate na Druid 6 = 4 kouzla, bez krajiny prázdné, `landEntryFor`), characterStore (set/replace/clear, Long Rest krajinu drží, Moon ji neuloží, update na Circle of the Sea ji smaže, „Swamp Land“ = nečitelný záznam), migrations 73→74 + „is the last step“ = 74, levelRemoval (Druid 3 → krajina pryč + „Land: Arid Land“, Druid 4 drží). Fixture `levelGains.fixtures.ts` dostala Druid třídu + „Druid Subclass“ na 3.
- npm run typecheck OK, npm run lint jen dřívější warningy.
- npm run e2e: 961 testů OK, 2,9 min. Nový `e2e/circleLand.spec.ts` (Land Druid 6, seed schéma 73): a) bez krajiny poznámka, žádné kouzlo ze 4 krajin, Speak with Animals ano; b) Temperate → Shocking Grasp, Sleep, Misty Step, Lightning Bolt, ne Freedom of Movement/Tree Stride ani ostatní krajiny, uloženo, reload drží; c) Arid → Fire Bolt, Burning Hands, Blur, Fireball, Temperate zmizí, ne Blight/Wall of Stone; d) 390×844 select viditelný, Polar → Sleet Storm, bez horizontálního přetečení. e) odpadá (D). Aserce schemaVersion 73 → 74 v levelOrder, stableIds, spellbookSB1.
- Subagenti: žádní.

## Rozhodnutí v kódu
- Krajina v `play` (jako concentratingOn), ne top-level jako `genieKind`; Long Rest ji nemaže.
- Seznam krajin je konstanta `CIRCLE_LANDS` (jako `GENIE_KINDS`), shoda s daty hlídá land.test.ts; label ořezává „ Land“.
- Grant se filtruje podle identity subclass (Circle of the Land|XPHB + Druid|XPHB), ne obecně „víc pojmenovaných entries“ — jinak by se změnil Divine Soul.
- Wizard (level up) čte krajinu z uložené postavy; při tvorbě postavy krajina neexistuje, náhled Circle Spells je prázdný.
- Neznámá krajina v uložených datech = chyba validace (jako genieKind), ne tichá oprava.

## Otázky / rozhodnutí pro uživatele
- Divine Soul|XGE má stejný tvar (5 entries s `known`) a `collectFixedGrants` běží na všech — pravděpodobně stejná chyba jako Land, nezměněno podle zadání.
- Nature's Ward (Druid 10) podle krajiny je teď proveditelný (krajina se ukládá) — samostatný úkol, pokud ho chceš.
- Netrackované docs/REPORT-*.md (REVIEW-*, MULTICLASS, SPECIES) nejsou změny tohoto úkolu; podle zadání (stage jen vlastní soubory) nekomitnuty.

## Změněné obrazovky
- Záložka Spells u Circle of the Land Druida: select „Land“ + poznámka bez krajiny; Circle Spells jen zvolené krajiny.
- Remove level u Land Druida 3: v seznamu ztrát řádek „Land: …“.
- Wizard (level up Land Druida): náhled subclass kouzel jen ze zvolené krajiny.

## Manual browser check for the user
Žádný – vzhled kontroluje plánovací chat ze screenshotů.
