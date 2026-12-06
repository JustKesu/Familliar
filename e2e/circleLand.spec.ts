import { expect, test, type Locator, type Page } from '@playwright/test'

/* LAND-1 (D455): the Circle of the Land's land is chosen on the Spells tab; only its Circle Spells are granted. Seeded at schema 73. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

const druid = (id: string) => ({
  schemaVersion: 73,
  id,
  name: id,
  classes: [{ className: 'Druid', classSource: XPHB, subclass: 'Circle of the Land', level: 6 }],
  levelOrder: Array.from({ length: 6 }, () => ({ className: 'Druid', classSource: XPHB })),
  createdAtLevel: 1,
  abilityScores: { method: 'roll', scores: { strength: 10, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 15, charisma: 8 } },
  species: { name: 'Human', source: XPHB },
  speciesSize: 'M',
  background: { name: 'Acolyte', source: XPHB, skillProficiencies: ['insight', 'religion'], toolProficiency: "Calligrapher's Supplies" },
})

// Druid 6 reaches the Circle Spells rows for Druid 3 and 5 (data/classes.json, scripts/land1-survey.js).
const TEMPERATE = ['Shocking Grasp', 'Sleep', 'Misty Step', 'Lightning Bolt']
const ARID = ['Fire Bolt', 'Burning Hands', 'Blur', 'Fireball']
const POLAR_TROPICAL = ['Ray of Frost', 'Fog Cloud', 'Hold Person', 'Sleet Storm', 'Acid Splash', 'Ray of Sickness', 'Web', 'Stinking Cloud']
const NOTE = 'Choose your land to get Circle Spells'

async function openSpells(page: Page, character: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
  await page.getByRole('tab', { name: 'Spells' }).click()
}

const panel = (page: Page): Locator => page.getByRole('tabpanel', { name: 'Spells' })
const spell = (page: Page, name: string): Locator => panel(page).locator('.sheet__spell-name', { hasText: new RegExp(`^${name}$`) })
const land = (page: Page): Locator => panel(page).getByRole('combobox', { name: 'Land' })
const storedLand = (page: Page): Promise<unknown> => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0]?.play?.circleLand ?? null, STORAGE_KEY)

async function expectSpells(page: Page, present: string[], absent: string[]): Promise<void> {
  for (const name of present) await expect(spell(page, name).first()).toBeVisible()
  for (const name of absent) await expect(spell(page, name)).toHaveCount(0)
}

test('LAND-1 a: no land chosen — no Circle Spells, the note is shown', async ({ page }) => {
  await openSpells(page, druid('land-a'))
  await expect(land(page)).toHaveValue('')
  await expect(panel(page).getByText(NOTE)).toBeVisible()
  await expect(spell(page, 'Speak with Animals').first()).toBeVisible()
  await expectSpells(page, [], [...TEMPERATE, ...ARID, ...POLAR_TROPICAL])
})

test('LAND-1 b, c: Temperate gives only its spells up to Druid 6 and survives a reload; Arid replaces them', async ({ page }) => {
  await openSpells(page, druid('land-b'))
  await expect(land(page).locator('option')).toHaveText(['—', 'Arid', 'Polar', 'Temperate', 'Tropical'])
  await land(page).selectOption('Temperate Land')
  await expect.poll(() => storedLand(page)).toBe('Temperate Land')
  await expect(panel(page).getByText(NOTE)).toHaveCount(0)
  await expectSpells(page, TEMPERATE, [...ARID, ...POLAR_TROPICAL, 'Freedom of Movement', 'Tree Stride'])

  await page.reload()
  await page.getByRole('tab', { name: 'Spells' }).click()
  await expect(land(page)).toHaveValue('Temperate Land')
  await expectSpells(page, TEMPERATE, ARID)

  await land(page).selectOption('Arid Land')
  await expect.poll(() => storedLand(page)).toBe('Arid Land')
  await expectSpells(page, ARID, [...TEMPERATE, 'Blight', 'Wall of Stone'])
})

test('LAND-1 d: at 390x844 the select is visible and the page does not overflow sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openSpells(page, druid('land-d'))
  await expect(land(page)).toBeVisible()
  await land(page).selectOption('Polar Land')
  await expect(spell(page, 'Sleet Storm').first()).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
