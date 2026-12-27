# Status

Co v appce je a kde to v kódu najít. Oprav řádek, který přestal platit.
Historie je v gitu, důvody v `docs/DECISIONS.md`. Drž soubor pod 20 KB.

- Appka: https://familliar.vercel.app, po pushi na `main` se nasadí sama
- Build order (kroky 1–10 včetně multiclassu), přestavba sheetu a wizardu, mobilní podoba, DM rozhraní a AI generátor
  soubojů jsou hotové
- Schémata uložených dat: postavy 85 (`src/storage/character.ts`), souboje 9 (`src/encounters/encounterStore.ts`),
  knihovna monster 1 (`src/monsters/monsterLibrary.ts`)
- Klíče v localStorage: `familliar:characters`, `familliar:settings`, `familliar:encounters`, `familliar:monsters`,
  `familliar:ai`, `familliar:sync` (jen po přihlášení)
- Otázky: `docs/QUESTIONS.md`. Přijaté mezery: `docs/KNOWN-ACCEPTED.md`. Testy: `docs/TESTING.md`

## Mapa kódu

Obrazovky jsou `src/app/lazyView.tsx` (D497), neimportovat staticky. e2e `loading`.
Výpočty sheetu z dat jdou přes `load(…)` a `build` (`src/sheet/useSheetLoads.ts`, D514), ne přes efekt na `character`.

Review krok wizardu `src/creation/review/ReviewStep.tsx`, pool Expertise `src/creation/expertisePool.ts`, portrét
s oknem pro ořez (D264). Knihovna portrétů: obrázky, autoři a licence v `public/portraits/`, seznam `src/portrait/portraitLibrary.json`,
okno `PortraitLibraryDialog.tsx`, výběr od AI `src/npcGen/aiPortrait.ts`, monstra `src/monsters/monsterPicture.ts` (ruční tabulka).

### DM rozhraní (D431–D452)
Tlačítko DM v `src/app/AppHeader.tsx` (na mobilu skryté jen při otevřeném sheetu). Routy v `src/navigation/route.ts`:
`#/dm` (Encounters), `#/dm/bestiary`, `#/dm/npcs`, `#/dm/npcs/new`, `#/dm/encounter/new`, `#/dm/encounter/<id>`
(příprava), `…/run` (boj), `#/dm/generate` (generátor), `#/dm/generate/<id>` (GB-1); Edit a level up z boje `?fight=` (D513).
Data `data/monsters.json`, `data/legendary-groups.json`,
`data/encounter-rules.json`, `data/cr-statistics.json` (extraktor `extractMonsters()`, `extractCrStatistics()`, řazení
`localeCompare('en')`, validace ve `validate-data.js`, DATA.md „Monsters (MON-1)“). Kód: `src/monsters/` (loader,
`MonsterStatBlock.tsx` s orámovanými hody a od D451 `aiTraits`, `skillLabel`, `monsterLibrary.ts`), `src/dm/`
(`DmPage` — historie hodů, toast, ADV přepínač, `Bestiary` (hledání `text/searchText.ts`), `EncounterList`, `EncounterSetup`
(`PartySheetsField`, `FightEstimateLine`, CR select, Stat block, Save to my monsters, DM notes, Write with AI, Back to
generator), `EncounterRun` (lišta „Not in initiative“, `saveWarning`, sbalené DM notes), `NpcList`, `EncounterGenerator`
(AI, s `encounterId` režim nahrazení)), `src/encounters/` (`encounterStore.ts` klíč `familliar:encounters` schéma 9
s `npcs[]`, `partySheets?`, `group.cr?`, `group.name?`, `group.libraryId?`, `group.aiTraits`, `notes`, `generator?`
snímek (`GeneratorSnapshot`); `encounterDifficulty.ts`, `encounterEdit.ts`,
`combat.ts`, `trackedUses.ts`, `npcStats.ts`, `npcCharacter.ts`, `npcCr.ts`, `fightEstimate.ts`, `generator.ts`,
`scaleMonster.ts`, `aiFill.ts`, `aiNotes.ts`), `src/ai/` (`provider.ts`, `gemini.ts`, `aiSettings.ts`
klíč `familliar:ai`).
NPC = postava s `npc: true` (schéma 73+) v `familliar:characters`; `CharacterStore.markNpc`, `duplicateAsNpc`. Sdílené
skládání kouzel sheetu `src/sheet/combinedSpells.ts`. `ConfirmDialog` s volitelným primárním tlačítkem. Theme token
`--warning`. e2e `dm*` (Gemini vždy mockovaný `page.route`). Statblok zvířat pro Wild Shape / familiary
(`src/sheet/BeastStatBlock.tsx`).

### Mobilní podoba (D428–D430)
Pod 760 px (`src/sheet/useMobileLayout.ts` + `@media (max-width: 760px)`) má sheet pevnou hlavičku
(`.sheet__mobile-header`), spodní lištu `tablist` „Sheet views“ (Stats, Actions, Spells, Inventory, More), More
s pilulkami; řádky Actions / Spells / Extras jako dvouřádkové bloky; wizard kompaktní řádek
`[aria-controls="wizard-step-panel"]` (`WizardMobileStepBar` v `WizardShell.tsx`) a „Step navigation“ jako pevná
spodní lišta. E2e mobilu s `test.use({ viewport: { width: 390, height: 844 } })`.
Tablet (761–1100 px) má desktopový sheet, jen levý sloupec je jeden (280 px, Skills pod Proficiencies); žádná záložka nesmí
sheet roztáhnout přes okno (`max-width` u `.sheet-view`, e2e `tabletSheet`). Notebook 1101–1400 px: užší pruh čísel.
Nejužší hlídaná šířka je 360 px (e2e `mobileNarrow`): popisky voleb a selecty ve wizardu a v drawerech se tam zalamují a nesmí stránku roztáhnout.

### Kniha kouzel Wizarda (D422–D426, D454)
`Character.spellbooks[]` (jen Wizard|XPHB): `spells` s origin `level` / `copied` / `migrated`, `mastery`, `signature`.
Savant picky jsou v knize odvozeně (`subclassSpellChoices`), neukládají se do `spellbooks`. Knihu starých postav doplní
karta po načtení spells.json (`spellbookFill`). Pravidla knihy pro průvodce `src/creation/wizardSpellbook.ts`, Mastery /
Signature `src/spells/wizardBookPicks.ts` (od D454 `withClassBookPicks` založí / zahodí záznam). UI: Manage Spells
sekce Spellbook (`ManageSpellsPanel.tsx` `ClassSpellsManager` prop `spellbook`). Remove level kaskáda v `levelRemoval.ts`.
Upozornění na nepřipravená Savant kouzla na Spells tabu (D426, `unpreparedSavantSpells` v `manageSpellsData.ts`).
Od D454 `ALSO_CASTABLE_WITH_SLOT` má řádek Wizard (Mastery / Signature CAST + upcast).

Připomenutí Concentration po zranění (D487): `ConcentrationReminder.tsx`, spouští `onDamaged` v `HitPoints.tsx`;
u NPC v boji `ConcentrationOptions` (`EncounterRun.tsx`). Incapacitated ji ruší v `setConditions` (D506).
0 HP: `survivalTraits.ts` (D508).

### Armor model Armorera (D486)
`Character.play.armorModel` (`ARMOR_MODELS`), `src/armorer/armorModel.ts`: zbraň modelu jako `HeldWeapon` do `computeWeaponAttacks`,
rychlost, Stealth; select na Actions tabu (`CharacterStore.setArmorModel`). Bez oblečené zbroje nebo modelu poznámka. Počítadla modelu: `ARMOR_MODEL_FEATURES` a `TWO_LIMIT_FEATURES` v `resources.ts` (D490).

### Circle of the Land (D455)
`Character.play.circleLand` (`CIRCLE_LANDS` „Arid Land“… = jména entries v datech), `src/land/land.ts` (`isLandClass`,
`landEntryFor`, `LAND_NOT_CHOSEN`); grant v `extractSubclassAlwaysPreparedSpells` jen pro zvolenou krajinu (volající
předávají `genieEntryFor(…) ?? landEntryFor(…)`), select „Land“ na Spells tabu (`CharacterStore.setCircleLand`).
Nature's Ward (Druid 10): odolnost podle krajiny `damageTypesByLand` ve `featureDamageResponses.ts`; bez krajiny poznámka v draweru
Defenses. Tamtéž `FEATURE_CONDITION_IMMUNITIES`, imunity na conditions ze schopností (`onlyWhile` = podmíněná, jen v draweru); z featů pole `conditionImmune`.

### Kouzla podle slotu a dosah (D488)
`src/spells/spellAtSlot.ts`: ruční tabulky, co vyšší slot mění jen v próze (`detailAtSlot` trvání, Concentration a dosah;
`diceAtSlot`, `hitsAtSlot`, `creaturesAtSlot`); řádky Spells tabu nesou už upravený `detail`. Dosah z featů a podtříd `riderRange` ve
`spellRiders.ts`, útok zbraní `rollsSpellAttack` ve `spellActionRowData.ts`,
True Strike `trueStrike.ts` (D520), Shillelagh `shillelagh.ts` (D522),
připomínka kouzel u útoků zbraní i kouzlem `weaponSpellRiders.ts` (D524, D525, D530). e2e `spellAtSlot`.

### Volba typu poškození (D473, D474)
`Character.play.damageTypeChoices` (rys → volba, „Fire“ / „Bane“), tabulka `src/damageResponses/damageTypeChoices.ts` (pět rysů),
selecty `DamageTypeChoiceSelects` v draweru Defenses, `CharacterStore.setDamageTypeChoice`; řádky s `chosenType` ve
`featureDamageResponses.ts`. Elemental Affinity: poznámka u kouzel `affinityNote`. Dread Allegiance: cantrip `loadAllegianceCantrip`
(combinedSpells.ts). Boon of Energy Resistance: dva typy v
`play.energyResistances`, `EnergyBoonSelects`, `setEnergyResistances`. NPC a postava z věty volí v `buildNpc.ts` (i krajinu druida). e2e `damageTypeChoice`.

### Divine Soul (D460, D465)
`Character.divineSoulAffinity` (`DIVINE_SOUL_AFFINITIES`), `src/divineSoul/` (`isDivineSoulClass`, `affinityEntryFor`,
`AFFINITY_SPELLS` = popisky hlídané testem proti datům, `DivineSoulAffinityChoice`). Volba i grant jdou stejnými místy
jako `genieKind`; `extractSubclassAlwaysPreparedSpells` čte jen zvolenou entry. e2e `divineSoulAffinity`.
Výměna za klerické kouzlo: `Character.divineSoulSpell`, `affinitySwapFor` / `storedAffinitySwap`, `AffinitySpellSwap.tsx`
v `ClassSpellsManager` (prop `affinitySwap`, sheet i wizard), `CharacterStore.setDivineSoulSpell`.

### Portent (D459)
`play.portentDice`, `src/portent/` (`PortentRolls.tsx`), `CharacterStore.setPortentDice`.

### Soul trinkety (D516)
`play.soulTrinkets` (držené, chybí = 2), `src/soulTrinkets/`. Řádek: `ownTrackers`, jako Portent.

### Zbroj, štít a zbraně (D494, D495)
`EquippedGear.training`, `martialArtsBlockedBy`, e2e `sheetCalculations`; `masteries/weaponMaster*.ts`, e2e `weaponMaster`.

### Inventář (D456, D457)
Klíč stohu custom předmětu `customDefinitionKey` (rekurzivně seřazené klíče). `splitOneOff` nekopíruje `pactWeapon`
(D408), `attuned` ani `spellUses`; `returnToStack` slučuje `spellUses` maximem. Granty custom předmětu (kouzla, featy,
invokace) 1× na definici (`customItemGrants.ts`). Druhá kopie téhož předmětu nejde naladit (hláška v Manage Inventory).
Flat bonusy, ability score a bonusy familiára z kopií téhož předmětu jednou (`repeatCopyDetector`, D457). Záporný
ability score z custom předmětu snižuje (min 1). e2e `fixesFSI` (a–i), unit `src/inventory/fixesFSI.test.ts`.

### Pravidla sheetu, která nejsou vidět z kódu (D315, D449, D453, D454)
D315: Fighting Style počítané (`calculation/fightingStyles.ts`), rychlost z featur,
záchrany Monk 14 / Rogue 15 + Aura of Protection, dvě instance Magic Initiate. Odpočinky fungují i při 0 HP.
Bonusy jen z textu featur (dovednosti, iniciativa, záchrany; od D477 i řádky bez čísla `FEATURE_NOTES`): `calculation/featureModifierBonuses.ts`;
druhy pohybu `featureSpeedModes` (`featureSpeed.ts`), kostky Unarmed Strike `unarmedStrikeOptions` (`weaponAttacks.ts`); Potent
Spellcasting: `cantripAddsModifier`. Long Rest ruší dočasné HP. D469: 0 HP končí koncentraci, okamžitá smrt (`isInstantDeath`).
D449: capstony Barbarian / Monk 20 (`CAPSTONES` v `abilityScores.ts`), strop half-featu 20,
Dread Ambusher v iniciativě, min 1 HP za úroveň (korekční řádek), neúplná custom zbroj, Channel Divinity s jedním
dárcem v multiclassu, Stormborn s podmínkou, plné úložiště nezablokuje seznam.
D453: Kensei střelná zbraň jen DEX; invokační kouzla u multiclassu Warlocka; Hit Die minimum 1
v toastu (`DamageRollButton` prop `minimum`); `heldWeaponKey`; neatunovaná pact zbraň +1 z IPW (`magicBonus.applied`);
filtry Actions podle `SpellActionData.timeUnit`.
D454: `classSpellLimits` bez always-prepared picku; `itemOnlyInvocationGrants`; `loadHeldClassPrepared`
s pact tabulkou a Genie; `KnownSpellInputs.speciesGrantedSpells` (pevná kouzla druhu zamčená); `formatDuration` „Until dispelled or triggered“.

### Úvodní obrazovka
`AppHeader.tsx`, `CharacterList.tsx` + `CharacterCard.tsx` (bez NPC, volitelný `badge`), animace `IntroOverlay.tsx`.

### Rasy
S2 cantrip druhu ze seznamu třídy (D278–D280, `speciesCantrip`). S3 Breath Weapon
(D313), S4 výhody na záchrany (D314, D395: `speciesSaveAdvantages.ts`, `classSaveAdvantages.ts`), S5 (D357–D359). Zobrazení jmen druhů D362.

### Ruční tabulky voleb z rysů (prose-only v datech)
Jazyky `src/languages/classFeatureLanguages.ts` (D171, D172, D176, D203, D392 `choice.from`, D396 sloty Hellborn);
dovednosti `src/classSkills/subclassSkillGrants.ts` (D177, D392 Primal Knowledge bez podtřídy, D393 Lore + Fey
Wanderer; Bladesinger Acrobatics/Athletics/Performance/Persuasion); nástroje `classToolChoices.ts`. Nový rys tohoto typu
= řádek v tabulce, vzor RB-1. Jednovolbové pole podtřídy (vzor `elegantCourtierSave` D344, `genieKind` D407 — `src/genie/`, `divineSoulAffinity` D460).
Stav při hraní na postavě (vzor `concentratingOn`, `play.circleLand` D455).
Styly boje podle třídy: kategorie z `featProgression` třídy (D419, Paladin FS:P, Ranger FS:R).
Druhý styl Championa: `subclassStyleProgression` (fightingStyleData.ts), uložený jako volba podtřídy `FS:C` (D463).
Blessed Strikes a Mystic Arcanum: `classFeatureChoices/` (`UNMARKED_CHOICES`, `MysticArcanumPicker`), kouzla na sheet `loadArcanumGrants` (combinedSpells.ts, D463).

### Ruční tabulky bonusů a poolů
Předměty: `itemFlatBonusData.ts` (`CLASS_LIMITED_SPELL_BONUS` D403, `buildBracersOfArcheryBonus` D402, `BRACERS_OF_DEFENSE` D478, `buildDeathSaveBonuses` D484, ze schopností `deathSaveProficiency`, `deathSaveRegainsFrom` v `savingThrows.ts` D492); stálé
účinky známé jen z textu a opravy polí, která říkají víc: `src/inventory/itemTextEffects.ts` (D482, D518, D521, útoky D523, útočníci D526); zbraně
`weaponAttacks.ts` (pakt zbraň D401, `canBePactWeapon` D408, Bracers D402, Battle Ready D479; `abilityFor` s CHA u pakt zbraně D417,
pakt zbraň = zdatnost D421; od NPC-3 exportovaný `averageOf`; od D453 IPW podle `magicBonus.applied`); HP
`maxHitPoints.ts` `HIT_POINT_BONUS_RULES` (4 řádky, D404); dva limity `resources.ts` `TWO_LIMIT_FEATURES` (D405); aliasy
kouzel `SPELL_REF_ALIASES` v `findSpell` (D406). Poznámka k hodu `RollReport.note` (`src/dice/`, D408).
Pool na řádku rysu: `POOL_GRANTING_FEATURES` v `featureActionRowData.ts` (D410);
pool podle textu: `TEXT_POOL_FEATURES` (D416);
maximum poolu podle úrovně podtřídy: `LEVEL_SCALED_USES` v `resources.ts` s volitelným `subclass` (D410,
D416). Počet = modifikátor vlastnosti: `ABILITY_MODIFIER_USES` (D412). Počet = Proficiency Bonus: `PROFICIENCY_BONUS_USES` (D414; rasy
`speciesTraitUses`). Obě platí, jen když text featury frázi obsahuje; od D415 dávají i řádek
v Actions. Pool podle úrovně třídy: `CLASS_LEVEL_POOLS` (D418, D503, 4 řádky).
Počet použití bez značky odpočinku: `UNTAGGED_USES` (D420, D458, D503). Obnova: `SLOT_REFRESHES` (D507), `POOL_REFRESHES` (D515). Skupina akce bez značky:
`UNTAGGED_BONUS_ACTION` v `actionTableFeatureData.ts` (D421, D458). Smysl z textu:
`OPTIONAL_FEATURE_TEXT_SENSES` v `grantedSenses.ts` (D420, Devil's Sight). Nový rys tohoto typu = řádek v tabulce.
Předpoklady featů: `classPrereqInfoFor` (D413), zdatnosti z rysů a featů `featurePrerequisites`, `chosenFeatRefs`; volba vlastnosti `featAbilityLimits.ts` (D501).
Co featy učí (styl, Metamagic, invokace): `featOptionChoices.ts`, nabídka `featOptionPool.ts` (D502).
Utracené nad maximem se kreslí min(spent, max), uložené zůstává (D416).

### Kostky podle úrovně a útoky podtříd (D503–D505)
`FEATURE_VALUES`, u útoků `attackRiders` (`calculation/featureValues.ts`). Zbraně a útoky podtříd: `calculation/subclassWeapons.ts`, Astral Arms v `weaponAttacks.ts`. Kouzla jen
z textu: `SUBCLASS_TEXT_GRANTS`; co z toho je opravdu připravené, řekne `preparedSubclassGrants` (`alsoCastableWithSlot.ts`). Lance Steel Hawka: `inventory/nimbleLancer.ts` (D509). e2e `classKits`, `homebrewFixes`.

### Pooly zdrojů
Pravidlo odpočinku v jiném rysu, než který obnovuje: `shortRestFromOtherFeature`, `shortRestLowersExhaustion` (`resources.ts`, D499), e2e `restRecovery`.
D336 dělí pool po třídách, když ho počítají tabulky dvou držených tříd (`poolGrantingClasses`, `resources.ts`):
Channel Divinity a od D398 Psionic Energy Die (alias sloupce Soulknife v `lookupInTableGroups`). Od D449 s jediným
dárcem max jen z něj. Štítky „(Fighter)“ / „(Rogue)“ jménem třídy, ne podtřídy (D336). Řádky v Actions se slučují
podle jména, výjimky D409 (`poolKeyFromText`, pool dělený po třídách) a D410 (tabulka dárců poolu). Políčka poolu se
ukazují na řádcích s `consumes` a od D410 na dárci (Font of Magic, Monk's Focus, Combat Superiority). Divine Sense
a Vow of Enmity sdílí políčka Channel Divinity. Fond > 10 se kreslí jako čítač [−] [množství] [+]
spent / max (`UseBoxes`, od D427 pole množství, lokální stav, neukládá se; Sorcery Points, Lay on Hands, Focus Points).

### Level up a podtřída (D411, D415)
Zisky level upu (`levelGainsFor`) se po volbě podtřídy na kroku Class přepočítají s ní (kroky, počty, „What's new“).
Review ukazuje třídy s podtřídou.

### Wild Shape, plamen, Edit
Wild Shape formy jdou vybírat ve wizardu i v Manage Extras; otevřená forma s čísly druida bez předmětů a s tím, co posiluje její útoky, `src/beasts/wildShapeStats.ts` (D496, D528, D529). Vyvolaní tvorové
statblok nemají. Edit Character
u jednotřídní postavy dovolí změnit třídu (úroveň v Editu nikdy — `fixedLevel`). Okno Remove level vypisuje ztracené volby.

### Multiclass (D316–D342)
- Model (schéma 57–60): `levelOrder`, `fightingStyles` per třída, `concentratingOn`, `multiclassPicks`;
  `storage/choiceMatch.ts`; `firstClass` (`characterLevel.ts`); F-8 `withRepairedFields`.
- Sheet: záchrany/proficiency, sloty (`characterSpellSlotMaxima`, jeden společný pool D322, i Divine Smite pact slotem), HP z historie, kouzla per třída (Slot/Pact, `combineSpellEntries`), dva pooly
  Channel Divinity (`calculation/classPools.ts`), „From Wizard 4“ v Manage Feats.
- Level up: okno výběru třídy, „+ New class…“ (s důvody zakázaných tříd). Remove level: `levelUp/levelRemoval.ts`
  (kaskáda D347–D352).
- Edit: `ClassSwitcher.tsx`, Expertise a Mastery per třída (`creation/heldClassPicks.ts`). Úrovně voleb po změně
  třídy nebo podtřídy v Editu: `creation/grantSlots.ts` (D461).
- e2e `multiclassEndToEnd`.

### NPC a hráčská postava z věty (D466, D467, D471)
`src/npcGen/`: `npcJob.ts` (volání, změna, undo), `npcJobState.ts` (stav mimo React), `aiNpc.ts` (prompty,
schémata, validace), `buildNpc.ts` (kroky wizardu bez obrazovek, `forPlayer`), `namePicker.ts`, `npcFeats.ts`, `npcGear.ts`. UI
`CharacterGenerator.tsx` v `NpcList` a v `CharacterList` (Create with AI). Nový krok nebo volba ve wizardu patří i do
`buildNpc.ts`; hlídá to test přes všechny podtřídy. Úroveň NPC podle party a obtížnosti a CR podle úrovně (D475):
`src/encounters/npcLevel.ts`, řádek i na kartě NPC v `EncounterSetup`. Kouzla NPC v odhadu souboje (D476): `loadNpcTurns`
v `npcCr.ts`, `damageOver` ve `fightEstimate.ts`; co se počítá, D519, D520, D522 a D527. e2e `dmNpcAi`, `dmNpcCr`, `characterAi`. Změna (D510): `previous` v `buildNpc.ts`, `had` v `namePicker.ts`, `mergeInventory` v `npcGear.ts`.

### AI generátor (Gemini)
Klíč zadává uživatel v appce (AI settings, `src/dm/AiSettingsPanel.tsx`, v Generate, v NPCs i na úvodní obrazovce) a zůstává jen v localStorage toho prohlížeče.
Výchozí model Flash, při chybě 429 záloha Flash-Lite (D450). Druhy chyb a limit 2 minuty `src/ai/` (D498). AI vybírá jen z bestiáře a její traits nesmí obsahovat
čísla. Vyvolání (D468): `src/encounters/aiSummon.ts` (limit síly, text pravidel), `group.aiSummon`, v boji `combat.summoned`
(`fightGroups`, `summonIntoFight`, `dismissSummoned` v `combat.ts`), e2e `dmAiSummon`. Neúspěšný save (D470): `FailedSaveOptions`
v `EncounterRun.tsx`, `rollSecondDie`, `resistLegendary`; sloty NPC `slotLine` v `npcStats.ts`; e2e `dmSaveHelp`. Počet kol u stavu (D485): `conditionRounds`, `tickConditions` v `combat.ts`, e2e `dmConditionRounds`. Evasion, imunity na stavy, recharge kouzel (D489): `evasionTrait` v `trackedUses.ts`, e2e `dmMonsterTraits`. Undead Fortitude a Regeneration (D491): `survival.ts`, e2e `dmSurvival`. Odebraní (D511): `removeAbsent`. NPC v boji (D512, D517): `npcStats.ts`, výhody na savy a imunity i pro sheet `sheet/saveAdvantages.ts`.

### Online uložení (D472), skryté, dokud `src/cloud/firebaseConfig.ts` je null
`src/cloud/`: `merge.ts` (čisté třístranné slučování), `syncEngine.ts` (běh, nahrávání, stav), `localItems.ts` (čtení a zápis
přes `readForSync` / `applySync` skladů), `syncMeta.ts` (`familliar:sync`), `firebaseBackend.ts` (jediné místo s Firebase,
načítá se až při použití), `heldItems.ts` (otevřené editory), `CloudAccount.tsx` (tlačítko v hlavičce). Nový sklad dat musí po
zápisu volat `notifyStored` a mít řádek v `LOCAL_KINDS`; obrazovka, která si data pamatuje, volá `useStoredElsewhere(klíč, …)`
(`src/storage/`, D493: zápis z jiné záložky i z účtu). Koncepty hlídají změnu jinde: `creation/changedElsewhere.ts`, `persist` v `EncounterSetup`. e2e `twoTabs`.
Dokumenty `users/<uid>/items/<druh>_<id>`, pravidla `firestore.rules` (do konzole se vkládají ručně).
