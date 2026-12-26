# Report: bug hunt in the unhunted parts of the sheet (26. 12. 2026, D469)

Read: hit points, death saves, rests, conditions, extras, Wild Shape, senses, species traits, features tab, Manage Feats,
header, dice, and the new Mystic Arcanum, Blessed Strikes, Champion 7, Divine Soul swap and Portent. Then every class,
subclass and feat text was scanned for always-on bonuses and compared with the code (DATA.md, last section).

Fixed:
- Thaumaturge, Magician, Otherworldly Glamour, Elegant Courtier: +WIS to their skills, passives included
- Potent Spellcasting (Cleric and Druid 7): +WIS to that class's cantrip damage on Actions, Spells and in the NPC CR
- Rakish Audacity, Tactical Wit (initiative); Hungering Might (CON save); Soul of the Forge (AC)
- Speed: Boon of Speed, Mark of Passage, Squat Nimbleness, Aura of Alacrity, Superior Mobility, Windswept
- Senses: Blind Fighting picked as a class or subclass style; Sight Beyond Sight (Monk 17)
- Long Rest ends temporary hit points (XPHB); the old code comment and test said the opposite
- Manage Feats lists the subclass's extra Fighting Style
- D469 (Daniel's choice): 0 HP ends Concentration, leftover damage of at least the HP maximum is death

Verified: typecheck, validate-data, all unit tests, full e2e; after merging D468 typecheck, unit and the DM and new e2e again. New `featureModifierBonuses.test.ts`, e2e `sheetHuntFixes` a-d.
No schema change.

Rozhodnutí v kódu:
- Bonuses worded "you can" (Rakish Audacity, Tactical Wit) never go below 0; Elegant Courtier keeps a negative modifier
- Instant death is stored as three failed death saves; healing or a typed HP value undoes it
- A style from a subclass has the chip "From subclass"

Known and left: a raw ability check has no modifier line for Otherworldly Glamour, only the four skills; feature Climb,
Swim and Fly Speeds; Infiltrator's 5 ft.

For the user to decide: nothing new.

Manual browser check for the user: nothing.
