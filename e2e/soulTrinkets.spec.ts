import { expect, test, type Locator, type Page } from '@playwright/test'

/* D516: the Phantom's soul trinkets are boxes in the Tokens of the Departed row, and one buys Ghost Walk back. Seeds at schema 61. */
const STORAGE_KEY = 'familliar:characters'

const phantom = (level: number, play: Record<string, unknown> = {}) => ({
  schemaVersion: 61,
  id: `phantom-${level}`,
  name: `Phantom ${level}`,
  classes: [{ className: 'Rogue', classSource: 'XPHB', subclass: 'Phantom', level }],
  levelOrder: Array.from({ length: level }, () => ({ className: 'Rogue', classSource: 'XPHB' })),
  createdAtLevel: level,
  abilityScores: { method: 'roll', scores: { strength: 10, dexterity: 16, constitution: 13, intelligence: 14, wisdom: 14, charisma: 12 } },
  species: { name: 'Human', source: 'XPHB' },
  speciesSize: 'M',
  background: { name: 'Acolyte', source: 'XPHB', skillProficiencies: ['insight', 'religion'], toolProficiency: "Calligrapher's Supplies" },
  hitPointLevels: Array.from({ length: level - 1 }, (_, index) => ({ level: index + 2, kind: 'average', dieResult: 5 })),
  currentHp: 20,
  play,
})

async function openActions(page: Page, level: number, play?: Record<string, unknown>): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([phantom(level, play)]) },
  )
  await page.goto(`/#/character/phantom-${level}`)
  await page.getByRole('tab', { name: 'Actions' }).click()
}

const row = (page: Page, name: string, tab = 'Actions'): Locator =>
  page.getByRole('tabpanel', { name: tab }).locator('.sheet__group-row').filter({ has: page.locator('.sheet__group-row-name').getByText(name, { exact: true }) })
const trinkets = (page: Page, tab = 'Actions'): Locator => row(page, 'Tokens of the Departed', tab).getByRole('group', { name: /^Soul trinkets/ })
const storedPlay = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0].play ?? {}, STORAGE_KEY)

for (const width of [1366, 390, 360]) {
  test(`a: a soul trinket buys Ghost Walk back at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openActions(page, 13)
    await expect(trinkets(page)).toHaveAccessibleName('Soul trinkets: 2 of 3')
    const walk = row(page, 'Ghost Walk')
    const regain = walk.locator('.sheet__slot-regain-button')
    await expect(regain).toHaveCount(0)
    for (const left of [1, 0]) {
      await walk.locator('.sheet__use-box').click()
      await expect(regain).toHaveText('Regain: 1 soul trinket')
      await regain.click()
      await expect(regain).toHaveCount(0)
      await expect(walk.locator('.sheet__use-box--used')).toHaveCount(0)
      await expect(trinkets(page)).toHaveAccessibleName(`Soul trinkets: ${left} of 3`)
    }
    await walk.locator('.sheet__use-box').click()
    await expect(regain).toBeDisabled()
    await expect(regain).toHaveAttribute('title', 'Needs 1 soul trinket')
    expect(await storedPlay(page)).toMatchObject({ soulTrinkets: 0, resourceUses: { 'Ghost Walk': 1 } })

    for (const shown of [regain, trinkets(page)]) {
      const box = await shown.boundingBox()
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(width)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })
}

test('b: a gained trinket survives a reload and a Long Rest, which fills up only to two', async ({ page }) => {
  await openActions(page, 17)
  await trinkets(page).getByRole('button', { name: 'Gain a soul trinket' }).first().click()
  await expect(trinkets(page)).toHaveAccessibleName('Soul trinkets: 3 of 4')
  await page.reload()
  await page.getByRole('tab', { name: 'Features' }).click()
  await expect(trinkets(page, 'Features & Traits')).toHaveAccessibleName('Soul trinkets: 3 of 4')
  await page.getByRole('tab', { name: 'Actions' }).click()
  const longRest = page.getByRole('button', { name: 'Long Rest', exact: true })
  await longRest.click()
  await expect(trinkets(page)).toHaveAccessibleName('Soul trinkets: 3 of 4')
  for (const left of [2, 1, 0]) {
    await trinkets(page).getByRole('button', { name: 'Destroy a soul trinket' }).first().click()
    await expect(trinkets(page)).toHaveAccessibleName(`Soul trinkets: ${left} of 4`)
  }
  await longRest.click()
  await expect(trinkets(page)).toHaveAccessibleName('Soul trinkets: 2 of 4')
})

test('c: Life Essence gives its Advantage only while a trinket is left', async ({ page }) => {
  await openActions(page, 9, { soulTrinkets: 1 })
  const line = page.getByText('Advantage on Death Saving Throws (Life Essence)').first()
  await expect(line).toBeVisible()
  await trinkets(page).getByRole('button', { name: 'Destroy a soul trinket' }).click()
  await expect(line).toHaveCount(0)
})

test('d: a Phantom below 9 has no trinkets', async ({ page }) => {
  await openActions(page, 8)
  await expect(page.getByRole('group', { name: /^Soul trinkets/ })).toHaveCount(0)
})
