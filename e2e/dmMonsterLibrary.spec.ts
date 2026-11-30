import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

/* SCL-2 (D446): the personal monster library. Numbers as in src/encounters/scaleMonster.test.ts:
   Wolf 1/4 → 3: HP 27 (5d8 + 5), 700 XP. Mage Apprentice CR 2 header "spell save {@dc 13}, {@hit 5}" → CR 5: DC 15, +8. */

const ENCOUNTERS = 'familliar:encounters'
const LIBRARY = 'familliar:monsters'
const WOLF = { name: 'Wolf', source: 'XMM' }
const SHADOW = { id: 'lib-shadow', name: 'Shadow Wolf', base: WOLF, cr: '3', createdAt: '2026-11-30T10:00:00.000Z' }
const ID = 'enc-den'
const libraryGroup = { id: 'g-shadow', monster: WOLF, oneInitiative: false, members: [{ id: 'g-shadow-1', name: 'Shadow Wolf' }], cr: '3', name: 'Shadow Wolf', libraryId: SHADOW.id }
const encounter = (groups: unknown[]) => ({
  id: ID,
  name: 'Den',
  createdAt: '2026-11-30T10:00:00.000Z',
  updatedAt: '2026-11-30T10:00:00.000Z',
  party: { size: 4, level: 3 },
  players: [],
  partySheets: [],
  groups,
  npcs: [],
  combat: null,
})

async function seed(page: Page, values: Record<string, unknown>): Promise<void> {
  await page.goto('/')
  await page.evaluate((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries(values).map(([key, value]) => [key, JSON.stringify(value)]))
}

const seedLibrary = (page: Page, extra: Record<string, unknown> = {}) => seed(page, { [LIBRARY]: { schemaVersion: 1, monsters: [SHADOW] }, ...extra })
const mineRow = (page: Page, name: string) => page.locator('.bestiary__row', { has: page.locator('.bestiary__name', { hasText: new RegExp(`^${name} Mine$`) }) })
const groupCard = (page: Page, name: string) => page.getByRole('region', { name: `${name} group` })
const dialog = (page: Page) => page.getByRole('alertdialog')

async function openMyMonsters(page: Page): Promise<void> {
  await page.goto('/#/dm/bestiary')
  await page.getByRole('checkbox', { name: 'My monsters' }).check()
}

async function groupStats(page: Page, name: string) {
  const card = groupCard(page, name)
  if (!(await card.locator('details').evaluate((el) => (el as HTMLDetailsElement).open))) await card.getByText('Stat block', { exact: true }).click()
  return card.locator('.monster-card')
}

test('SCL-2 a: a CR 3 Wolf saved as Shadow Wolf appears under My monsters with the badge and its own title', async ({ page }) => {
  await page.goto('/#/dm')
  await page.getByRole('button', { name: 'New encounter' }).click()
  await page.getByRole('searchbox', { name: 'Search monsters' }).fill('wolf')
  await page.getByRole('button', { name: 'Add Wolf', exact: true }).click()
  await groupCard(page, 'Wolf').getByRole('combobox', { name: 'Wolf CR' }).selectOption('3')
  await groupCard(page, 'Wolf').getByRole('button', { name: 'Save to my monsters' }).click()
  await expect(dialog(page).getByLabel('Name')).toHaveValue('Wolf')
  await dialog(page).getByLabel('Name').fill('Shadow Wolf')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved Shadow Wolf to my monsters.')).toBeVisible()

  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), LIBRARY)
  expect(stored).toMatchObject({ schemaVersion: 1, monsters: [{ name: 'Shadow Wolf', base: WOLF, cr: '3' }] })

  await openMyMonsters(page)
  await expect(page.locator('.bestiary__count')).toHaveText('1 monster')
  const row = mineRow(page, 'Shadow Wolf')
  await expect(row.locator('.bestiary__badge')).toHaveText('Mine')
  await expect(row).toContainText('3')
  await row.locator('.bestiary__select').click()
  const card = page.locator('.monster-card')
  await expect(card.getByRole('heading', { name: 'Shadow Wolf' })).toBeVisible()
  await expect(card.locator('.monster-card__origin')).toHaveText('Wolf, scaled to CR 3')
  await expect(card.locator('.beast__vitals')).toContainText('HP 27 (5d8 + 5)')
})

async function addFromLibrary(page: Page): Promise<void> {
  await seedLibrary(page)
  await page.goto('/#/dm')
  await page.getByRole('button', { name: 'New encounter' }).click()
  await page.getByRole('checkbox', { name: 'My monsters' }).check()
  await page.getByRole('button', { name: 'Add Shadow Wolf' }).click()
  const meta = groupCard(page, 'Shadow Wolf').locator('.encounter-group__meta')
  await expect(meta).toHaveText('CR 3 (scaled from 1/4) · 700 XP each')
  await expect(page.getByRole('textbox', { name: 'Shadow Wolf name 1' })).toHaveValue('Shadow Wolf')
  const card = await groupStats(page, 'Shadow Wolf')
  await expect(card.getByRole('heading', { name: 'Shadow Wolf' })).toBeVisible()
  await expect(card.locator('.beast__vitals')).toContainText('HP 27 (5d8 + 5)')
  await page.getByPlaceholder('Untitled encounter').fill('Den')
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  await page.reload()
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), ENCOUNTERS)
  expect(stored.schemaVersion).toBe(7)
  expect(stored.encounters[0].groups[0]).toMatchObject({ monster: WOLF, name: 'Shadow Wolf', libraryId: SHADOW.id, cr: '3' })
  await page.goto(`/#/dm/encounter/${stored.encounters[0].id}`)
  await expect(groupCard(page, 'Shadow Wolf').locator('.encounter-group__meta')).toHaveText('CR 3 (scaled from 1/4) · 700 XP each')
  await expect((await groupStats(page, 'Shadow Wolf')).locator('.beast__vitals')).toContainText('HP 27 (5d8 + 5)')
}

async function deleteUsedEntry(page: Page): Promise<void> {
  await seedLibrary(page, { [ENCOUNTERS]: { schemaVersion: 6, encounters: [encounter([libraryGroup])] } })
  await openMyMonsters(page)
  await mineRow(page, 'Shadow Wolf').getByRole('button', { name: 'Delete Shadow Wolf' }).click()
  await expect(dialog(page)).toContainText('Used in: Den. The encounters keep their copy.')
  await dialog(page).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('No monsters saved yet - save one from an encounter.')).toBeVisible()

  await page.goto('/#/dm')
  await expect(page.locator('.encounters__item')).toContainText('Shadow Wolf')
  await page.goto(`/#/dm/encounter/${ID}`)
  await expect(groupCard(page, 'Shadow Wolf').locator('.encounter-group__meta')).toHaveText('CR 3 (scaled from 1/4) · 700 XP each')
}

test('SCL-2 b: a library monster added to a new encounter keeps its name and scaled numbers after reload', async ({ page }) => {
  await addFromLibrary(page)
})

test('SCL-2 c: deleting an entry an encounter uses names the encounter, and the encounter keeps Shadow Wolf', async ({ page }) => {
  await deleteUsedEntry(page)
})

test('SCL-2 d: rename changes the row and the card title', async ({ page }) => {
  await seedLibrary(page)
  await openMyMonsters(page)
  await mineRow(page, 'Shadow Wolf').getByRole('button', { name: 'Rename Shadow Wolf' }).click()
  await dialog(page).getByLabel('Name').fill('Night Wolf')
  await dialog(page).getByRole('button', { name: 'Rename' }).click()
  await expect(mineRow(page, 'Shadow Wolf')).toHaveCount(0)
  await mineRow(page, 'Night Wolf').locator('.bestiary__select').click()
  await expect(page.locator('.monster-card').getByRole('heading', { name: 'Night Wolf' })).toBeVisible()
  await page.reload()
  await page.getByRole('checkbox', { name: 'My monsters' }).check()
  await expect(mineRow(page, 'Night Wolf')).toBeVisible()
})

test('SCL-2 e: export, then import into an empty library restores the entry', async ({ page }) => {
  await seedLibrary(page)
  await openMyMonsters(page)
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()])
  expect(download.suggestedFilename()).toBe('my-monsters.json')
  const path = await download.path()
  expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({ schemaVersion: 1, monsters: [SHADOW] })

  await page.evaluate((key) => localStorage.removeItem(key), LIBRARY)
  await page.reload()
  await page.getByRole('checkbox', { name: 'My monsters' }).check()
  await expect(page.locator('.bestiary__count')).toHaveText('0 monsters')
  await page.getByLabel('Import monsters file').setInputFiles(path)
  await expect(page.getByText('Imported 1 monster, skipped 0.')).toBeVisible()
  await expect(mineRow(page, 'Shadow Wolf')).toBeVisible()
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), LIBRARY)
  expect(stored).toEqual({ schemaVersion: 1, monsters: [SHADOW] })
})

test('SCL-2 f: a Mage Apprentice scaled from CR 2 to 5 shows the higher spell DC in its spellcasting block', async ({ page }) => {
  const mage = { id: 'g-mage', monster: { name: 'Mage Apprentice', source: 'XMM' }, oneInitiative: false, members: [{ id: 'g-mage-1', name: 'Mage Apprentice' }] }
  await seed(page, { [ENCOUNTERS]: { schemaVersion: 6, encounters: [encounter([mage])] } })
  await page.goto(`/#/dm/encounter/${ID}`)
  const card = await groupStats(page, 'Mage Apprentice')
  await expect(card).toContainText('spell save DC 13, +5 to hit with spell attacks')
  await groupCard(page, 'Mage Apprentice').getByRole('combobox', { name: 'Mage Apprentice CR' }).selectOption('5')
  await expect(card).toContainText('spell save DC 15, +8 to hit with spell attacks')
})

test('SCL-2 g: a schema 5 encounter loads unchanged', async ({ page }) => {
  const plain = { id: 'g-wolf', monster: WOLF, oneInitiative: true, members: [{ id: 'g-wolf-1', name: 'Wolf 1' }, { id: 'g-wolf-2', name: 'Wolf 2' }], cr: '3' }
  await seed(page, { [ENCOUNTERS]: { schemaVersion: 5, encounters: [encounter([plain])] } })
  await page.goto('/#/dm')
  await expect(page.locator('.encounters__item')).toContainText('Wolf x2')
  await expect(page.locator('.encounters__xp')).toContainText('1400 XP')
  await page.goto(`/#/dm/encounter/${ID}`)
  await expect(groupCard(page, 'Wolf').locator('.encounter-group__meta')).toHaveText('CR 3 (scaled from 1/4) · 700 XP each')
  await expect(page.getByRole('textbox', { name: 'Wolf name 2' })).toHaveValue('Wolf 2')
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('SCL-2 b at 390×844', async ({ page }) => {
    await addFromLibrary(page)
  })

  test('SCL-2 c at 390×844', async ({ page }) => {
    await deleteUsedEntry(page)
  })
})
