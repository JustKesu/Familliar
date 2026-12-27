import { expect, test, type Page } from '@playwright/test'

/* D508: small delays found by playing a game evening. Seeds at schema 61. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

function seeded(id: string, className: string, level: number, extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 61,
    id,
    name: id,
    classes: [{ className, classSource: XPHB, subclass: null, level }],
    levelOrder: Array.from({ length: level }, () => ({ className, classSource: XPHB })),
    createdAtLevel: level,
    abilityScores: { method: 'roll', scores: { strength: 16, dexterity: 14, constitution: 14, intelligence: 10, wisdom: 14, charisma: 15 } },
    species: { name: 'Orc', source: XPHB },
    speciesSize: 'M',
    background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
    maxHpOverride: 40,
    currentHp: 12,
    ...extra,
  }
}

async function open(page: Page, character: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
}

const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0], STORAGE_KEY)
const survival = (page: Page) => page.getByRole('status', { name: 'Avoid dropping to 0 Hit Points' })
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

async function damage(page: Page, amount: number): Promise<void> {
  const hp = page.getByRole('group', { name: 'Damage and healing' })
  await hp.getByRole('spinbutton', { name: 'Amount' }).fill(String(amount))
  await hp.getByRole('button', { name: 'Damage' }).click()
}

for (const width of [1366, 390, 360]) {
  test(`a: an Orc at 0 HP is offered Relentless Endurance once, and keeps its spell at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, seeded('delay-a', 'Cleric', 7, { spellChoices: [{ className: 'Cleric', classSource: XPHB, spells: [{ name: 'Bless', source: XPHB }] }], play: { concentratingOn: { name: 'Bless', source: XPHB } } }))
    await expect(page.getByRole('group', { name: 'Damage and healing' })).toBeVisible()
    await expect(survival(page)).toHaveCount(0)
    await damage(page, 30)
    await expect(survival(page)).toBeVisible()
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    await survival(page).getByRole('button', { name: 'Relentless Endurance: 1 HP' }).click()
    await expect(survival(page)).toHaveCount(0)
    await expect(page.getByRole('status', { name: 'Concentration save' })).toContainText('DC 15 Constitution save to keep Concentration on Bless')
    const after = await stored(page)
    expect(after.currentHp).toBe(1)
    expect(after.play.resourceUses).toEqual({ 'Relentless Endurance': 1 })
    expect(after.play.concentratingOn.name).toBe('Bless')

    await damage(page, 5)
    await expect(page.getByRole('button', { name: 'Roll death save' })).toBeVisible()
    await expect(survival(page)).toHaveCount(0)
  })
}

test('b: the offer is gone after a death save and never comes with an outright death', async ({ page }) => {
  await open(page, seeded('delay-b', 'Fighter', 5))
  await damage(page, 12)
  await expect(survival(page)).toBeVisible()
  await damage(page, 3)
  await expect(survival(page)).toHaveCount(0)
  await page.evaluate((key) => {
    const [character] = JSON.parse(localStorage.getItem(key)!)
    localStorage.setItem(key, JSON.stringify([{ ...character, currentHp: 12, play: {} }]))
  }, STORAGE_KEY)
  await page.reload()
  await damage(page, 60)
  await expect(page.locator('.sheet__death-save-word')).toHaveText('Dead')
  await expect(survival(page)).toHaveCount(0)
})

for (const width of [1366, 390]) {
  test(`c: Magical Cunning gives back half the Pact slots in one click at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, seeded('delay-c', 'Warlock', 11, { play: { spentSpellSlots: { pact: 3 } } }))
    await page.getByRole('tab', { name: 'Actions' }).click()
    const row = page.getByRole('tabpanel', { name: 'Actions' }).locator('.sheet__group-row').filter({ has: page.locator('.sheet__group-row-name').getByText('Magical Cunning', { exact: true }) })
    await row.getByRole('button', { name: 'Regain 2 Pact slots' }).click()
    await expect(row.locator('.sheet__use-box--used')).toHaveCount(1)
    await expect(row.locator('.sheet__slot-regain-button')).toHaveCount(0)
    expect((await stored(page)).play.spentSpellSlots).toEqual({ pact: 1 })
    expect(await overflow(page)).toBeLessThanOrEqual(0)
  })
}

test('d: on a phone the roll bubble is two lines high and a tap on it closes it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, seeded('delay-d', 'Fighter', 5, { featAsiChoices: [{ level: 4, kind: 'feat', name: 'Great Weapon Master', source: XPHB }], inventory: [{ name: 'Greatsword', source: XPHB, quantity: 1, equipped: 'held' }] }))
  await page.getByRole('tab', { name: 'Actions' }).click()
  const panel = page.getByRole('tabpanel', { name: 'Actions' })
  await expect(panel).toContainText('Great Weapon Master: +3 damage (Attack action on your turn, not included)')
  await panel.getByRole('button', { name: /^Roll Greatsword damage/ }).click()
  const toast = page.locator('.roll-toast')
  await expect(toast).toBeVisible()
  expect((await toast.boundingBox())!.height).toBeLessThanOrEqual(76)
  await toast.click({ position: { x: 40, y: 20 } })
  await expect(toast).toHaveCount(0)
})
