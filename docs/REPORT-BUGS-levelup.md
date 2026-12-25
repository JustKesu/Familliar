# REPORT-BUGS-levelup — lov chyb v oblasti level up

- **HEAD:** b7421e8. **Oblast:** `src/levelUp/` a větve level upu v `CharacterWizard.tsx`, `wizardState.ts`, `CharacterManager.tsx`, `route.ts`, `src/multiclass/`.
- **Agenti:** 6 lovců + 6 vyvraceček. Odchylka od HUNT-BUGS.md: jedna vyvracečka dostala 2–6 příbuzných nálezů, ne jeden (úspora). Tokeny subagentů: ~2,38 M (1,47 M lov, 0,91 M vyvracení).
- **Jak ověřeno:** jen čtením kódu, nic se nespouštělo. CONFIRMED = cesta kódem dohledaná od začátku do konce, ne zopakovaná v prohlížeči. Tvar dat u 8, 10, 11, 13 a konfliktu 1 ověřil lead jednorázovým skriptem mimo repozitář.
- **Kousky:** (1) levelRemoval: volby; (2) levelRemoval: kouzla, play stav, store; (3) levelGains: třída, kouzla, featy; (4) levelUpSteps, heldPicks, multiclass; (5) tlačítka, dialogy, routy, krok HP; (6) uložení level upu.
- **Překryv s REPORT-BUGS-wizard.md** (souběžný lov, stejný HEAD): 1 = wizard 1, 3 = wizard 13, 4 = wizard 3, 5 = wizard 15, 6 = wizard 16. Opravit jednou. Nových je tu 13.

## CONFIRMED

### High

1. **Tough z Lessons of the First Ones: level up i každé uložení Editu ubere aktuální HP.** `CharacterWizard.tsx` `draftCharacterForHitPoints` (~1355), `draftCharacterForMaxHp` (~1422). Návrh má `grantedFeats`, ale ne `optionalFeatureChoices`, takže `invocationFeatSlots` = 0 a Tough v novém maximu chybí; ve starém je. Warlock 5→6, Con +2, průměr: −3 místo +9. Edit beze změny: −2 × úroveň, opakovaně. Maximum na sheetu je správně. Proti D376, D379, D381. Oprava: přidat `draftOptionalFeatureChoices` do návrhu i do `maxHpKey`.
2. **Ritual Caster z dřívější úrovně zablokuje level up s krokem ASI.** `wizardState.ts` ~1076 a `isCompleteFeatAsiChoice` ~1150, zámek `FeatAsiPicker.tsx` ~114/139. Feat na 4 = 2 kouzla; na 8 se chtějí 3, karta je zamčená, důvod se neukáže, Next zůstane vypnuté. Fighter už 5→6; znovu na 12/16/19. Manage Feats nepomůže (D375), Edit na úrovni 5–7 ano; u multiclass, kde ASI padne na úroveň růstu PB, nepomůže ani ten. Proti záměru D254. Oprava: zamčená karta dovolí přidat kouzla do nového počtu, nebo držené úrovně z kontroly úplnosti vyjmout.
3. **Level up smaže pozadí, když se nenačte jeho záznam (velký dopad, malá pravděpodobnost).** `CharacterWizard.tsx` ~437 (chyba se spolkne), `wizardState.ts` `saveCharacter` `const background`. Selže `backgrounds.json` nebo `items.json`, případně pozadí v datech není: uloží se `background: undefined`, trvale zmizí 2 skilly, nástroj, origin feat, Dark Gift override. Oprava: při level upu psát `existing.background` (jako D337 u `abilityBonus`).

### Medium

4. **Změna jen podtřídy nepřepočítá maximum HP.** `CharacterWizard.tsx` ~1494, `maxHpKey` nemá `subclass`. Edit Sorcerer 5 Draconic 40/40 na jinou: uloží 40 při maximu 35 (opačně o 5 méně). Stejně při návratu na krok Class v level upu a tvorbě. Jen Draconic Resilience. Proti D381a. Oprava: `subclass` do klíče (spolu s 1).
5. **Invokace / metamagic vyměněná v Editu ztratí stamp úrovně a Remove level ji nechá.** `wizardState.ts` ~2076, `levelRemoval.ts` ~170 (bez větve `classRemoved`). Fighter 5 + Warlock 1, výměna v Editu, Remove level: Warlock zmizí, invokace bez prerekvizity zůstane, není v dialogu a dál dává své efekty. D334(3) řeší totéž jen pro masteries, expertise a volby podtřídy. Oprava: dědit stamp nahrazené volby; při `classRemoved` brát všechny featureType té třídy.
6. **Po změně podtřídy nebo třídy v Editu nemají nové volby stamp.** `wizardState.ts` ~2055 a ~2128. (a) Battle Master 3 → Rune Knight, Remove level 3: podtřída pryč, runy zůstanou na Fighterovi 2. (b) Fighter 6 → Rogue 6, Remove level: Rogue 5 má 4 Expertise místo 2, špatné bonusy skillů. Oprava: s podtřídou brát její featureType bez ohledu na stamp; v jednotřídním Editu stampovat podle slotů (vzor `keepHeldClassLevels`).
7. **Zastaralá Expertise: krok žádá výměnu, Save ji odmítne.** `heldPicks.ts` ~95, `wizardState.ts` ~1776, `ExpertisePicker.tsx` ~104. Rogue 5→6; dosažitelné i běžně: Expertise v Survival na 1, Scout na 3, pak level 6. Spor D284 × D108. Obchází se Editem. Oprava: zastaralé volby z kontroly vyjmout a náhradě dát stamp původní volby. Vedlejší: u Scouta picker nepravdivě píše „Not proficient“.
8. **Remove level nechá Agonizing Blast na Warlockovi 1.** `optionSwap.ts` ~193, `levelRemoval.ts` ~190 (`knownSpellNames: []`). Jen když na 2 nahradil invokaci z tvorby (bez stampu). Totéž Repelling Blast a Eldritch Spear (data: Warlock 2 + cantrip). Proti D347. Oprava: v `levelsOf` předat zástupné damaging cantripy před i po.
9. **Přímý přechod mezi dvěma průvodci přes adresu uloží postavu A přes B.** `CharacterManager.tsx` ~458–492, bez `key`. Z `#/character/A/edit` rovnou na `#/character/B/edit` (záložka, skok v historii), stejná úroveň, Save: build B je přepsaný. I `#/new` → edit. V aplikaci na to žádné tlačítko nevede. Oprava: `key` podle id (u level upu i třídy).
10. **Warlock 11/13/15/17: Mystic Arcanum se nikde nevybere.** `spellLevelFilter.ts` ~28 (strop = úroveň pact slotu), `levelGains.ts` `spellsStepGain`. Kouzlo úrovně 6–9 nejde Warlockovi přidat vůbec, jen obchvatem přes custom předmět. V datech je strukturovaně (`spellsKnownProgressionFixedByLevel` 11/13/15/17 → úroveň 6/7/8/9), D21 (volby jen v próze) ho tedy nekryje. Chce nové uložené pole → samostatný úkol.
11. **Champion 7: druhý Fighting Style se nenabídne** (level up, tvorba ani Edit). `fightingStyleData.ts` ~40, `featProgression` podtřídy se nečte. V datech strukturovaně, Champion je jediná podtřída s `featProgression`. Obchvat: Manage Feats → Add Feats, počítá se správně. Uložený tvar dovoluje jeden styl na třídu → samostatný úkol.
12. **Kouzla Eldritch Knighta přejdou na Championa.** `wizardState.ts` `setSubclass` ~1581. Fighter 3 EK, Remove level (kouzla zůstanou, D104), znovu level up jako Champion: kouzla se uloží, chybí upozornění i správa v Manage Spells. Stejně Arcane Trickster. D338 to doslova kryje, záměr D342 je opačný → chce nové D. Oprava: smazat při první volbě podtřídy bez vlastního kouzlení; na Fighterovi 2 ukázat upozornění podle D106.

### Low

13. **Druhá třída nabídne Fighting Style, který postava už má.** `CharacterWizard.tsx` ~2064, `FightingStylePicker.tsx` ~137. Fighter Defense, Paladin 2 Defense: druhý nic nedělá. Žádný styl není v datech repeatable. Oprava: zakázat s důvodem.
14. **Multiclass skill nabízí skill už držený z featu** (Skilled). `CharacterWizard.tsx` ~2327, ~2356; stejně `SubclassSkillSlots` ~2302. Oprava: přidat skilly featů do `heldSkills`.
15. **Artificer 2→3 přeskočí náhradní nástroj** (už drží Smith's Tools, bere Battle Smith). `levelGains.ts` `languagesStepGain` volá `classToolGrantsFor` bez držených nástrojů; regrese D411 proti D176. Sheet volbu ukáže jako nevybranou a jde doplnit v draweru. Oprava: předat držené nástroje.
16. **Koncentrace na kouzle ztraceném s featem, stylem nebo podtřídou neskončí.** `levelRemoval.ts` `candidateSpells`. Sheet ji skryje, ale dialog ji nejmenuje a vrátí se, když postava kouzlo znovu získá. Proti D352. Oprava: doplnit kandidáty i `stillHeld`.
17. **Poškozené `%` v adrese = prázdná stránka.** `route.ts` ~40–62. Proti záměru D151. Oprava: chytit `URIError`, vrátit seznam.
18. **Starý save bez `classSkills` je při vstupu do nové třídy tázán na její startovní skilly**, uloží se první třídě. `CharacterWizard.tsx` ~1733, ~2032. Dnešní aplikace takový save nevytvoří. Oprava: použít `classSkillsClass`.

## PLAUSIBLE

Žádné.

## Konflikty s rozhodnutím

1. **Cleric 7 Blessed Strikes** (Divine Strike / Potent Spellcasting) se neptá, Druidovo Elemental Fury ano. D21, D87: vybírají se jen uzly `options` s počtem; Blessed Strikes má v datech obě možnosti jako odkazy bez něj. U stolu nejde poznamenat, co si Cleric vzal.

## Počty

19 nálezů po sloučení, z toho 1 zamítnut (ztracený klik na Level up po editaci pole) a k tomu konflikt výše. Neověřeno: jen kosmetické `RemoveLevelButton.tsx` `keptSpellsText` („Known…“ místo „Other known…“, když odcházejí jen cantripy stylu nebo zápisy v knize).

## Otázky pro uživatele

1. **Opravit nálezy, které nejsou ve wizard reportu (2, 7, 8, 9, 12–18)?** Doporučení: ano, jedním úkolem, až budou hotové opravy z wizard reportu (stejné soubory).
2. **Kouzla po Eldritch Knightovi (12):** smazat, když si hráč místo něj vezme podtřídu bez kouzel, nebo nechat? Doporučení: smazat; při návratu k EK zůstanou.
3. **Chybějící volby (10, 11, Blessed Strikes):** dodělat? Doporučení: ano, samostatným úkolem, 10 a 11 mění uložená data.
