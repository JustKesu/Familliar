import { expect, test, type Page } from '@playwright/test'

/* D473: features that resist one damage type the player picks, chosen in the Defenses drawer. Seeded at schema 78. */
const STORAGE_KEY = 'familliar:characters'

const seeded = (className: string, subclass: string, level: number, extra: object = {}) => ({
  schemaVersion: 78,
  id: 'chosen',
  name: 'chosen',
  classes: [{ className, classSource: 'XPHB', subclass, level }],
  abilityScores: { method: 'standardArray', scores: { strength: 10, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 8, charisma: 15 } },
  species: { name: 'Human', source: 'XPHB' },
  spellChoices: [],
  ...extra,
})

async function open(page: Page, character: object): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto('/#/character/chosen')
}

const card = (page: Page) => page.locator('.sheet__defenses')
const drawer = (page: Page) => page.getByRole('dialog', { name: 'Defenses' })

async function choose(page: Page, feature: string, option: string): Promise<void> {
  await page.getByRole('button', { name: 'Defenses details' }).click()
  await drawer(page).getByRole('combobox', { name: feature }).selectOption(option)
}

for (const width of [1280, 390]) {
  test(`Elemental Affinity at ${width} px: the picked type is on the card, survives a reload and marks matching spells`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const spells = [
      { name: 'Fire Bolt', source: 'XPHB' },
      { name: 'Ray of Frost', source: 'XPHB' },
    ]
    await open(page, seeded('Sorcerer', 'Draconic Sorcery', 6, { spellChoices: [{ className: 'Sorcerer', classSource: 'XPHB', spells }] }))
    await expect(card(page)).toContainText('Choose a type: Elemental Affinity')
    await choose(page, 'Elemental Affinity', 'Fire')
    await expect(drawer(page)).toContainText('Fire — resistance (Elemental Affinity')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    await page.keyboard.press('Escape')
    await expect(card(page)).toContainText('Resistant: Fire')
    await expect(card(page)).not.toContainText('Choose a type')

    await page.reload()
    await expect(card(page)).toContainText('Resistant: Fire')
    await page.getByRole('tab', { name: 'Spells' }).click()
    const row = (name: string) => page.locator('.sheet__spell-row').filter({ hasText: name })
    if (width < 700) await row('Fire Bolt').getByRole('button', { name: /Fire Bolt/ }).first().click()
    await expect(row('Fire Bolt')).toContainText('+2 to one Fire damage roll')
    await expect(row('Ray of Frost')).not.toContainText('damage roll')
  })
}

test('Fiendish Resilience offers every type but Force and can be changed', async ({ page }) => {
  await open(page, seeded('Warlock', 'Fiend Patron', 10))
  await choose(page, 'Fiendish Resilience', 'Slashing')
  await expect(card(page)).toContainText('Resistant: Slashing')
  await expect(drawer(page).getByRole('combobox', { name: 'Fiendish Resilience' }).locator('option')).toHaveCount(13)
  await expect(drawer(page).locator('option', { hasText: 'Force' })).toHaveCount(0)
  await drawer(page).getByRole('combobox', { name: 'Fiendish Resilience' }).selectOption('Cold')
  await expect(card(page)).toContainText('Resistant: Cold')
  await expect(card(page)).not.toContainText('Slashing')
})

test('Dread Allegiance: the god gives its resistance and its cantrip', async ({ page }) => {
  await open(page, seeded('Rogue', 'Scion of the Three', 3))
  await choose(page, 'Dread Allegiance', 'Myrkul')
  await expect(card(page)).toContainText('Resistant: Necrotic')
  await drawer(page).getByRole('combobox', { name: 'Dread Allegiance' }).selectOption('Bane')
  await expect(card(page)).toContainText('Resistant: Psychic')
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Spells' }).click()
  const names = page.getByRole('tabpanel', { name: 'Spells' }).locator('.sheet__spell-name')
  await expect(names).toHaveText(['Minor Illusion'])
})

for (const [className, subclass, level, feature, condition] of [
  ['Paladin', 'Oath of the Noble Genies', 7, 'Aura of Elemental Shielding', 'only while in your Aura of Protection'],
  ['Monk', 'Warrior of the Elements', 17, 'Elemental Epitome', 'only while your Elemental Attunement is active'],
] as const) {
  test(`${feature} is listed with its condition, never on the card`, async ({ page }) => {
    await open(page, seeded(className, subclass, level))
    await choose(page, feature, 'Thunder')
    await expect(drawer(page).locator('.sheet__damage-response-conditional')).toContainText(new RegExp(`Thunder — resistance \\(${feature}.*${condition}`))
    await expect(card(page)).not.toContainText('Thunder')
    await expect(card(page)).not.toContainText('Choose a type')
  })
}

for (const width of [1280, 390]) {
  test(`Boon of Energy Resistance at ${width} px: two different types reach the card and survive a reload`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, seeded('Fighter', 'Champion', 19, { featAsiChoices: [{ level: 19, kind: 'feat', name: 'Boon of Energy Resistance', source: 'XPHB' }] }))
    await expect(card(page)).toContainText('Choose a type: Boon of Energy Resistance')
    await choose(page, 'Boon of Energy Resistance 1', 'Psychic')
    await expect(card(page)).toContainText('Resistant: Psychic · Choose a type')
    const second = drawer(page).getByRole('combobox', { name: 'Boon of Energy Resistance 2' })
    await expect(second.locator('option', { hasText: 'Psychic' })).toHaveCount(0)
    await second.selectOption('Acid')
    await expect(card(page)).not.toContainText('Choose a type')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    await page.reload()
    await expect(card(page)).toContainText(/Resistant: (Acid, Psychic|Psychic, Acid)/)
  })
}

test('Sorcerer 5 has nothing to choose', async ({ page }) => {
  await open(page, seeded('Sorcerer', 'Draconic Sorcery', 5))
  await page.getByRole('button', { name: 'Defenses details' }).click()
  await expect(drawer(page)).toBeVisible()
  await expect(drawer(page).getByRole('combobox')).toHaveCount(0)
})
