# Report: bug hunt over the features of 26. 12. 2026

Scope: online saving (D472), NPC and character from one sentence (D466, D467, D471), summoning (D468), damage type picks (D473,
D474). One agent read the code, no multi-agent run. Skipped: how an NPC's level is chosen (another thread is changing it).

Fixed, each with a test that failed before:
- Sync, old version came back: with two tabs, a tab that slept through the other one's uploads wrote its old copy over the new one
  and revived deleted items, until its next answer from the server. The record now keeps `version` and `changedAt`; an older
  cloud item is ignored. Deletions are remembered too (`base.hash: null`).
- Sync, endless copies: when a conflict was resolved but its record did not fit into the browser, every retry (30 s) added another
  "(older copy)". A copy's id now follows from the conflict, so a retry finds it.
- Sync, wrong "newer" version: an edit made before the account answered was dated by the answer. It is now dated when noticed.
- Sync, two accounts: an upload that ended after signing out could mark the browser's data as the old account's.
- NPC "Change it": items the DM attuned by hand came on top of three new ones, so four could be attuned.
- NPC "Change it": Boon of Energy Resistance added by hand lost its two types.
- Summoning: after Dismiss a new group could repeat the numbers of creatures still in the fight.

Verified: typecheck, unit tests, validate-data, full e2e; after merging the NPC level change again types, units and the NPC and combat e2e. Not verified: sync against real Firebase, there is no project yet.

Rozhodnutí v kódu:
- a cloud item with a lower version but a later date counts as an account emptied and started again, not as old news

Found, not fixed (rare, the DM can put it right by hand):
- "Change it" drops a magic bonus the DM typed on a starting weapon when its rarity is above what the level gives
- "Change it" on an NPC built by hand in the wizard replaces rolled HP by the average and a +1/+1/+1 background bonus by +2/+1

For the user to decide: nothing.

Manual browser check for the user: nothing.
