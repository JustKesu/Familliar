# Testing

Jak psát e2e testy, jak zkontrolovat vzhled a na čem se už někdo zasekl.

## Kde to běží

- Na PC trvá plné e2e asi 3 minuty. V cloudu ho pusť na 4 workerech, `npm run e2e -- --workers=4 --trace off`: 8 až 9 minut místo 9–10,
  dva plné běhy bez jediného pádu (27. 12.). Pusť ho na pozadí s limitem 30 minut (popředí se utne po 10) a nic velkého vedle něj.
  Jde to i v popředí na dvě půlky po 4 minutách: přidej `--shard=1/2`, pak `--shard=2/2`.
  Když se utne, doběhni jen soubory, které chybí, a napiš to.
- `npm run e2e` si appku sestaví a spustí sám. Celý běh neopakuj kvůli jednomu testu, použij `-g "<jméno testu>"`.
- Chybí-li v cloudu prohlížeč, stahuje se z `cdn.playwright.dev`, který musí být v síti prostředí povolený.

## Seedy

- Postava v e2e se vkládá do localStorage jako stav, který appka umí sama vyrobit, včetně `currentHp`. Starší schémata
  se migrují. Vadný záznam ukáže kartu Damaged.
- Úroveň, počet i číslo v testu ověř v datech, nehádej. Zkoušej i kombinace: kouzlo, které je zároveň vybrané i dané.
- Seed pro level up potřebuje kompletní volby, krok s volbami se prochází pokaždé. Wizard musí v kroku Spells plnit
  knihu. Bez bonusů z backgroundu má Edit zamčené kroky. Vzácný jazyk nesmí být jazyk z tvorby.
- Seed bez velikosti druhu (Human, Tiefling bez `speciesSize`) má v hlavičce dlouhé „unresolved…“ (podtitul se zalomí).
- Seed souboje musí projít validací (`npcs[]` potřebuje `id`, `characterId`, `name`, `cr`), jinak souboj tiše zmizí.
- Při změně schématu přepiš natvrdo psané `schemaVersion` v `levelOrder`, `stableIds` a `spellbookSB1`, u soubojů
  v testech `dm*`.
- Sdílené helpery patří do `e2e/wizard.ts`, Playwright nedovolí import z jiného specu. `createFighter` umí přes
  `FighterOptions.classStep` i jinou třídu.

Odkud opsat seed (soubory `e2e/<jméno>.spec.ts`):

| Potřebuju | Spec |
|---|---|
| multiclass | `multiclass*`, `reviewFixes*`, `multiclassPools`, `rbFixes` |
| level up a výměna voleb | `levelUpSwap`, `levelUpSubclassGains`, `subclassSpellcastingPrereq` |
| Warlock | `pactWeapon`, `genieKind`, `reviewFixesQ` (`warlock3`, `warlock9`), `hexbladeDevilsSight`, `spellAliases` |
| Wizard a kniha kouzel | `spellbookSB1`–`SB3`, `spellMasteryWM1b`, `sheetSpellsFSS`, `reviewFixesHLSB` (`evoker3`) |
| Edit s nedokončenou volbou (Druid, Fighter / Warlock Genie) | `wizardFixesFW` |
| wizard, kde se po změně volby zaseklo Next nebo uložení | `wizardDeadEnds` |
| Edit, kde dovednost už drží podtřída nebo feat, a změna povolání v Editu | `editHeldSkills` |
| Fighter | `poolGrantorTracker` (Battle Master), `proficiencyBonusUses` (Rune Knight), `abilityUses`, `psionicPools` |
| Paladin, Cleric | `layOnHands`, `poolAmountLH2`, `fixesFSC`, `fightingStyleClassFeats` |
| Druid, Bard, Ranger, Barbarian | `circleLand`, `twoLimits`, `rb2`, `primalHellbornRB1` |
| Sorcerer, Monk | `innateSorcery`, `divineSoulAffinity`, `poolGrantorTracker`, `fixesFSA` (Kensei) |
| útoky a kostky podtříd (Soulknife, Beast, Zealot, Stars, Fey Wanderer) | `classKits` |
| pád na 0 HP, Magical Cunning, bublina s hodem na mobilu | `tableDelays` |
| volba typu odolnosti | `damageTypeChoice` |
| předměty | `fixesFSI`, `bracersOfArchery`, `itemSpellBonusClass`, `itemCostWeight` |
| custom background | `customBackgroundCB1` |
| mobil | `mobileSheetM1`, `mobileRowsM2`, `mobileWizardM3`; šířka 360: `mobileNarrow` |
| tablet a notebook (pruh čísel, stavy, souboj, lišta wizardu) | `tabletSheet` |
| NPC v souboji s vlastnostmi ze sheetu | `dmNpcSheetEffects` |
| DM | `dmEncounters`, `dmCombat`, `dmTrackedUses`, `dmRolls`, `dmNpcs`, `dmNpcCombat`, `dmFightEstimate`, `dmGenerator` |
| druhá záložka, odmítnutý zápis (plné úložiště) | `twoTabs` (`otherTab`, `refuseWrites`) |
| AI (mock) | `dmAiFill`, `dmAiNotes`, `dmAiSummon`, `dmBackToGenerator` |

Pořadí, HP, stavy a kola v souboji hlídá `src/encounters/randomFights.test.ts`: 200 náhodných soubojů s pevným seedem proti druhému,
jednoduššímu výpočtu. Nová akce v souboji tam patří také. Pro větší lov zvyš `FIGHTS` na pár tisíc.

## Pasti v selektorech

  Od úrovně 7 bere Champion druhý styl Interception (D463).
- Level up: klik na Level up otevře okno, teprve klik na třídu („Fighter 4 → 5“) pokračuje.
- Short Rest má na mobilu aria-label „Short rest“, na desktopu „Short Rest“: `/^short rest$/i`.
- Záložka sheetu: `getByRole('tabpanel', { name: 'Spells' })`, holé `[role=tabpanel]` najde šest panelů.
- Pool nad 10 nemá `.sheet__use-box`, ale čítač `[role=group][aria-label$=" uses"]`.
- Bestiář: klikej na `.bestiary__row` podle přesného jména, `.first()` po psaní chytí nefiltrovaný řádek.
- Boj má na mobilu jinou lištu, „Save: none“ je tlačítko, ne combobox.
- `ariaSnapshot` nevypisuje `<option>` uvnitř `<optgroup>`.
- Animace jsou v testech vypnuté. Test animace potřebuje `test.use({ reducedMotion: 'no-preference' })`.
- Data se stahují s `?v=<hash>` (D497): `page.route` na ně potřebuje hvězdičku na konci, `**/data/feats.json*`.
- Obrazovka po přechodu přijde o chvilku později (D497): než smyčka zkouší `isVisible()` nebo `count()`, počkej na `nextButton`.
- Selhání načtení jedné třídy v e2e nejde navodit, testuj ho unit testem.
- Testy v `src/markup/` čtou celé `data/`. Nový tag v datech chce úpravu `src/markup/tags.ts` a `npm run survey-markup`.

## Kontrola vzhledu

Dělá ji ten, kdo má v zadání vizuální kontrolu, po každé změně vzhledu. Změna jen v číslech ji nepotřebuje.

1. Napiš dočasný `e2e/zzA.spec.ts` se seedem z hotového specu a s fotkami. Musí projít typecheckem.
2. Foť na 1366×1000, na 390×844 a na 360×640 (`deviceScaleFactor: 2`), spusť `npm run e2e -- e2e/zzA.spec.ts`.
3. Přetečení neměř jen na dokumentu: projdi i vnitřní kontejnery (`scrollWidth > clientWidth`) a prvky s pravým okrajem
   za šířkou obrazovky. Překrývání v řádku měř bounding boxy.
4. Zkontroluj i obsah: prázdné buňky, „unresolved“, skupinu řádku, stav přepínačů, nejširší řádek, extrémní volby a na
   mobilu to, co se po akci objeví pod okrajem.
5. Smaž `e2e/zzA.spec.ts` a `test-results/`, `git status --short` musí být prázdný.
6. Uživateli pošli dvě až tři ořezané fotky.

Panely sheetu mají pevnou výšku: pro celou záložku jim v testu nastav `height: auto; overflow: visible`. Kartu
v Bestiáři foť přes `locator('.monster-card')`. Po `scrollIntoView` ve wizardu použij `block: 'center'`, jinak prvek
zakryje lišta kroků. Příprava souboje je na celou stránku obří, foť jen její část.

## Porovnání se starší verzí

Když se na `main` sešlo víc oprav najednou: starý commit do `git worktree` mimo repozitář, sestav obě verze a otevři v nich stejné postavy.
Text celého sheetu (všechny panely `.sheet__panel` zviditelněné přes CSS) porovnej po řádcích, rozdíl musí patřit k některému D.

- Postavy vyrobí ve staré verzi `buildNpc` pro všechny podtřídy (dočasný vitest), další jsou v localStorage na konci starých e2e.
- Seed vkládej přes `addInitScript` a každé stránce dej vlastní kontext. Jinak zápis jedné stránky vrátí druhou na seznam (D493).
- Edit Character bez změny a Save nesmí v uložené postavě změnit nic než verzi schématu a pořadí klíčů.

## Online uložení a emulátor Firebase

`npm test` zkouší slučování proti účtu v paměti (`src/cloud/syncTestKit.ts`). Pravidla přístupu a skutečnou knihovnu zkouší
`firebaseBackend.emulator.test.ts`, který se bez emulátoru přeskočí. Po změně `firestore.rules` nebo `firebaseBackend.ts`:

1. Mimo repozitář: `npm i firebase-tools@14` (novější chce Javu 25) a `firebase.json` s pravidly a emulátory auth 9099,
   firestore 8080.
2. `firebase emulators:exec --project demo-familliar "cd <repo> && npx vitest run src/cloud/firebaseBackend"`, v cloudu s
   `NO_PROXY=127.0.0.1,localhost`.
3. Změněná pravidla se musí ručně vložit do Firebase konzole, push je tam nenahraje.
