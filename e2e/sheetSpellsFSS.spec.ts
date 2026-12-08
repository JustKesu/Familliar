import { expect, test, type Locator, type Page } from '@playwright/test'

/* F-SS (D454): fixes from the sheet-spells bug hunt. Characters seeded into storage, as in spellMasteryWM1b.spec.ts. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'
const refs = (names: string[]) => names.map((name) => ({ name, source: XPHB }))
type Origin = { kind: 'level'; level: number } | { kind: 'copied' }
const entries = (names: string[], origin: Origin) => names.map((name) => ({ name, source: XPHB, origin }))

function wizard(id: string, level: number, picks: Record<string, unknown>) {
  return {
    schemaVersion: 72,
    id,
    name: id,
    classes: [{ className: 'Wizard', classSource: XPHB, subclass: null, level }],
    levelOrder: Array.from({ length: level }, () => ({ className: 'Wizard', classSource: XPHB })),
    createdAtLevel: 1,
    species: { name: 'Dwarf', source: XPHB },
    abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 12, charisma: 10 } },
    hitPointLevels: Array.from({ length: level - 1 }, (_, index) => ({ level: index + 2, kind: 'average', dieResult: 4 })),
    spellChoices: [{ className: 'Wizard', classSource: XPHB, spells: refs(['Fire Bolt', 'Light', 'Mage Hand', 'Shield', 'Magic Missile', 'Fireball']) }],
    spellbooks: [
      {
        className: 'Wizard',
        classSource: XPHB,
        spells: [
          ...entries(['Shield', 'Magic Missile', 'Sleep'], { kind: 'level', level: 1 }),
          ...entries(['Shatter'], { kind: 'level', level: 3 }),
          ...entries(['Fireball', 'Counterspell', 'Fly'], { kind: 'level', level: 5 }),
        ],
        ...picks,
      },
    ],
  }
}

async function openSheet(page: Page, character: { id: string } & Record<string, unknown>): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
  await page.getByRole('tab', { name: 'Spells' }).click()
}

async function openManage(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Manage Spells', exact: true }).click()
  return page.getByRole('dialog', { name: 'Manage Spells' })
}

const spellsTab = (page: Page): Locator => page.getByRole('tabpanel', { name: 'Spells' })
const spellRows = (page: Page, name: string, kind: 'cast' | 'use' | 'label'): Locator =>
  spellsTab(page).locator(`.sheet__spell-row--${kind}`, { has: page.locator('.sheet__spell-name', { hasText: new RegExp(`^${name}$`) }) })
const manageRow = (scope: Locator, name: string): Locator =>
  scope.locator('.manage-spells__row', { has: scope.page().locator('.manage-spells__name', { hasText: new RegExp(`^${name}$`) }) })

test('F-SS a: Wizard 18 — Mastery on Sleep and Shatter, neither a pick, gives CAST rows (Shatter upcast to 9) beside At will', async ({ page }) => {
  await openSheet(page, wizard('fss-a', 18, { mastery: refs(['Sleep', 'Shatter']) }))
  // Wizard 18 has slots of every level 1–9; Sleep has no higher-level text, Shatter has.
  await expect(spellRows(page, 'Sleep', 'cast')).toHaveCount(1)
  await expect(spellRows(page, 'Shatter', 'cast')).toHaveCount(8)
  for (const name of ['Sleep', 'Shatter']) await expect(spellRows(page, name, 'label')).toContainText(/at will/i)
})

test('F-SS b: Wizard 20 — a Signature spell that is not a pick is still cast from a slot after its free use', async ({ page }) => {
  await openSheet(page, wizard('fss-b', 20, { signature: refs(['Counterspell', 'Fly']) }))
  const use = spellRows(page, 'Counterspell', 'use')
  await use.getByRole('button', { name: 'Use Counterspell', exact: true }).click()
  await expect(use.locator('.sheet__spell-notes .sheet__use-box--used')).toHaveCount(1)
  await expect(spellRows(page, 'Counterspell', 'cast').getByRole('button', { name: 'Cast Counterspell', exact: true })).toBeEnabled()
  await expect(spellRows(page, 'Fly', 'cast')).toHaveCount(7)
})

test('F-SS c: Life Cleric 3 who also picked Bless — no over-limit notice, and Manage Spells counts 6/6 as the tab does', async ({ page }) => {
  await openSheet(page, {
    schemaVersion: 50,
    id: 'fss-c',
    name: 'fss-c',
    classes: [{ className: 'Cleric', classSource: XPHB, subclass: 'Life Domain', level: 3 }],
    abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 12, constitution: 14, intelligence: 10, wisdom: 16, charisma: 10 } },
    spellChoices: [
      {
        className: 'Cleric',
        classSource: XPHB,
        spells: refs(['Guidance', 'Light', 'Bless', 'Command', 'Sanctuary', 'Guiding Bolt', 'Healing Word', 'Shield of Faith', 'Detect Magic']),
      },
    ],
  })
  await expect(spellRows(page, 'Bless', 'cast').first()).toBeVisible()
  await expect(spellsTab(page).locator('.sheet__spell-count-over')).toHaveCount(0)
  const panel = await openManage(page)
  await expect(panel.locator('.manage-spells__counter')).toHaveText(['Cantrips: 2/3', 'Prepared: 6/6'])
})

test('F-SS d: Tiefling (Infernal Legacy) Wizard — Fire Bolt is locked in Manage Spells with the species text', async ({ page }) => {
  await openSheet(page, {
    schemaVersion: 50,
    id: 'fss-d',
    name: 'fss-d',
    classes: [{ className: 'Wizard', classSource: XPHB, subclass: null, level: 1 }],
    species: { name: 'Tiefling; Infernal Legacy', source: XPHB },
    abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 14, constitution: 13, intelligence: 16, wisdom: 12, charisma: 10 } },
    spellChoices: [{ className: 'Wizard', classSource: XPHB, spells: refs(['Light']) }],
  })
  const add = (await openManage(page)).getByRole('region', { name: 'Add Spells' })
  const offered = manageRow(add, 'Fire Bolt')
  await expect(offered.getByRole('button', { name: 'Add Fire Bolt', exact: true })).toBeDisabled()
  await expect(offered).toContainText('Already have it from Tiefling (Infernal Legacy)')
  await expect(offered).not.toContainText('(already have it from Tiefling')
})
