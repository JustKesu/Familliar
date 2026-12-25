Subagenti: cca 4,03 M tokenů (lovci 1,96 M, vyvraceči 2,07 M), 29 agentů. Běh v cloudu.

# BUGS-wizard — bug hunt (HUNT-BUGS)

- HEAD: b7421e8
- Oblast: `src/creation/` (create, Edit, level up, multiclass Edit) a základní pickery wizardu. Startovní vybavení (prošlo v sheet-inventory) a `src/levelUp/` (souběžný lov) mimo.
- Kusy (8 lovců): state-gates (`wizardState.ts` 1–660, 950–1330) · state-seed-reducer (660–950, 1330–1710) · state-save (1700–2165, `wizardSpellbook.ts`) · wizard-1 (`CharacterWizard.tsx` 1–950) · wizard-2 (950–1985) · wizard-3 (1985–2662, `WizardShell`, `ClassSwitcher`) · review-helpers (`ReviewStep`, `expertisePool`, `heldClassPicks`, `alwaysPreparedOverlap`) · pickers (`abilities`, `backgrounds`, `species`, `speciesSkills`, `classSkills`, `languages`, `toolProficiencies`, `expertise`).
- Agenti: 8 lovců, 21 vyvraceček (1 na nález po sloučení duplicit; J, N, P spojují dvě příbuzné poloviny).
- Všechno je trasováno čtením kódu, nic nebylo spuštěno. Fakta z dat ověřil lead skriptem mimo repozitář (označeno „data ověřena“).
- Nehledáno samostatně: `featAsi`, `hitPoints`, `masteries`, `optionalFeatures`, `fightingStyle`, `kensei`, `subclass`, `classFeatureChoices`, `multiclass`; jen tam, kam vedla stopa z wizardu.

## CONFIRMED

1. **High** `CharacterWizard.tsx:1356` (`draftCharacterForHitPoints`) — Tough z Lessons of the First Ones chybí v draftu, „previous“ ho má. Warlock 5: Edit beze změny a Save → `currentHp` −10, při každém dalším uložení znovu (dolní mez 0). Level up 4→5 → přírůstek o 8 nižší, může být záporný; maximum na Review a v kroku Hit points o 10 nižší. Maximum na sheetu je správně. Netýká se Lessons z předmětu, `maxHpOverride` a nevyplněného `currentHp`. Porušuje D376/D381. Fix: přidat `draftOptionalFeatureChoices` (:506) do draftu i do `maxHpKey` (:1493). Našli 3 lovci.
2. **Medium** `featAsi/featAsiLevels.ts:182` (`abilityScoresBelowLevel`) — Barbarian 20 / Monk 20: capstone +4 se počítá do skóre pod každou kartou ASI. STR 17 + 2 na úrovni 4 → „nad 20“, Next i Save zamčené v create i Edit; naopak +4 falešně splní prerekvizitu featu. Level up 19→20 v pořádku. Porušuje D253/D259. Fix: v této funkci capstony vynechat; přidat classes do deps memo `abilityTableDraft` (`CharacterWizard.tsx:1381`).
3. **Medium** `CharacterWizard.tsx:1494` (`maxHpKey`) — klíč nemá podtřídu. Sorcerer 5 Draconic → jiná podtřída v Edit: Review ukáže staré maximum, `currentHp` se neposune (5 nad maximem); opačně 5 chybí. V create po návratu z Review totéž. Porušuje D381. Fix: přidat `subclass` do klíče. Našli 3 lovci.
4. **Medium** `wizardState.ts:267` (`pruneClassPicks`) — Expertise přežije snížení úrovně. Nový Bard 2 / Ranger 2 / Wizard 2, vybrat Expertise, zpět na úroveň 1 → krok zmizí, uloží se dvojnásobná zdatnost; v Edit nejde opravit a při level upu na 2 je volba už zabraná. Data ověřena (granty na úrovni 2). Fix: prořezat `expertiseSkills`, když grant není. Našli 4 lovci.
5. **Medium** `wizardState.ts:267` + gate `:1070` — volby kouzel podtřídy přežijí snížení úrovně. Bard 6 Lore → 5: picker se nevykreslí, 2 ≠ 0, Next zamčené bez vysvětlení (cesta ven: zvýšit úroveň nebo přepnout podtřídu). Evoker 5 → 3: „3 of 2“; vyprázdněním viditelného slotu Next projde a skrytá volba z úrovně 5 se uloží i do knihy. Data ověřena (Lore 6, 6; Evoker 3, 3, 5, 7…). Fix: nechat jen `grantedAtLevel <= level`, Savant přes `withoutLostSavantPicks`. Našli 3 lovci.
6. **Medium** `beasts/WildShapeFormPicker.tsx:72` + gate `wizardState.ts:1001` — forma, která přestala být legální, se nevypíše, ale počítá se. (a) Nový Druid 3 Moon se 4 formami CR 1 → jiný kruh: „chosen 0“, vše zašedlé, Next projde, CR 1 formy se uloží. (b) Druid 8 → 4 se 7+ nelegálními formami: krok Class zamčený; s méně se uloží. (c) Remove level 8→7 nebo 4→3 a pak Edit: totéž; cesta ven Manage Extras. Data ověřena (23 zvířat CR 1 nebo létajících do CR 1, 7 nelétajících CR 1/2). Fix: vypsat drženou nelegální formu jako odebratelnou s důvodem (vzor `MasteryPicker`). Otázka 2. Našli 3 lovci.
7. **Medium** `classSkills/ClassSkillPicker.tsx:101`, `speciesSkills/SpeciesSkillPicker.tsx:124`, custom background v `BackgroundPicker.tsx` — zaškrtnutá dovednost, kterou později dá i jiný zdroj, je zašedlá a nejde odškrtnout. Fighter s Athletics → Soldier → zpět na Class: volbu nejde vyměnit, jedna zdatnost propadne. Data ověřena (Soldier: Athletics, Intimidation). Proti D18/D44; KNOWN-ACCEPTED „Persuasion bez náhrady“ to nekryje (tam nejde o zamčené políčko). Fix: `disabled={!checked && (Boolean(disabled) || atLimit)}`.
8. **Medium** `CharacterWizard.tsx:2038` — krok Class nedostává dovednosti z druhu (ani `speciesExtraSkill` a `multiclassPicks`). Elf s Perception, zpět na Class, zaškrtnout Perception: bez upozornění, jedna zdatnost propadne. Opačný směr hlídaný je. Data ověřena. Proti D44. Fix: předat všechny zdroje; dělat spolu s nálezem 7.
9. **Medium** `abilities/AbilityScorePicker.tsx:181`, `:278` — hozené kostky a rozdělané přiřazení jsou jen v lokálním stavu. Odejít z kroku před dokončením nebo kliknout na jinou metodu → hody pryč. V Edit kliknutí na Point Buy hned přepíše draft samými 8 a krok zůstane hotový (uložená postava se změní až po Save). Proti D8. Fix: rozdělaný vstup každé metody držet ve stavu wizardu.
10. **Medium** `CharacterWizard.tsx:1455` — multiclass Edit: záchrana Elegant Courtier se počítá jen z aktivní třídy. Wizard 1 / Fighter 7 Champion → Samurai, přepnout zpět na Wizard, Save: na Int/Cha se nezeptá, záchrana chybí. Totéž přidáním Resilient (Wisdom). U Genie zbývá jen postava uložená před GN-1 bez druhu (low); popsaný scénář Fiend → Genie byl vyvrácen (krok Spells vynutí návrat). Proti D344, vzor opravy D349. Fix: brát `heldClassesCondition ?? [aktivní třída]`.
11. **Medium** `CharacterWizard.tsx:1428` (`draftCharacterForProficiencies`) — Review bez `classFeatureChoices` a `kenseiWeapons`. Cleric Protector: chybí Heavy armor a Martial weapons; Druid Warden: Medium armor a Martial weapons; Kensei: „Kensei weapons — not chosen“ i po výběru. Uložená data správně. Data ověřena. Fix: doplnit obě pole, u multiclassu ze všech tříd.
12. **Medium** `CharacterWizard.tsx:506` — Edit s výměnou třídy: Lessons feat dál platí. Warlock (Alert) → Fighter: Alert „already taken“. Warlock (Skilled) → Rogue: Expertise nabídne dovednosti ze Skilled, po uložení je volba bez účinku. Fix: fallback na uložené volby jen při `levelUp`.
13. **Medium** `wizardState.ts:1817` + `CharacterWizard.tsx:1867` — level up smaže uložený background, když se seznam nenačetl nebo ho nezná: zmizí dovednosti a nástroj, Review jméno dál ukazuje. Spouštěč: F5 přímo na level upu s výpadkem `backgrounds.json` / `items.json`, nebo importovaná postava s neznámým backgroundem (to při každém level upu). Custom background v pořádku. Fix: při level upu zapsat `existing.background`.
14. **Medium** `CharacterWizard.tsx:437`, `:557` — jednorázový výpadek načtení na začátku se nezopakuje, i když se pickery vzpamatují. Backgroundy: Next zamčené bez hlášky, pomůže jen začít znovu. Druhy: Elf bez Elven Lineage projde a uloží se (proti D81). Fix: načíst znovu při vstupu do kroku; prázdný seznam druhů = nehotovo; totéž `originFeatLinks` (~481).
15. **Medium** `wizardState.ts:2071` + `ClassOptionalFeaturePicker.tsx:148` — v Edit ztratí vyměněná nebo odškrtnutá a znovu zaškrtnutá invokace / Metamagic úroveň získání. Warlock 1→2, Edit: výměna za Eldritch Mind, Remove level → Warlock 1 se 2 invokacemi; dialog o ní neřekne. Data ověřena (Eldritch Mind i Metamagic bez prerekvizity). Znovu zaškrtnutá porušuje D100; výměna potřebuje rozšířit D334(3), otázka 3.
16. **Medium** `wizardState.ts:1969`, `:2128` — výměna třídy v Edit a pak Remove level. Fighter 1→5 → Warlock 5, zpět na 1: zůstanou všechny invokace bez prerekvizity. Bard 6 → Rogue 6: Expertise zdědí úrovně Barda, Rogue 5 má 4 místo 2. Varianta s výměnou jen podtřídy dohledaná zčásti. Fix: při změně třídy staré úrovně ignorovat a nové volby označit podle grantů nové třídy. Otázka 3.
17. **Medium** `optionalFeatures/OptionalFeaturePicker.tsx:117` — Rune Knight: picker nečte prerekvizity. Fighter 3 si vybere Hill Rune nebo Storm Rune, které data podmiňují úrovní 7. Data ověřena; ověřil lead čtením pickeru a loaderu, samostatného vyvraceče nález neměl. Fix: nesplněnou prerekvizitu zašednout s důvodem jako u invokací.
18. **Low** `wizardState.ts:1141` — kouzlo vyšší úrovně, než na jakou má postava sloty, projde. Sorcerer 5 s Fireball → 3, odebrat jiná kouzla: uloží se. Sheet ho označí „Unavailable at this level“, čísla nezkreslí. Fix: jen u nové postavy prořezat; Edit neblokovat (D106). Otázka 1.
19. **Low** `CharacterWizard.tsx:2291`, `:2384` — Warforged Rogue dostane na výběr Thieves' Tools, Warforged Druid Herbalism Kit, i když je má z třídy; Khoravar navíc nevidí fixní nástroje Artificera a `multiclassPicks`. Volba propadne. Data ověřena. D174 to chce „z jakéhokoli zdroje“, vypočtený seznam ve wizardu ale třídu nezmiňuje. Fix: doplnit nástroje z `computeProficiencies` kromě featů.
20. **Low** `wizardState.ts:1581` (`setSubclass`) — nástroj zvolený v zaniklé podtřídě dál blokuje tentýž nástroj jinde. Monk 3 Kensei s Calligrapher's Supplies → jiná podtřída: Monk slot ho nenabízí. Uložená data správně. Fix: vyfiltrovat `toolChoices` zaniklé podtřídy.
21. **Low** `CharacterWizard.tsx:1084` — „already have it“ nevidí kouzla z Lessons + Magic Initiate, featů z custom předmětů a cantripy Blessed / Druidic Warrior. Paladin s Guidance, pak Magic Initiate: Cleric nabídne Guidance znovu. Proti D71. Fix: předat `draftOptionalFeatureChoices`, `inventory`, `fightingStyles`; pozor na styl bez `source` (`featSpells.ts:417`) a early return na :1079.
22. **Low** `review/ReviewStep.tsx:219` — karta Spells: (a) chybí cantripy Blessed / Druidic Warrior, i ve „Spells added“; (b) v multiclass Editu ukazuje jen kouzla aktivní třídy bez popisku. Uložená data správně. K (b) otázka 4.

Společná příčina 4, 5, 18 a části 6: `setClassChoice` téže třídy nechává volby a `pruneClassPicks` (D251/D256/D260) pokrývá jen některé. Opravovat najednou.

## PLAUSIBLE

Žádné.

## Konflikty s rozhodnutím

- **D341(1) × nález 6:** formy se při přepnutí podtřídy schválně nemažou. Vypsat je jako odebratelné s tím neodporuje. Zamknout Next kvůli nelegální formě je nové pravidlo (D130(4) hlídá jen počet).
- **D99/D100 a D334(3) × nález 15:** nově přidaná volba v Editu úroveň nemá; dědění úrovně zavedlo D334(3) jen pro mastery, Expertise a volby podtřídy.
- **D104, D334(3) × nález 16:** posunout `createdAtLevel` by odporovalo D104; navržený fix ne, ale párování v D334(3) nepočítá se změnou třídy.

## Počty

Po sloučení duplicit zbylo z hlášení lovců 21 nálezů a 1 podnět mimo oblast (nález 17). Celkem 22 CONFIRMED, 0 PLAUSIBLE, 0 celých nálezů REJECTED (vyvrácen jen scénář Genie v nálezu 10), 0 neověřeno.

## Otázky pro uživatele

1. **Kouzla nad úroveň (18):** když u nové postavy snížíš úroveň, má wizard moc vysoká kouzla sám odebrat? Doporučení: ano, stejně jako featy.
2. **Nelegální Wild Shape formy (6):** mají se ukázat s důvodem a pustit dál až po odebrání, nebo jen upozornit? Doporučení: ukázat a nepustit dál.
3. **Remove level po Editu (15, 16):** má nová volba v Editu převzít úroveň té, kterou nahradila, a při výměně třídy dostat úrovně nové třídy? Doporučení: ano, Remove level pak odebere správný počet.
4. **Review u multiclassu (22b):** ukázat kouzla všech tříd, nebo jen aktivní jako dnes? Doporučení: všech, po třídách. U Class options jsi stejné omezení dřív nechal být.
