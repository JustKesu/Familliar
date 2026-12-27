import { expect, test, type Page } from '@playwright/test'

/* D487: damage taken while concentrating reminds of the Constitution save. Seeded at schema 61. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

const cleric = (id: string, extra: Record<string, unknown> = {}) => ({
  schemaVersion: 61,
  id,
  name: id,
  classes: [{ className: 'Cleric', classSource: XPHB, subclass: null, level: 7 }],
  levelOrder: Array.from({ length: 7 }, () => ({ className: 'Cleric', classSource: XPHB })),
  createdAtLevel: 7,
  // CON 14 (+2), no proficiency in Constitution saves.
  abilityScores: { method: 'roll', scores: { strength: 10, dexterity: 14, constitution: 14, intelligence: 10, wisdom: 16, charisma: 14 } },
  species: { name: 'Human', source: XPHB },
  speciesSize: 'M',
  background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
  spellChoices: [{ className: 'Cleric', classSource: XPHB, spells: [{ name: 'Bless', source: XPHB }] }],
  maxHpOverride: 60,
  currentHp: 50,
  play: { concentratingOn: { name: 'Bless', source: XPHB } },
  ...extra,
})

async function open(page: Page, subject: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([subject]) },
  )
  await page.goto(`/#/character/${subject.id}`)
}

async function change(page: Page, button: 'Damage' | 'Heal', amount: number): Promise<void> {
  const hp = page.getByRole('group', { name: 'Damage and healing' })
  await hp.getByRole('spinbutton', { name: 'Amount' }).fill(String(amount))
  await hp.getByRole('button', { name: button }).click()
}

const reminder = (page: Page) => page.getByRole('status', { name: 'Concentration save' })
const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0]?.play?.concentratingOn?.name ?? null, STORAGE_KEY)

for (const width of [1366, 390]) {
  test(`a: damage shows the save and its DC, a failure ends the spell at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, cleric('conc-a'))
    await expect(page.getByRole('group', { name: 'Damage and healing' })).toBeVisible()
    await expect(reminder(page)).toHaveCount(0)
    await change(page, 'Damage', 5)
    await expect(reminder(page)).toContainText('DC 10 Constitution save to keep Concentration on Bless (5 damage taken)')
    await change(page, 'Damage', 27)
    await expect(reminder(page)).toContainText('DC 13')
    await expect(reminder(page).getByRole('button', { name: /^Roll Concentration/ })).toContainText('+2')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    expect(await stored(page)).toBe('Bless')
    await reminder(page).getByRole('button', { name: 'Failed, end Bless' }).click()
    await expect(reminder(page)).toHaveCount(0)
    await expect.poll(() => stored(page)).toBeNull()
  })
}

test('c: Stunned ends the spell, Prone does not (D506)', async ({ page }) => {
  await open(page, cleric('conc-c'))
  const toggle = async (name: string) => {
    await page.getByRole('button', { name: '+ Add condition' }).click()
    const drawer = page.getByRole('dialog', { name: 'Conditions' })
    await drawer.getByRole('button', { name: `Toggle ${name}` }).click()
    await drawer.getByRole('button', { name: 'Close' }).click()
  }
  await toggle('Prone')
  expect(await stored(page)).toBe('Bless')
  await toggle('Stunned')
  await expect.poll(() => stored(page)).toBeNull()
  await expect(page.locator('.sheet__status-conditions')).toContainText('Stunned')
})

test('b: Dismiss keeps the spell; healing, no concentration and 0 hit points show nothing', async ({ page }) => {
  await open(page, cleric('conc-b'))
  await change(page, 'Heal', 5)
  await expect(reminder(page)).toHaveCount(0)
  await change(page, 'Damage', 5)
  await reminder(page).getByRole('button', { name: 'Dismiss' }).click()
  await expect(reminder(page)).toHaveCount(0)
  expect(await stored(page)).toBe('Bless')
  await change(page, 'Damage', 55)
  await expect(page.getByRole('group', { name: 'Death saving throws' })).toBeVisible()
  await expect(reminder(page)).toHaveCount(0)
  expect(await stored(page)).toBeNull()
})
