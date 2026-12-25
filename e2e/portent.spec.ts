import { expect, test, type Locator, type Page } from '@playwright/test'

/* D459: the Diviner's Portent rolls are typed or rolled in the Portent row and ticked off. Seeds at schema 61. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

const diviner = (level: number) => ({
  schemaVersion: 61,
  id: `portent-${level}`,
  name: `Diviner ${level}`,
  classes: [{ className: 'Wizard', classSource: XPHB, subclass: 'Diviner', level }],
  levelOrder: Array.from({ length: level }, () => ({ className: 'Wizard', classSource: XPHB })),
  createdAtLevel: 1,
  abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 12, charisma: 10 } },
  species: { name: 'Human', source: XPHB },
  speciesSize: 'M',
  background: { name: 'Acolyte', source: XPHB, skillProficiencies: ['insight', 'religion'], toolProficiency: "Calligrapher's Supplies" },
  classSkills: ['arcana', 'history'],
  hitPointLevels: Array.from({ length: level - 1 }, (_, index) => ({ level: index + 2, kind: 'average', dieResult: 4 })),
})

async function openTab(page: Page, level: number, tab = 'Actions'): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([diviner(level)]) },
  )
  await page.goto(`/#/character/portent-${level}`)
  await page.getByRole('tab', { name: tab }).click()
}

const rolls = (page: Page, tab = 'Actions'): Locator => page.getByRole('tabpanel', { name: tab }).getByRole('group', { name: 'Portent rolls' })
const field = (page: Page, n: number, tab = 'Actions'): Locator => rolls(page, tab).getByRole('spinbutton', { name: `Portent roll ${n}` })

test('D459 a: typed rolls and a used one survive a reload and a Short Rest; a Long Rest empties them', async ({ page }) => {
  await openTab(page, 3)
  await expect(rolls(page)).toHaveCount(1)
  await expect(rolls(page).getByRole('spinbutton')).toHaveCount(2)
  await field(page, 1).fill('17')
  await field(page, 2).fill('3')
  await expect(rolls(page).getByRole('button', { name: 'Roll Portent' })).toHaveCount(0)
  await rolls(page).getByRole('button', { name: 'Use Portent roll 1' }).click()

  await page.reload()
  await page.getByRole('tab', { name: 'Features' }).click()
  await expect(field(page, 1, 'Features')).toHaveValue('17')
  await expect(rolls(page, 'Features').getByRole('button', { name: 'Undo use of Portent roll 1' })).toBeVisible()
  await page.getByRole('tab', { name: 'Actions' }).click()

  await page.getByRole('button', { name: 'Short Rest', exact: true }).click()
  await page.getByRole('dialog', { name: 'Short Rest' }).getByRole('button', { name: 'Finish Short Rest' }).click()
  await expect(field(page, 1)).toHaveValue('17')
  await expect(field(page, 2)).toHaveValue('3')

  await page.getByRole('button', { name: 'Long Rest', exact: true }).click()
  await expect(field(page, 1)).toHaveValue('')
  await expect(field(page, 2)).toHaveValue('')
  await expect(rolls(page).locator('.sheet__use-box--used')).toHaveCount(0)
})

test('D459 b: a number that is no d20 result is not kept', async ({ page }) => {
  await openTab(page, 3)
  await field(page, 1).fill('25')
  await field(page, 1).blur()
  await expect(field(page, 1)).toHaveValue('')
})

test('D459 c: Diviner 14 rolls three dice; at 390 px the row does not overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openTab(page, 14)
  await expect(rolls(page).getByRole('spinbutton')).toHaveCount(3)
  await rolls(page).getByRole('button', { name: 'Roll Portent' }).click()
  for (const n of [1, 2, 3]) await expect(field(page, n)).toHaveValue(/^([1-9]|1\d|20)$/)
  const box = await rolls(page).boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(390)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
})
