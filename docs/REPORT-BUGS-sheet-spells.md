Subagenti: 17 (8 lovců, 9 vyvraceců), 1 842 663 tokenů, 5 min 28 s (327 757 ms), 321 tool callů.

# BUGS-sheet-spells — multi-agent bug hunt

- HEAD: 7221c61 (ff na origin/main, už aktuální).
- Oblast: sheet-spells. Co postava umí za kouzla, kolik jich smí připravit nebo znát, sloty, záložka Spells, Manage Spells a Wizard spellbook.
- Části (8 lovců, každá část měla vlastního agenta):
  1. slots: calculation/spellSlots.ts, spells/spellSlotsClassData.ts, calculation/spellcasting.ts. **0 nálezů.**
  2. counts: calculation/spellCounts.ts, spells/spellCountClassData.ts, sheet/classSpellLimits.ts, spells/classSpellPool.ts, classSpellListData.ts, spellLevelFilter.ts. 1 nález.
  3. subclass: spells/subclassPreparedSpells.ts, subclassSpellChoiceData.ts, heldPreparedSpells.ts. 2 nálezy.
  4. feats: spells/featSpells.ts, featSpellChoiceData.ts, chosenSpellUsage.ts. **0 nálezů.**
  5. species-optfeat: spells/optionalFeatureSpells.ts, optionalFeatureSpellChoiceData.ts, raceSpells.ts, speciesCantripData.ts, speciesSpellcastingAbilityData.ts, alsoCastableWithSlot.ts, knownSpells.ts. 2 nálezy.
  6. spellbook: spells/wizardBookPicks.ts, creation/wizardSpellbook.ts a spellbook v CharacterSheet.tsx. 1 nález.
  7. manage: sheet/ManageSpellsPanel.tsx, manageSpellsData.ts. 1 nález, duplicitní s nálezem z části 6.
  8. tab: sheet/spellsTabData.ts, SpellList.tsx, itemSpellRows.ts, spellFormatting.ts, spells/spellDetailData.ts a záložka Spells v CharacterSheet.tsx. 2 nálezy.
- Fáze Disprove: 9 agentů, na každý nález jeden. Výsledek: 7 CONFIRMED, 2 PLAUSIBLE, 0 REJECTED. Po sloučení duplicit zbývá 6 CONFIRMED a 2 PLAUSIBLE.

## CONFIRMED

1. **medium**, `src/sheet/spellsTabData.ts:190`. Spell Mastery a Signature Spells, které hráč nemá zároveň mezi běžnými picky, nemají řádek CAST ani upcast. Wizard 18 s Mastery na Sleep a Web dostane jen řádek „At will“. Wizard 20 se Signature Fireball dostane jen USE 1/SR, a když tento USE spotřebuje, nemůže kouzlo seslat ze slotu 3 ani výš. XPHB přitom říká, že tato kouzla jsou vždy připravená a dají se seslat ze slotu jako normálně. Příčina: `cast` vyžaduje `chosen`, `isPlainClassGrant` (usage===null) nebo řádek v ALSO_CASTABLE_WITH_SLOT, a ten řádek pro „Wizard“ chybí. D193 ho doplnila pro Druid, Paladin, Ranger a Warlock. Testy F-WM a e2e WM-1b pokrývají jen případ, kdy je kouzlo zároveň pickem. **Oprava:** přidat řádek „Wizard“ do ALSO_CASTABLE_WITH_SLOT, nebo v testu `cast` brát grant s origin 'class' jako castable. K tomu unit test pro Mastery a Signature, které nejsou pickem.
2. **medium**, `src/sheet/classSpellLimits.ts:46`. Varování o překročení limitu na záložce Spells započítává pick, který je zároveň vždy připravený: Life Domain Bless, Ranger Hunter's Mark, Mastery nebo Signature, které jsou už připravené. Manage Spells (pickCounts, alsoGranted, F-7b) tentýž pick nezapočítává, takže tyto dva čítače ukazují různá čísla a záložka Spells hlásí „N+1 prepared, N allowed“. **Oprava:** v classSpellLimits vynechat chosen záznam, který má classOrigins nebo subclassOrigins stejné třídy. Je to totéž pravidlo jako alsoGranted.
3. **medium**, `src/spells/optionalFeatureSpells.ts:256`. Když Warlock invokaci vybral a zároveň ji dává předmět (např. Gift of the Depths), záložka Spells ukazuje dva USE řádky a dva čítače 1/LR (`spell:item:…`). Postava tak má dvě volná seslání místo jednoho. Akce na listu se dedupují (CharacterSheet.tsx:2576, D218), ale tahle cesta ne. **Oprava:** v loadOptionalFeatureGrantedSpells vyřadit z itemGrants ty, jejichž jméno se shoduje s uloženou EI volbou. Stejně to dělá itemOnlyInvocations.
4. **low**, `src/sheet/manageSpellsData.ts:72` a `src/sheet/CharacterSheet.tsx:3836` (sloučený nález z částí 6 a 7). Mastery nebo Signature na Savant kouzle se ztratí, případně nejde uložit. `withSpellbookSpells` při prázdném `spells` zahodí celý záznam knihy i s `mastery` a `signature`, přestože Savant kouzlo v knize zůstává (D424, D425(2)/(4)). Když záznam knihy chybí úplně, `bookPicks.onChange` jen mapuje existující záznamy, takže přepínač nic neudělá. Projeví se to u legacy knihy, ve které byly jen kopírované nebo migrované položky a hráč je odstranil. **Oprava:** záznam ponechat, dokud má mastery nebo signature, a v onChange záznam `{className, classSource, spells: []}` založit, pokud chybí.
5. **low**, `src/spells/heldPreparedSpells.ts:31`. Ve wizardu chybí poznámka „Already prepared by Warlock“ (D331) u patron kouzel Hexblade, Fathomless a Genie. loadHeldClassPrepared volá loadSubclassAlwaysPreparedSpells bez `pactSlotsByLevel` a bez Genie entry, takže větev `expanded` (ř. 582) se přeskočí. List cestou combinedSpells.ts poznámku ukazuje, takže wizard a list se tu liší. Část nálezu o College of Lore vyvraceč zamítl, list tam poznámku také neukazuje. **Oprava:** v heldPreparedSpells použít stejné vstupy jako combinedSpells (pact tabulku, genieEntryFor).
6. **low**, `src/spells/knownSpells.ts:42`. Pevná kouzla z druhu (Tiefling Fire Bolt, Drow Dancing Lights, Wood Elf Druidcraft) nejsou v collectKnownSpells. Wizard i Manage Spells je proto nabízejí jako běžný pick a hráč za ně může utratit cantrip. KnownSpellInputs má jen `speciesCantrip` (D280), raceSpellsFor tam chybí. **Oprava:** přidat vstup speciesGrantedSpells. Viz otázka 2.

## PLAUSIBLE

1. **medium**, `src/spells/subclassPreparedSpells.ts:575-578`. collectFixedGrants běží na každé položce additionalSpells bez filtru na zvolenou položku. Circle of the Land (XPHB) by tak dostal Circle Spells všech čtyř krajin (~12 kouzel na úrovni 3 místo 3). D83 přitom říká, že krajina je stav hry a do uložení volby má být vidět jako nedostupná. Neověřeno: zda data XPHB Land opravdu ukládají 4 pojmenované položky, protože data/ jsou mimo povolený rozsah. Divine Soul má stejný tvar a test subclassPreparedSpells.test.ts:636 dnes očekává všech 5 kouzel. **Ověření:** summary skript, který spočítá položky additionalSpells u Circle of the Land|XPHB. **Oprava:** bez uložené volby z pojmenovaných alternativ nic nedávat (jako u Genie) a ukázat poznámku D76.
2. **low**, `src/sheet/spellFormatting.ts:58`. `range.type === 'special'` se zobrazí jako „Unknown“ místo „Special“ a `permanent` s `ends: ['dispel','trigger']` se vždy zobrazí jako „Until dispelled“. Neověřeno, zda taková data existují. **Oprava:** mapovat 'special' a číst `ends`.

## Konflikty s rozhodnutím

Žádné.

## Počty

Zamítnuto 0, neověřeno 0. Po sloučení zůstalo 8 nálezů z 9. Části slots a feats nenašly nic.

## Otázky pro uživatele

1. **Mastery a Signature bez CAST řádku (CONFIRMED 1).** U stolu: Wizard 18+ nemůže z listu seslat kouzlo ze Spell Mastery ze slotu vyšší úrovně a Wizard 20 nemůže seslat Signature kouzlo ze slotu, když už spotřeboval volné seslání. Možnosti: (a) přidat řádek „Wizard“ do ALSO_CASTABLE_WITH_SLOT, nebo (b) brát každý class grant jako castable. Doporučuji (a), je to nejmenší změna a odpovídá D193.
2. **Pevná kouzla z druhu ve výběru kouzel (CONFIRMED 6).** Má platit totéž co u cantripu podle D280, tedy že kouzlo, které postava už má od druhu (Fire Bolt u Tieflinga), je v pickeru vidět, ale nejde vybrat s textem „already have it from …“? Možnosti: ano, pro všechna pevná kouzla z druhu, nebo ne a ponechat současný stav. Doporučuji ano, jinak si hráč omylem vybere kouzlo, které už má, a přijde o pick.
3. **Circle of the Land (PLAUSIBLE 1).** Pokud se nález potvrdí, má list do doby, než hráč zvolí krajinu, ukazovat Circle Spells jako „nedostupné, zvol krajinu“ (D83 a D76), nebo rovnou přidat volbu krajiny na list? Doporučuji nejdřív ověřit data summary skriptem a potom přidat volbu krajiny, protože ji hráč mění po každém Long Restu.
