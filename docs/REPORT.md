# Report: Nature's Ward follows the land (26. 12. 2026)

Circle of the Land Druid 10. The Defenses card and drawer show the resistance of the current land (Arid fire, Polar cold,
Temperate lightning, Tropical poison) and immunity to Poisoned. With no land chosen the drawer notes that the land is
missing; the Poisoned immunity shows anyway. The Conditions drawer uses the same immunity.

Code: `damageTypesByLand` row and `FEATURE_CONDITION_IMMUNITIES` in `featureDamageResponses.ts`, `buildFeatureGrants(names, land)`
and `buildFeatureConditionGrants` in `damageResponseData.ts`. No schema change, `play.circleLand` (D455) already existed.

Verified: typecheck, unit tests, validate-data, full e2e; after merging D470 typecheck, unit and the touched e2e files again. New e2e `circleLand` e (1280, 390 px), f.

Rozhodnutí v kódu:
- Shown without a separate yes from Daniel: it was in his queue and the rules leave nothing to choose
- Condition immunity from a class feature is new on the sheet; the table has this one row

The user's files that are now out of date, not edited: QUESTIONS.md still lists Nature's Ward as open, and the last
sentence of D455 says the sheet does not show it.

Found, not done: other always-on condition immunities the sheet still omits, one row each in the same table: Beguiling Defenses
(Archfey 10, Charmed), Chemical Mastery (Alchemist 15, Poisoned), Inspiring Commander (Banneret 18, Charmed and Frightened),
Ancient Might (Hollow Warden 15, Exhaustion), Frozen Haunt (Winter Walker 15, check its condition). Aura of Courage, Aura of
Devotion, Mindless Rage, Form of Dread and Djinni's Escape depend on a state.

Manual browser check for the user: nothing.
