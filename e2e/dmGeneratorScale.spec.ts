import { expect, test, type Locator, type Page } from '@playwright/test'

/* SCL-3 (D447). Elemental + Hill leaves only Galeb Duhr (CR 6). For 4 × level 3, Solo boss, Medium / Someone might drop
   no unscaled candidate scores 0 and the CR 3 version does (HP 85); found by a counting script over data/. */

const ENCOUNTERS = 'familliar:encounters'
const LIBRARY = 'familliar:monsters'
const GALEB = { name: 'Galeb Duhr', source: 'XMM' }
const BOULDER = { id: 'lib-boulder', name: 'Hill Boulder', base: GALEB, cr: '3', createdAt: '2026-11-30T10:00:00.000Z' }

const proposal = (page: Page) => page.getByRole('region', { name: 'Proposal' })
const rows = (page: Page) => proposal(page).getByRole('list', { name: 'Proposed monsters' }).locator('li')

async function generate(page: Page, library: unknown[] = []): Promise<void> {
  await page.goto('/')
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [LIBRARY, JSON.stringify({ schemaVersion: 1, monsters: library })])
  await page.goto('/#/dm')
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await page.getByRole('spinbutton', { name: 'Players' }).fill('4')
  await page.getByRole('spinbutton', { name: 'Level' }).fill('3')
  await page.getByRole('button', { name: 'Solo boss', exact: true }).click()
  await page.getByRole('combobox', { name: 'Type' }).selectOption({ label: 'Elemental' })
  await page.getByRole('combobox', { name: 'Environment' }).selectOption({ label: 'Hill' })
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 1' })).toBeVisible()
}

async function scaledProposalAndUse(page: Page): Promise<void> {
  await generate(page)
  await expect(rows(page)).toHaveText(['Galeb Duhr × 1 · CR 3 (scaled from 6)'])
  await expect(proposal(page)).not.toContainText('Closest match found')
  await expect(proposal(page).locator('.encounter-estimate__line')).toHaveText(/\(Medium\) · Someone might drop$/)
  await page.getByRole('button', { name: 'Use this' }).click()
  await expect(page.getByRole('heading', { name: 'Edit encounter' })).toBeVisible()
  const group = page.getByRole('region', { name: 'Galeb Duhr group' })
  await expect(group.getByRole('combobox', { name: 'Galeb Duhr CR' })).toHaveValue('3')
  await expect(group.locator('.encounter-group__meta')).toHaveText(/^CR 3 \(scaled from 6\)/)
  await group.getByText('Stat block', { exact: true }).click()
  await expect(group.locator('.monster-card .beast__vitals')).toContainText('HP 85')
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), ENCOUNTERS)
  expect(saved.encounters[0].groups).toEqual([expect.objectContaining({ monster: GALEB, cr: '3' })])
}

test('SCL-3 a, b: no unscaled fit, so the proposal scales Galeb Duhr to CR 3 and Use this opens it at CR 3 with the scaled HP', async ({ page }) => {
  await scaledProposalAndUse(page)
})

test('SCL-3 c: a library entry that is the only exact fit is proposed with its name and badge, and Use this stores name and libraryId', async ({ page }) => {
  await generate(page, [BOULDER])
  await expect(rows(page)).toHaveText(['Hill Boulder Mine × 1 · CR 3'])
  await expect(rows(page).locator('.bestiary__badge')).toHaveText('Mine')
  await page.getByRole('button', { name: 'Use this' }).click()
  await expect(page.getByRole('heading', { name: 'Edit encounter' })).toBeVisible()
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), ENCOUNTERS)
  expect(saved.encounters[0].groups).toEqual([expect.objectContaining({ monster: GALEB, name: 'Hill Boulder', libraryId: BOULDER.id, cr: '3' })])
  await expect(page.getByRole('region', { name: 'Hill Boulder group' }).getByRole('combobox', { name: 'Hill Boulder CR' })).toHaveValue('3')
})

const intersects = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

async function expectInside(locator: Locator, width: number): Promise<void> {
  for (const box of await locator.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as { x: number; width: number }))) {
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
  }
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('SCL-3 b at 390×844', async ({ page }) => {
    await scaledProposalAndUse(page)
  })

  test('SCL-3 d: My monsters rows keep the badge off the CR cell at 390×844', async ({ page }) => {
    const long = { ...BOULDER, id: 'lib-long', name: 'Ancient Hill Boulder of the Western Ridge' }
    await page.goto('/')
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [LIBRARY, JSON.stringify({ schemaVersion: 1, monsters: [BOULDER, long] })])
    await page.goto('/#/dm/bestiary')
    await page.getByRole('checkbox', { name: 'My monsters' }).check()
    const mine = page.locator('.bestiary__row--mine')
    await expect(mine).toHaveCount(2)
    for (const row of await mine.all()) {
      const badge = (await row.locator('.bestiary__badge').boundingBox())!
      for (const cell of await row.locator(':scope > span').all()) expect(intersects(badge, (await cell.boundingBox())!)).toBe(false)
      await expect(row.locator('.bestiary__row-actions').getByRole('button', { name: /^Rename / })).toBeVisible()
      await expectInside(row.locator('*'), 390)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
