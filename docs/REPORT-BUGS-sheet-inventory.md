Subagenti: 2 361 404 tokenů, 4 min 24 s (25 agentů, 384 volání nástrojů).

# BUGS-sheet-inventory — bug hunt (HUNT-BUGS)

- HEAD: c793a11 (fetch + ff-merge: already up to date)
- Oblast: sheet-inventory — inventář a drawer, equip/hold, attunement, magic bonus, flat bonusy, profíky a ability scores z itemů, custom itemy, munice, měna, startovní vybavení.
- Kusy (8 hunterů): inventoryData · panel-store (ManageInventoryPanel, InventoryTab, characterStore setInventory/setCurrency) · attunement-magic (attunement, magicBonus, itemEffectData, familiarItemBonuses) · flat-prof (itemFlatBonuses, itemFlatBonusData, itemProficiencies, itemProficiencyData) · ability-bonus (itemAbilityScores, itemAbilityScoreData, CustomItemAbilityScoreList, CustomItemBonusList) · custom-grants (customItemGrants, CustomItemGrant/Proficiency/SpellList, itemEntryResolver) · ammo-currency-equip (ammunition, currency, equipActions) · starting-equipment (startingEquipmentData, StartingEquipmentPicker, EquipmentOptionCard, StartingTable).
- Agenti: 8 hunterů, 17 disproverů (1 na nález). Starting-equipment nenašel nic.

## CONFIRMED

1. **High** `src/sheet/ManageInventoryPanel.tsx:85` — Měna: sp/cp > 9 přičítá přetečení znovu při každém dalším blur. 1 gp 5 sp, napíšu 15 do Silver → uloží 2 gp 5 sp, ale pole dál ukazuje 15; každý další focus/blur přidá +1 gp. Příčina: `value` zůstane 5 → `useEffect([value])` draft nereset. Fix: po onCommit vrátit draft na uloženou hodnotu (commit counter / klíč).
2. **High** `src/inventory/inventoryData.ts:511` — `customDefinitionKey` = `JSON.stringify(custom, Object.keys(custom).sort())`; pole jako replacer filtruje i vnořené klíče → `bonuses`, `proficiencies`, `abilityScores` se serializují jako `{}`. Dva custom itemy lišící se jen v nich mají stejný `inventoryRowKey`; `returnToStack` (put down / makeRoomForHands) je sloučí a druhá definice se smaže z uložené postavy. Fix: rekurzivní sorted-key stringify.
3. **High** `src/sheet/ManageInventoryPanel.tsx:911` — `editingIndex` je pozice řádku; resetuje ho jen `removeAt`. Otevřený edit custom itemu + Equip jiného stacku (splitOneOff přidá řádek) nebo Put down (merge ubere řádek) → Save přepíše jiný řádek (jméno + definice) a původní zůstane. Fix: v `applyEquip` zrušit/přemapovat `editingIndex`, když se změní délka inventáře.
4. **Medium** `src/inventory/inventoryData.ts:564` (`splitOneOff`, volá `equipActions.ts:74`; nahlášeno 3 huntery) — split-off řádek dědí `attuned: true`. Attuned stack ×2 při 3/3 → po Equip 4/3 bez refusal (proti D78), flat bonusy z attuned řádku se počítají 2×; Put down zase merge → 3/3. Fix: `attuned` ze split-off řádku vynechat (jako `pactWeapon`, D408).
5. **Medium** `src/inventory/inventoryData.ts:564` + `src/inventory/customItemGrants.ts:21` — tentýž split duplikuje granty custom itemu: kouzla 2× se zkopírovaným `spellUses` (nový řádek začíná utracený, proti D219), featy 2× ve featInstances. Max HP z Tough se nezdvojí (maxHitPoints kontroluje jméno). Fix: grantovat jednou na identickou definici, nebo ve splitu vynechat `spellUses`.
6. **Medium** `src/inventory/inventoryData.ts:584` — `returnToStack` drží pole cílového řádku; `inventoryRowKey` (:489) neobsahuje `spellUses` → spotřebované použití z drženého řádku po Put down zmizí, kouzlo je zase k dispozici bez odpočinku (proti D219). Fix: slučovat `spellUses` maximem per kouzlo, nebo je dát do klíče.
7. **Medium** `src/sheet/itemFlatBonusData.ts:85` — Dva Ring/Cloak of Protection na dvou řádcích, oba attuned → +2 AC a +2 saves. `buildItemFlatBonusGrants` neodduplikuje podle identity itemu; `buildBracersOfArcheryBonus` ve stejném souboru vrací první shodu (dva kódy se neshodují). Fix: aplikovat jednou per (name, source), druhou kopii jako withheld, nebo odmítnout druhé attunement. Viz otázka 1.
8. **Medium** `src/calculation/itemAbilityScores.ts:43` — Custom item s add −2 (prokletý): form (`entryFromRow` odmítá jen 0) i validátor (`describeCustomAbilityScoresProblem`) to přijmou, výpočet `Math.max(0, …)` ho vynuluje; breakdown ukáže „+-2 … no effect“. Fix: buď záporné aplikovat (floor 1), nebo je odmítnout ve formu i validaci. Viz otázka 2.
9. **Medium** `src/inventory/inventoryData.ts:1140` — Copy item: `customItemFromRef` mapuje jen 5 `ITEM_DATA_BONUS_FIELDS`, `bonusWeapon` ne; `addCustom` (ManageInventoryPanel.tsx:973) nenastaví `magicBonus`. Kopie Holy Avenger / +2 Moon Sickle ztratí +N k útoku a zranění, spell attack/DC zůstane; armour `bonusAc` se kopíruje → nekonzistentní. Fix: přenést `bonusWeapon` do `magicBonus` (1–3) nebo na weaponAttack/weaponDamage.
10. **Medium** `src/inventory/ammunition.ts:113` — Otevření balíku munice s `magicBonus` (Arrows (20) +1): `spendAmmo` vytvoří volný řádek jen z name/source a hledá cíl přes `plainKey` → 19 šípů ztratí +1 a sloučí se s obyčejnými. Fix: přenést `magicBonus` a zahrnout ho do klíče.
11. **Low** `src/calculation/attunement.ts:65` (+ `ManageInventoryPanel.tsx:991`) — Custom item attuned, pak se vypne „Requires attunement“: `saveCustom` drží `attuned: true`, `countAttuned` ho dál počítá → zabírá slot, efekty jsou ale „vždy aktivní“. Checkbox zůstane vidět, hráč to může odškrtnout. Fix: v `saveCustom` `unattuned(row)`, když `requiresAttunement !== true`.
12. **Low** `src/inventory/equipActions.ts:64` — Zbroj odložená obléknutím jiné zbroje projde `putDown`, ale ne `returnToStack` → zůstane zvláštní řádek vedle identického (D188 říká vrátit do stacku). Čísla se nemění. Fix: obalit výsledek `returnToStack(…, [displacedIndex])`.

## PLAUSIBLE

Žádné.

## Konflikty s rozhodnutím

- Lessons of the First Ones z Warlocka + z custom itemu = 2 feat sloty (`featInstances.ts:22`) — **D382** (kopie se sčítají). Zamítnuto; jen pozor, že Actions cesta (`itemOnlyInvocations`) je slučuje podle jména — zobrazení se tak může lišit od počtu slotů.
- Kopie Potion of Fire Resistance dává trvalou odolnost (`inventoryData.ts:1138`, kopie ztratí typeCode P → `isConsumable` false) — **D216/D217** (custom item bez attunement platí vždy). Může mást: kopie lektvaru/svitku se chová jako trvalý item; hráč odolnost vidí ve formu a může ji smazat.
- `magicItemLabel('+1 Moon Sickle', 2)` → „+1 Moon Sickle +2“ (`magicBonus.ts:74`) — **D79**, test `magicBonus.test.ts:59-61` to vyžaduje.

## Počty

17 nálezů → 14 CONFIRMED (12 po sloučení duplicit), 0 PLAUSIBLE, 3 REJECTED (vše konflikt s D-číslem), 0 neověřeno.

## Otázky pro uživatele

1. **Dvě kopie stejného magického předmětu (nález 7).** Pravidla neumožňují attunement na dvě kopie stejného předmětu, takže dva Ring of Protection mají dát +1, ne +2. Možnosti: (a) druhé attunement odmítnout s hláškou, (b) povolit, ale bonus počítat jednou a druhý ukázat jako „neplatí“, (c) nechat — DM rozhodne. Doporučuji (a), stejně jako limit 3.
2. **Prokleté předměty se záporným ability score (nález 8).** Má custom item umět snížit vlastnost (např. Síla −2)? (a) ano, snížit, nejvýš na 1; (b) ne, form záporné číslo nepřijme. Doporučuji (a) — prokleté předměty u stolu existují a form je už teď přijímá.
3. **Kopie lektvaru/svitku (konflikt D216).** Má „Copy item“ u spotřebního předmětu přenášet odolnost, která pak platí trvale? (a) nechat (D216), (b) u spotřebních nepřenášet resist/immune, jen popis. Doporučuji (b).
