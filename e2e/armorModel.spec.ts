import { expect, test, type Locator, type Page } from '@playwright/test'

/* D486: the Armorer's armor model is chosen on the Actions tab and brings its special weapon. Seeded at schema 80. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

const armorer = (id: string, worn = true, level = 9) => ({
  schemaVersion: 80,
  id,
  name: id,
  classes: [{ className: 'Artificer', classSource: 'EFA', subclass: 'Armorer', level }],
  levelOrder: Array.from({ length: level }, () => ({ className: 'Artificer', classSource: 'EFA' })),
  createdAtLevel: level,
  // Strength 10 is below what Plate Armor needs (15), Intelligence 18 (+4).
  abilityScores: { method: 'roll', scores: { strength: 10, dexterity: 12, constitution: 14, intelligence: 18, wisdom: 10, charisma: 10 } },
  species: { name: 'Human', source: XPHB },
  speciesSize: 'M',
  background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
  inventory: [{ name: 'Plate Armor', source: XPHB, quantity: 1, ...(worn ? { equipped: 'worn' } : {}) }],
})

async function openActions(page: Page, subject: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([subject]) },
  )
  await page.goto(`/#/character/${subject.id}`)
  await page.getByRole('tab', { name: 'Actions' }).click()
}

const panel = (page: Page): Locator => page.getByRole('tabpanel', { name: 'Actions' })
const model = (page: Page): Locator => panel(page).getByRole('combobox', { name: 'Armor model' })
const row = (page: Page, name: string): Locator => panel(page).locator('.sheet__action-row', { hasText: name })
const speed = (page: Page): Locator => page.locator('.sheet__speed .sheet__card-value')

for (const width of [1366, 390]) {
  test(`a: the chosen model brings its weapon and survives a reload at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openActions(page, armorer('armor-a'))
    await expect(panel(page).getByText('Choose your armor model to get its special weapon')).toBeVisible()
    await expect(row(page, 'Unarmed Strike')).toHaveCount(1)
    await expect(row(page, 'Thunder Pulse')).toHaveCount(0)

    await model(page).selectOption('Guardian')
    await expect(row(page, 'Thunder Pulse').locator('.sheet__action-damage')).toContainText('1d8 + 5')
    await expect(row(page, 'Thunder Pulse')).toContainText('+9')
    await expect(panel(page).getByText('Choose your armor model')).toHaveCount(0)

    await model(page).selectOption('Infiltrator')
    await expect(row(page, 'Thunder Pulse')).toHaveCount(0)
    await page.reload()
    await page.getByRole('tab', { name: 'Actions' }).click()
    await expect(model(page)).toHaveValue('Infiltrator')
    await expect(row(page, 'Lightning Launcher').locator('.sheet__action-damage')).toContainText('1d6 + 5')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

test('b: a chosen model lifts the Strength penalty of the armor, Infiltrator adds 5 ft. and cancels the Stealth disadvantage', async ({ page }) => {
  await openActions(page, armorer('armor-b'))
  await expect(speed(page)).toContainText('20')
  await model(page).selectOption('Guardian')
  await expect(speed(page)).toContainText('30')
  await expect(page.getByText('Stealth disadv.')).toHaveCount(1)
  await model(page).selectOption('Infiltrator')
  await expect(speed(page)).toContainText('35')
  await expect(page.getByText('Stealth disadv.')).toHaveCount(0)
})

test('c: without worn armor there is no model weapon and the sheet says why', async ({ page }) => {
  await openActions(page, armorer('armor-c', false))
  await model(page).selectOption('Dreadnaught')
  await expect(panel(page).getByText('Wear armor to use the model and its special weapon')).toBeVisible()
  await expect(row(page, 'Unarmed Strike')).toHaveCount(1)
  await expect(row(page, 'Force Demolisher')).toHaveCount(0)
})

for (const width of [1366, 390]) {
  test(`d: only the chosen model has its use counter, Perfected Armor from level 15, at ${width} px (D490)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openActions(page, armorer('armor-d', true, 15))
    const uses = (name: string) => row(page, name).locator('.sheet__use-recharge')
    await expect(row(page, 'Perfected Armor').first()).toBeVisible()
    await expect(uses('Dreadnaught')).toHaveCount(0)
    await expect(uses('Perfected Armor')).toHaveCount(0)

    await model(page).selectOption('Dreadnaught')
    await expect(uses('Dreadnaught').first()).toHaveText('/ Long Rest')
    await expect(uses('Perfected Armor')).toHaveCount(0)

    await model(page).selectOption('Guardian')
    await expect(uses('Dreadnaught')).toHaveCount(0)
    const guardian = row(page, 'Perfected Armor').locator('.sheet__use-limit').first()
    await expect(guardian).toContainText('Guardian')
    // Intelligence 18: four uses.
    await expect(guardian.getByRole('checkbox').or(guardian.getByRole('button'))).toHaveCount(4)
    await guardian.getByRole('checkbox').or(guardian.getByRole('button')).first().click()
    await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0]?.play?.resourceUses ?? null, STORAGE_KEY)).toEqual({ 'Perfected Armor (Guardian)': 1 })

    await model(page).selectOption('Infiltrator')
    await expect(row(page, 'Perfected Armor').locator('.sheet__use-limit').first()).toContainText('Infiltrator')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })
}
