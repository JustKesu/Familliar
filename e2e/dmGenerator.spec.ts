import { expect, test, type Page } from '@playwright/test'

/* GEN-2 (D442). Party 4 x level 2 with Ana (Fighter 3, as in dmFightEstimate); Beast + Forest, default Medium / Someone might drop / Boss + minions. */

const CHARACTERS = 'familliar:characters'
const ENCOUNTERS = 'familliar:encounters'

const ana = {
  schemaVersion: 73,
  id: 'c-ana',
  name: 'Ana',
  classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 3 }],
  abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 } },
  species: { name: 'Elf', source: 'XPHB' },
  inventory: [{ name: 'Greatsword', source: 'XPHB', quantity: 1, equipped: 'held' }],
}

async function openGenerator(page: Page): Promise<void> {
  await page.goto('/')
  await page.evaluate(([c, cv]) => localStorage.setItem(c, cv), [CHARACTERS, JSON.stringify([ana])])
  await page.goto('/#/dm')
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await expect(page).toHaveURL(/#\/dm\/generate$/)
  await expect(page.getByRole('tab', { name: 'Encounters' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('region', { name: 'Proposal' })).toContainText('Pick the fight and press Generate.')
  await page.getByRole('spinbutton', { name: 'Players' }).fill('4')
  await page.getByRole('spinbutton', { name: 'Level' }).fill('2')
  await page.getByRole('combobox', { name: 'Add party sheet' }).selectOption('c-ana')
  await expect(page.getByText('1 sheet + 3 estimated')).toBeVisible()
  await expect(page.getByText('Every character is picked.')).toBeVisible()
  await page.getByRole('combobox', { name: 'Type' }).selectOption({ label: 'Beast' })
  await page.getByRole('combobox', { name: 'Environment' }).selectOption({ label: 'Forest' })
  await expect(page.getByRole('button', { name: 'Fill from description' })).toBeDisabled()
}

const proposal = (page: Page) => page.getByRole('region', { name: 'Proposal' })
const rows = (page: Page) => proposal(page).getByRole('list', { name: 'Proposed monsters' }).locator('li')
const line = (page: Page) => proposal(page).locator('.encounter-estimate__line')

async function expectLabelsOrClosest(page: Page): Promise<void> {
  const text = await line(page).textContent()
  if (!/\(Medium\) · Someone might drop$/.test(text!)) await expect(proposal(page)).toContainText('Closest match found')
}

test('GEN-2: Generate, Try another, Use this opens the setup with the groups, party and the same estimate', async ({ page }) => {
  await openGenerator(page)
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 1' })).toBeVisible()
  await expect(line(page)).toHaveText(/^~\d+ rounds? \((Short|Medium|Long)\) · .+$/)
  await expectLabelsOrClosest(page)
  await expect(proposal(page)).toContainText(/\d+ XP · (Low|Moderate|High|Above High)/)
  await expect(rows(page)).toHaveCount(2)
  await expect(proposal(page).getByRole('textbox', { name: 'Encounter name' })).toHaveValue('Forest Boss + minions')
  const first = await rows(page).allTextContents()

  await page.getByRole('button', { name: 'Try another' }).click()
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 2' })).toBeVisible()
  expect(await rows(page).allTextContents()).not.toEqual(first)
  await expectLabelsOrClosest(page)

  const estimate = await line(page).textContent()
  const parts = (await rows(page).allTextContents()).map((text) => /^(.+) × (\d+) · CR .+$/.exec(text)!)
  await page.getByRole('button', { name: 'Use this' }).click()
  await expect(page).toHaveURL(/#\/dm\/encounter\/[^/]+$/)
  await expect(page.getByRole('heading', { name: 'Edit encounter' })).toBeVisible()
  for (const [, name, count] of parts) await expect(page.getByLabel(`${name} count`, { exact: true })).toHaveText(count!)
  await expect(page.getByRole('spinbutton', { name: 'Players' })).toHaveValue('4')
  await expect(page.getByRole('spinbutton', { name: 'Level' })).toHaveValue('2')
  await expect(page.getByRole('list', { name: 'Party sheets' })).toContainText('Ana')
  await expect(page.getByRole('list', { name: 'Players' })).toContainText('Ana')
  await expect(page.locator('.encounter-estimate__line')).toHaveText(estimate!)

  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), ENCOUNTERS)
  expect(saved.schemaVersion).toBe(9)
  expect(saved.encounters[0]).toMatchObject({ name: 'Forest Boss + minions', party: { size: 4, level: 2 }, partySheets: ['c-ana'], players: ['Ana'], npcs: [], combat: null })
  expect(saved.encounters[0].groups.map((g: { members: unknown[]; oneInitiative: boolean }) => g.oneInitiative)).toEqual(saved.encounters[0].groups.map((g: { members: unknown[] }) => g.members.length > 1))
})

test('D444 D: the proposal keeps the party and name it was made for after the form changes', async ({ page }) => {
  await openGenerator(page)
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 1' })).toBeVisible()
  const xpLine = await proposal(page).locator('.encounter-setup__total').textContent()
  const estimate = await line(page).textContent()
  await page.getByRole('spinbutton', { name: 'Level' }).fill('1')
  await page.getByRole('combobox', { name: 'Environment' }).selectOption({ label: 'Any' })
  await page.getByRole('button', { name: 'Horde', exact: true }).click()
  await expect(proposal(page).locator('.encounter-setup__total')).toHaveText(xpLine!)
  await expect(proposal(page).getByRole('textbox', { name: 'Encounter name' })).toHaveValue('Forest Boss + minions')
  await page.getByRole('button', { name: 'Use this' }).click()
  await expect(page.getByRole('heading', { name: 'Edit encounter' })).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: 'Level' })).toHaveValue('2')
  await expect(page.locator('.encounter-estimate__line')).toHaveText(estimate!)
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), ENCOUNTERS)
  expect(saved.encounters[0]).toMatchObject({ name: 'Forest Boss + minions', party: { size: 4, level: 2 }, partySheets: ['c-ana'] })
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('GEN-2: the generator fits 390x844', async ({ page }) => {
    await openGenerator(page)
    await page.getByRole('button', { name: 'Generate', exact: true }).click()
    await expect(proposal(page).getByRole('heading', { name: 'Proposal 1' })).toBeInViewport()
    await page.getByRole('button', { name: 'Try another' }).click()
    await expect(proposal(page).getByRole('heading', { name: 'Proposal 2' })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    for (const name of ['Generate', 'Try another', 'Use this', 'Party could die', 'Someone will likely drop', 'Mixed group']) {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(390)
    }
  })
})

test('BUGS-dm2: a party sheet without numbers is named next to the proposal, also at 390 px', async ({ page }) => {
  const { abilityScores: _, ...blank } = ana
  await page.goto('/')
  await page.evaluate(([c, cv]) => localStorage.setItem(c, cv), [CHARACTERS, JSON.stringify([blank])])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/dm/generate')
  await page.getByRole('spinbutton', { name: 'Players' }).fill('4')
  await page.getByRole('spinbutton', { name: 'Level' }).fill('2')
  await page.getByRole('combobox', { name: 'Add party sheet' }).selectOption('c-ana')
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await expect(proposal(page).getByText('1 party sheet without max HP, AC or damage left out')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('BUGS-dm2: a data file that fails to load is reported instead of loading forever', async ({ page }) => {
  await page.route(/cr-statistics\.json/, (route) => route.fulfill({ status: 500, body: '' }))
  await page.goto('/#/dm/generate')
  await expect(proposal(page).getByRole('alert')).toContainText('The bestiary could not be loaded.')
  await expect(proposal(page).getByText('Loading bestiary…')).toHaveCount(0)
})
