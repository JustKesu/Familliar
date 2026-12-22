# Known and accepted

Podivnosti a mezery appky, které uživatel viděl nebo které přijalo review, a nechal je být. Nejsou to chyby
k nahlášení. Lov chyb (`docs/HUNT-BUGS.md`) si tenhle seznam bere jako „Known and accepted, not findings“.
Když se bod opraví, smaž ho. Nový bod přidávej jen se souhlasem uživatele.

---

- **F-SI / D457 (8. 12., rozhodnutí agenta):** reset draftu jen u peněžních polí (množství se ukládá jak je napsané);
  edit custom předmětu se zavře jen když se změní řádky na pozicích 0..editovaný (přidání na konec ho nezruší), platí
  i pro Equip ze záložky Inventory; `returnToStack` najde i stoh lišící se jen attunementem; „1× na definici“ i pro
  invokace z předmětu (bere první grantující řádek); postihy vlastností až po zvýšeních; „Already have it from …“ jen
  u pevných kouzel druhu (ostatní zdroje v Manage Spells i „your species cantrip“ a pickery wizardu dál se závorkami);
  `formatSpeciesName` i na kartě seslání druhu a v provenance. **Nechané:** přesun attunementu na jinou kopii téhož
  custom předmětu → její kouzla začínají nevyčerpaná. Copy item lektvaru / svitku dál přenáší odolnost (Daniel: nechat,
  D216). Rozpis vlastnosti píše „base: +15“ (formát beze změny).
- **Hlavička sheetu (8. 12.):** dlouhý podtitulek („unresolved — …“) se nezalamuje a běží pod Normal / Advantage /
  Short Rest — fronta 6.
- **GB-1 / F-SA / F-SS / LAND-1 (6. 12., rozhodnutí agentů):** GB-1 — nahrazení drží jméno a NPC, `players` sjednocení
  jmen z deníků; bez klíče poznámky zůstanou („DM notes stay as they are.“); `dropped` a AI jméno se neukládají; zaniklé
  deníky se při obnovení vynechají. F-SA — Kensei střelná zbraň dál smí větší kostku Martial Arts; kouzla minute / hour
  jen pod All / Attack; „Nothing here“ pod Action dál jako dřív. F-SS — label kouzla druhu `formatSpeciesName`; zámek
  podle draft úrovně; C2 v single-class bere každý subclass grant jako téže třídy. LAND-1 — krajina v `play`, Long Rest
  ji nemaže; při tvorbě postavy náhled Circle Spells prázdný (krajina ještě neexistuje); neznámá krajina v souboru =
  karta Damaged; poznámka bez krajiny „unresolved — Choose your land…“ (stejný vzor jako Genie).
- **Short Rest při 0 HP** jde dokončit (lov 6. 12. nález 3) — Daniel dřív „nechat“ (po review sheetu).
- **AI / SCL (30. 11., rozhodnutí agentů):** uložený model `gemini-3.5-flash-lite` z AI-1 se bere jako ručně zadaný
  (bez zálohy); preferovaná monstra nejsou v „current form“ promptu (odebraný chip se po Change it může vrátit);
  párování „a few giant crabs“ bez přesného jména dá „Crab“ (nejkratší); Boss + minions s jedním monstrem → „No
  combination“; job poznámek jen v paměti (reload zruší); traits s číslovkami slovy projdou; DM notes v boji jen na
  obrazovce boje, ne na kroku iniciativy; škálovaný `xpLair` se zahodí; pasivní Perception se neškáluje; Rename
  v knihovně nemění souboje; import knihovny přeskočí stejné id / recept; Swarm of Insects Spider Climb (data, „DM's
  choice“). (Description / environment se k souboji neukládají — vyřešeno GB-1.)
- **F-BUGS (29. 11., rozhodnutí agenta):** NPC s neznámým bonusem savu nedostane výsledek savu (DM ručně); NPC
  s ručně zadanou iniciativou má bonus 0; skupina, která přešla na jeden hod až během boje, se nabízí po členech;
  nový člen dostane max HP skupiny; auto-fail vyhrává nad Restrained; G, H, K bez nového testu; PLAUSIBLE řazení
  denních kouzel neověřeno proti datům.
- **GEN (28. 11., nechané, detail `claude/GEN-PLAN.md` „Nechané“):** dialog Delete postavy neříká o `partySheets`;
  odhad jen s monstry / NPC; Boss + minions může mít slabého bosse; pilulky < 44 px; generátor nepoužívá NPC;
  formulář se neukládá (od GB-1 se ukládá snímek k souboji).
- **NPC (27. 11., verdikty R-MON, opravy F-MON D440):** příznak NPC se při tvorbě zapisuje druhým zápisem (`markNpc`);
  Duplicate jen v menu „⋯“; import jen na úvodní obrazovce (od F-MON s hláškou); přesměrování ze smazaného id vede
  domů; NPC bez `currentHp` začíná na max; Exhaustion z boje = úroveň 1; NPC řádek na mobilu bez ADV; odhad CR: kouzla
  1+ a rysy (Sneak Attack, Rage) se nepočítají, Eldritch Blast × paprsky; „No CR“ nastavené před doběhnutím odhadu se
  přepíše.
- **DM / MON (27. 11., nechané, rozhodnutí agentů v D432–D436):** tlačítko DM na mobilu skryté při otevřeném sheetu;
  shoda iniciativy: hráč před monstrem; neznámé monstrum max HP 1 a +0; výběr / Amount / Save / DC / otevřená karta se
  neukládají; Exhaustion bez úrovně; „15000 XP“ bez oddělovače; recharge bloků kouzlení se nesleduje; pruh připomínky
  recharge se neukládá; zkratky použití (LR, LA, PB) z počátečních písmen; „or M/Day in Domain“ sdílí přepínač „In
  lair“; karta Bestiary na desktopu sticky se scrollem; MON-6: `{@dice 1d4 × 10}` jen text, dovednost „+N (+N while
  in snake form)“ hází prvním číslem, historie hodů se neukládá, na mobilu bublina nahoře. (Člen přidaný v přípravě
  po startu — vyřešeno D444 A.)
- **MOBIL (22.–23. 11., nechané):** rozbalený detail kouzla na mobilu má desktopové odsazení (Casting Time / hodnota);
  řádky Actions tabulky na mobilu nemají rozbalení, poznámky zbraně jsou na 2. řádku; ikona Short Rest vypadá jako
  kapka; zavření seznamu kroků wizardu i Escape (agent, nepožadováno).
- **LH-2 (22. 11., nechané):** pole množství je per instance (Actions a Features & Traits každý své); hodnota > max se
  v poli nepřepisuje, ořízne ji `spendResource`.
- **SB / WM (19.–20. 11., verdikty R-HLSB keep):** kniha zůstane v úložišti po změně třídy v Editu;
  staré Savant postavy ztratily Savant kouzla z připravených (od D426 upozornění); Signature štítek „1/short or long
  rest (no slot)“, ne „1 free cast“; způsobilost Mastery se kontroluje jen v UI; level up 17→18 bez e2e (jen render
  test Review); pick s neznámou úrovní se do knihy nepřidá; origin `level` nemá Remove from spellbook. (Toggle Mastery
  u Savant kouzla bez záznamu knihy — vyřešeno D454.)
- **HL / F-HL (13. 11., nechané):** u monka je pact zbraň
  se selektorem STR/DEX/CHA; přepnutí stylu boje maže zvolené cantripy; cantripy stylu nejdou měnit v Manage Feats;
  štítek „Hexblade, Warlock 1“ u Hexblade's Curse (starší podtřída na třídě 2024); netrackované skripty HL v cloudu
  zmizely. (Lay on Hands čítač ±1 — vyřešeno LH-2.)
- **Hexadin + Lirael / 12. 11. (nechané):** startovní vybavení se nenasazuje (hráč nasadí sám); druhá
  kopie stejného kouzla z jiné třídy (Bane Warlock + oath) se povolí (pravidla 2024 to dovolují); řádky always-prepared
  kouzel podtřídy v Actions bez štítku třídy (Bane, Hold Person — Spells tab štítek má); XDMG futuristické zbraně
  (Antimatter Rifle…) v seznamu masteries; Divine Smite / Hellish Rebuke dvakrát v Spells (CAST + USE 1/LR — záměr);
  Skilled z Noble background se volí až v Manage Feats; Persuasion z pozadí i třídy bez náhrady (2024 náhradu nedává).
- **R-PB (12. 11., nechané):** Flash of Genius Short Rest návrat (EFA) se nečte (fix later); velikost Superiority /
  Psionic Die se neukazuje (fix later); Battle Master ze starší knihy bez maxima (nenastane). (Giant's Might v Bonus
  Action — opraveno F-HL D421.)
- **Trojka / 11. 11. (nechané):** AU-1 nepřidal Spell-Storing Item, Perfected Armor (EFA), Reanimator's Skill Set (RHW);
  levelRemoval/multiclassLevelUp nepředávají vlastnosti → maximum D412 tam unknown (R-PB keep); Remove level nechá
  přebytečně připravené kouzlo (záměr); Rogue mastery list u multiclassu ukazuje všechny zbraně (správně); Booming
  Blade dosah „5-foot radius“ (data). Dueling nepřičítán (D76).
- **SP-1 (3. 11., nechané):** Superior Technique (TCE) a Martial Adept nedávají vlastní pool (fond má jen Battle Master);
  řádky utrácející pool jen prózou bez políček (viz Nerozhodnuté).
- **F-Q (1. 11., nechané):** při rozdělení stohu zůstává značka Pact weapon na stohu, ne na kusu v ruce (hráč ji
  přesune přepínačem; od D456 totéž attunement). Odebrání custom předmětu, který dává Pact of the Blade, značku nesmaže
  (bez účinku).
- **GN-1 (27. 10., nechané):** volba džina je v kroku Proficiencies (ne Class options) a je povinná — stará Genie
  postava ji musí vybrat v Editu nebo (od F-Q) při level upu. Rámeček skupiny „Genie Kind“ je dvojitý (box v boxu, jako
  Elegant Courtier). STATUS.md zmiňoval pickery Storm Herald / Divine Soul v QUESTIONS — tam nejsou.
- **Průchod QUESTIONS (nechané, 25. 10.; verdikty R-Q keep):** Bracers of Archery nedají zdatnost s Longbow/Shortbow
  (Daniel: nechat); Bracers se počítají při attunement, „worn“ se nekontroluje; neattuned Bracers bez řádku
  „considered“. IB-1: třída se páruje jen jménem. TL-1: staré hodnoty `resourceUses` pod holým jménem smaže nejbližší
  Long Rest; Aberrant Dragonmark spell limit sdílí počítadlo s free castem; štítky (free spell / slot recovery,
  benefit / spell, Drain / Transmute) napsal agent. R-Q: neplatné `pactWeapon` / `genieKind` v ručně upraveném souboru
  → karta Damaged (jako ostatní pole). Multiclass Warlock Genie bez e2e. (PW-1 nenaladěná zbraň blokuje IPW — změněno
  D453.)
- **F-RB / R-RB (nechané):** `levelGains` hlásí Hellborn 1 jazyk i při obou známých (fix later); College of Lore pick,
  který se později zdvojí, se tiše „promrhá“ (bez varování, předexistující pro D177 granty). A-1: Manage Feats píše
  „From level 4“ / „Strength +2“, sekce Feats „From Barbarian 4“ / „STR +2“ (záměr).
- **RB (nechané):** Hellborn — starý pick zůstane a počítá se, i když jsou později oba jazyky známé. Psychic Blade
  vyřazen z poolu i Soulknifovi (jeho mastery se do počtu nepočítá). Rage řádek pod záchranami trvale s podmínkou
  (stav „raging“ appka nesleduje — totéž Bladesong: AC/rychlost/koncentrace při aktivním Bladesongu se nepočítají).
  Zealous Presence / Fortifying Soul (výhoda pro jiné) vynechány. Rocborne Whispers of Knowledge jen text (Daniel).
  Rare jazyky (Abyssal…) při tvorbě nejdou — podle pravidel 2024; Daniel má Draconic jako náhradu. Bonus Rage damage,
  odolnosti a STR k dovednostem při Rage se nepočítají — appka nemá stav „raging“.
- **TGS2 (nechané, verdikty R-TGS2):** damage ridery podtříd jen text (Hellfire Claw…) — keep; rest tagy daly 6 prvkům
  řádek v Actions — keep; tagy akcí daly řádek v Actions i prvkům bez počítadla (Medic, Soar, Steel Grace, Spirit Hand)
  — keep; Ghost Walker / Money Talks / Whispers bez počítadla (D43; od D412 mají počítadlo podle WIS/CHA);
  Detect Thoughts za Hit Dice jen text; Arcane Conduit
  odolnost proti kouzlům jen text; Expeditious Command vnitřní „bonus action“ bez tagu — keep; Psi Warrior TCE se
  neextrahuje — keep. Test D386 volá `resourceKeyFor` přímo, ne přes celý řetězec splitu (kryje guard + e2e TGS2-4b).
  Aether Monk + Wizard: sloučený Mage Hand přes Wizard INT místo WIS (bez vlivu). Money Talks e2e kontroluje „aspoň
  jeden řádek“, ne přesný počet.
- **RV-1 (nechané):** multiclass level up — `baseline.fightingStyle` je styl aktivní třídy, netestováno; zisk manévrů
  bez výměny bez e2e (seed Fighter 7 chybí).
- **Custom background (nechané):** R-CB nález 5 — `withMaxHpFollow` dělá 2× `loadCharacterMaxHp` na každé kliknutí
  v inventáři (řešit jen při zpomalení); mřížka `ToolProficiencyPicker` platí i u knižních pozadí (keep); H-1 e2e c
  poll nezachytí pozdní zápis; zahozená duplicitní invokace (D385) se nehlásí. Custom background nemá pole na vlastní
  rys pozadí — text jde do Notes.
- **C-1 / H-1 / I-1 (nechané):** „swim 40 ft.“ zalomení ve sloupci Speed; volby Chain Master přežijí změnu formy
  familiara; level up z 0 HP přičte přírůstek (Daniel: nechat); I-1 „(xN)“ počítá jen kopie z třídy, kopie z předmětu
  pod „From items“; Take again zakázáno, dokud je kopie vyměněná; appka nezná jednorázové použití kouzla z předmětu
  (Spellwrought Tattoo jako 1×/LR); Remove level nevrací vyměněnou kopii invokace (D345.5).
- **Blok B (nechané):** review nález 6 (klíč čekajících řádků Lessons indexem, kosmetika), nález 7 (Class options
  v Review u multiclass Editu jen aktivní třída); Agonizing/Repelling volba cantripu se neukládá (D372).
- **F-41 (nechané):** custom předměty bez váhy; nosnost se nepočítá.
- **F-38–F-40 (nechané):** 30 dalších `waitFor` s 1 s timeoutem (Daniel: až při pádu; F-41 cloud 3 timeouty v 1. běhu);
  Transform neukládá aktuální formu ani nemá návrat; Fighter 5 / Warlock 5 — při shodě vyhrává Extra Attack.
- **F-36 / F-37 (nechané):** 21 kouzel s více kostkami bez popisku (Daniel: nechat); texty karty Savant / Lore napsal
  agent (Lore: always prepared, Bard spells); velké mezery uvnitř karty Savant; dlouhé jednoslovné jméno se v kartě
  postavy láme.
- **F-33–F-35 (nechané):** Mooncloak / Holy Star bez kostek (D206); GFB pořadí řádků úzkým pravidlem „secondary
  creature“; Genasi pevná čtveřice ve `formatSpeciesName`; Review ve wizardu u variant „displayName — optionName“.
- **F-31–F-32b (nechané):** kategorie featů bez štítku neprověřeny; default Manage Extras se volí jen při otevření.
- **S5 / F-29 (nechané):** ridery Lupin Shove, Shifter bonusová akce; varování zbroje jen Tortle.
- **F-25 / F-26 (nechané):** dvojí parsování seznamu při zápisu; nečitelné záznamy se přesunou na konec; round-trip
  JSON mění jen okrajové hodnoty (D355); import vícezáznamového souboru hlásí jen první vadný.
- **F-17–F-24 (nechané):** F-19 Wisdom „už zdatný“ nepočítá custom předměty; shrnutí level upu Fightera 7 Samurai
  hlásí Elegant Courtier i bez volby; stará `elegantCourtierSave` oživne; F-17 chybí trvalý datový guard; F-22
  familiar se maže vždy; holé `.sort()` na řetězcích (7 míst); fixture Tome s prerekvizitou, kterou data nemají.
- **Review M11 + F-16/F-16b (nechané):** F-14 nebere subclass filter-choice picky; duplikáty always-prepared odebere až
  wizard; F-16 test (f) vynechán; `setSubclass` na `null` maže class kouzla.
- **Review M10 + F-12, M8–M9 + F-11, M5–M7 (nechané):** netagované fighting styly; optional-feature řádky bez
  per-class poolu; koncentrace na kouzlo featu i odebrané třídy končí; překonané věty D333–D335.
- **Po review sheetu (nechané):** Short Rest při 0 HP (Daniel: nechat); Roving climb/swim; minimum 0 u kostek;
  sloty jazyků Deft Explorer. (Defense u neúplné custom zbroje — vyřešeno D449.)
- **S3/S4:** Breath Weapon neukazuje poloviční damage; Kobold štítek „Defiance“.
- **Úvodní obrazovka:** při chybě načtení jen karta New; uhlíky ~15 s.
- **Wizard po review E-1+W-9 (nechané):** nadpis Spells u postavy jen s cantripem rasy není odkaz; nadpis Feats
  skáče na ASI/Feat; Review Proficiencies v Edit nevidí předměty; `heldForFeat` nevidí Boon of Skill.
- **Rasy:** Githyanki, Reborn — Daniel: nechat. **Manual/Rolled** shodné číslo = hod (nechat).
- **Portrét:** uloží se jen ořez; EXIF jen Chromium. **Plamen:** bez stropu částic.
- **Custom předměty:** Find Familiar / Mage Armor nezapnou Extras/AC; Copy item nepřenáší Feats/Invocations/Spells/
  Ability scores (od D456 přenáší `bonusWeapon`); `maxHpOverride` přebíjí bonus předmětu; Tome z předmětu bez volby
  kouzel; featy číslované podle pořadí. Book of Vile Darkness nepodporován (D221). Weapon Mastery z předmětu (Daniel:
  nechat).
- **Manage Feats:** filter-choice featy a Strixhaven Initiate editovatelné od B-4a (D375). Smazání cantripu neruší
  invokaci (Daniel: nechat).
- Bard pod 10 bez štítku Magical Secrets; hledání EK/AT „Search Fighter spells“; léčivá kouzla bez `{@scaledice}`
  bez kostek; Actions damage kouzel bez typu.
- DG feat v ASI i u pozadí (D205); podvolby featu z pozadí Next neblokují (D179).
- Speak with Dead `rest` obal neověřen; Unfettered Mind jen v draweru záchran; kouzlo bez slotů má prázdný sloupec;
  Pact of the Chain Find Familiar „Ritual“; Serpentine Spellcasting (D186); `levelRemoval.ts` nepředává rysy druhu.
- Two-Weapon Fighting: Dual Wielder, Nick, Thrown mimo rozsah (D187). Martial Adept volby se neukládají (R6).
- Multiclass gate class kouzel jen unit test (D192); mastery u pojmenovaných magických zbraní se neukáže; sheet
  jména vybraných masteries neukazuje.
- Aria-label čtverečků použití; wizard nevidí nástroje z featů (D174); volby Mastermind/Kensei/Artificer klíčované
  jménem podtřídy; Khoravar volba trvalá; `named` weapon grant bez source; Changeling EFA 5 vs 4; Tavern Brawler;
  Deft Explorer sčítá Expertise.
- D163 překonáno D166.
- E2E šum „NO_COLOR“ a Vite chunk.
- Inventář: množství 0, dvojitý řádek munice. (Munice s magickým bonusem se při otevření balíku nesloučí — D456 H.)
- `DECISIONS.md` mezera D113/D114; 36 rule-2 zásob bez trackeru; pickery podtříd Divine Soul (`claude/VOLBY.md`;
  Storm Herald D400 nechat); domácí kontrola A1/A2 neproběhla.
