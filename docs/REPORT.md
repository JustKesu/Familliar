# Report: documentation cleanup (22. 12. 2026)

Documentation only. No code changed, so no checks were run.

- `CLAUDE.md` rewritten, 254 to under 150 lines. Changed rules: small decisions are taken and listed instead of asked,
  a visual check is allowed when the task asks for it, one push command (`git push origin HEAD:main`), `STATUS.md` is
  corrected in place instead of appended to. Dropped: `git clean -fd scripts` and the limit of 10 commands
- `docs/STATUS.md` rewritten as a map of the code. The old text: `git show 17bac40:docs/STATUS.md`
- `docs/QUESTIONS.md` filled with the open questions that lived outside the repository
- New: `docs/KNOWN-ACCEPTED.md` (input for bug hunts), `docs/TESTING.md`
- `docs/TASKS-HL.md` moved to `docs/archive/`

The user approved the change on 22. 12. 2026.

For later: `homebrew/` has no deny rule in `.claude/settings.json`, unlike the other data folders.

Manual browser check for the user: none.
