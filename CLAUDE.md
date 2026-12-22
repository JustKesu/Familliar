# CLAUDE.md

Familliar: a D&D 5e (2024 rules) character sheet and DM tool. React, TypeScript,
Vite, localStorage, no backend. The user is not a programmer and does not read
the code. The project runs on a personal token budget.

## Commands

- `npm run typecheck`, `npm test`, `npm run validate-data`, `npm run e2e`
- One e2e file: `npm run e2e -- e2e/<file>.spec.ts`
- After new markup tags in the data: `npm run survey-markup`
- Once per machine: `npm ci`, `npm run e2e:install`

Use these npm scripts, never `npx`: it is not on the allowlist in
`.claude/settings.json` and is refused when nobody is at the computer.

## Data files

Never open a file in `data/`, `data-source/`, `homebrew/` or `public/data/`,
not even for one field. One read of `items.json` costs more than a whole task.
The same goes for `package-lock.json`, `dist/` and `node_modules/`. Deny rules
in `.claude/settings.json` block all of these except `homebrew/`.

To look at the data, write a script in `scripts/` that prints a summary: counts
and at most 3 short examples, never whole entries. That summary is the source;
do not check it again by opening the file. Strip 5etools markup before matching
phrases, or the search finds a fraction of the hits (DATA.md says why).

An investigation script prints to the console and never writes output into the
repository. A one-off survey test is either turned into a permanent guard or
not created.

## Shell

- Read and search with Read, Grep and Glob, not the shell. Edit with Edit and
  Write, not `sed`, `cat` or a heredoc. The shell is for npm scripts,
  `node scripts/...` and git.
- One plain command per call: no `|`, `&&`, `||`, `;`, redirection or `cd`.
  Anything else falls outside the allowlist and interrupts the user. If output
  is too long, make the script print less.
- If a command fails, fix the obvious mistake and run it once more. If it fails
  again, stop and report what you wanted, the exact command and the error.

## Large files

Grep for anchors and Read with offset and limit; never read these whole:
`docs/DECISIONS.md`, `docs/DATA.md`, `CharacterSheet.tsx` and its test,
`CharacterWizard.tsx`, `wizardState.ts`, `characterStore.ts` and its test,
`inventoryData.ts`, `ManageInventoryPanel.tsx`, `index.css`,
`scripts/extract-data.js`, `scripts/validate-data.js`.

## Scope and questions

One coherent task per session. If a prompt holds unrelated tasks, do the first
and say that the rest need their own session.

Decide small things yourself and list them in the report under "Rozhodnutí
v kódu": naming, layout inside a module, wording, details the user can easily
change later.

Stop and ask when the choice changes a rule of the game, the shape of saved
data, or what the user sees in a way they would notice, and neither the prompt
nor DECISIONS.md answers it; and when two decisions conflict. Say what the
question is, what the options are, and what each means at the table. Write it in
the report and end; do not wait on a dialog.

## Code rules

- What the app cannot compute it shows and says so. It never guesses (D43).
- A manual table (a feature whose number exists only in prose) gets a new row in
  the existing table. Do not write a general rule over prose text.
- Pickers are controlled components that hold no state of their own (D8).
- Anything added to the sheet is wired to the UI and has a test that it renders.
- Any visual change to the sheet, wizard or DM screens is checked at 390 px too.
- Comments say why, not what: a PHB rule, a data trap, a decision as D<n>. One
  or two lines. No file headers. Leave other comments alone.

## Verification

Run typecheck, test, validate-data and the full e2e once, at the end. A failure
in any of them blocks the commit. A task that changed only documentation runs
none.

Every change in UI behaviour adds or extends a scenario in `e2e/` (D180). Seeds,
helpers and traps are in `docs/TESTING.md`.

Do not start the dev server, open a browser or take screenshots. The browser
inside `npm run e2e` is the only one. The exception is a task that asks for a
visual check; follow `docs/TESTING.md`. After a failure read
`error-context.md`, not the screenshot next to it. Do not use the Vercel tools: they prompt
the user and return 403.

Never report as verified something neither a test nor you saw.

## Subagents

Use at most one at a time, and only for real work: a broad search where only the
conclusion matters, or an independent check of finished work. This file binds it
too. Say in the report what it found. Start a multi-agent workflow only when the prompt asks for one, today only
the bug hunt in `docs/HUNT-BUGS.md`. Never switch on ultracode.

## Documentation

| File | Question it answers | Who changes it |
|---|---|---|
| `docs/SPEC.md` | What must the app do? | The user; you only when the prompt asks |
| `docs/DECISIONS.md` | Why is it this way? | Same. Append only; a reversal is a new entry |
| `docs/QUESTIONS.md` | What is undecided? | Same |
| `docs/KNOWN-ACCEPTED.md` | Which oddities did the user accept? | Same |
| `docs/STATUS.md` | What exists and where is it in the code? | You, when a task changes that |
| `docs/DATA.md` | How does the 5etools data behave? | You, in the task that found it out |
| `docs/TESTING.md` | How are e2e and visual checks done? | You, when a helper or trap changes |
| `docs/REPORT.md` | What happened in the last task? | You, overwritten every task |

Anything learned about the data goes into DATA.md in the same task, even when no
code changed; left only in REPORT.md it is lost with the next task.

`docs/MARKUP-INVENTORY.md` is generated. If a finding makes one of the user's
files wrong, say so in the report.

STATUS.md is a map, not a log. Change the line that is no longer true instead of
adding an entry about the task, and keep the file under 20 KB. The history is in
git and the reasons are in DECISIONS.md.

## Report

Write `docs/REPORT.md` after every task, for the agent that plans the next one:
dense, technical, under 40 lines. Say what changed, what was verified, what you
decided, and what the user has to decide. End with "Manual browser check for the
user": only what must be judged by eye.

## Git

When the checks pass, stage every file you changed by path (never `git add .`),
include `docs/REPORT.md`, commit, then run exactly:

    git push origin HEAD:main

Stay on the current branch and push to no other. The commit message is one line
without `;`, `&`, `|`, `<`, `>`, `$` or backticks. If the commit or push is
refused, say so at the top of the report.

An uncommitted change to CLAUDE.md or to a tracked `.md` file in `docs/` that
you did not make is the user's. Commit it as it stands and mention it. Any other
uncommitted change is a surprise worth stopping for. Leave untracked scripts
where they are.
