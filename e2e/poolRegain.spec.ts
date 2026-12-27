import { expect, test, type Locator, type Page } from '@playwright/test'

/* D515: a spent use bought back with Sorcery Points, Bardic Inspiration, Rage or a die. Seeds at schema 61, Charisma 15, Intelligence 14. */
const STORAGE_KEY = 'familliar:characters'

type Held = { className: string; subclass: string; level: number; subclassSource?: string }

function seeded(id: string, held: Held[], resourceUses: Record<string, number> = {}) {
  const classes = held.map((entry) => ({ classSource: 'XPHB', ...entry }))
  const levelOrder = classes.flatMap(({ className, classSource, level }) => Array.from({ length: level }, () => ({ className, classSource })))
  return {
    schemaVersion: 61,
    id,
    name: id,
    classes,
    levelOrder,
    createdAtLevel: levelOrder.length,
    abilityScores: { method: 'roll', scores: { strength: 16, dexterity: 14, constitution: 13, intelligence: 14, wisdom: 14, charisma: 15 } },
    species: { name: 'Human', source: 'XPHB' },
    speciesSize: 'M',
    background: { name: 'Acolyte', source: 'XPHB', skillProficiencies: ['insight', 'religion'], toolProficiency: "Calligrapher's Supplies" },
    play: { resourceUses },
  }
}

async function openActions(page: Page, character: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
  await page.getByRole('tab', { name: 'Actions' }).click()
}

const row = (page: Page, name: string, tab = 'Actions'): Locator =>
  page.getByRole('tabpanel', { name: tab }).locator('.sheet__group-row').filter({ has: page.locator('.sheet__group-row-name').getByText(name, { exact: true }) })
const box = (scope: Locator): Locator => scope.locator('.sheet__use-box')
const regain = (scope: Locator): Locator => scope.locator('.sheet__slot-regain-button')
const uses = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0].play?.resourceUses ?? {}, STORAGE_KEY)

for (const width of [1366, 390, 360]) {
  test(`a: Dragon Wings has its own use and comes back for 3 Sorcery Points at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openActions(page, seeded('pool-a', [{ className: 'Sorcerer', subclass: 'Draconic Sorcery', level: 14 }], { 'Sorcery Point': 10 }))
    const wings = row(page, 'Dragon Wings')
    await expect(box(wings)).toHaveCount(1)
    await expect(regain(wings)).toHaveCount(0)
    await box(wings).click()
    await expect(regain(wings)).toHaveText('Regain: 3 Sorcery Points')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    const button = await regain(wings).boundingBox()
    expect(button!.x + button!.width).toBeLessThanOrEqual(width)
    await regain(wings).click()
    await expect(regain(wings)).toHaveCount(0)
    await expect(wings.locator('.sheet__use-box--used')).toHaveCount(0)
    expect(await uses(page)).toMatchObject({ 'Sorcery Point': 13 })

    // 14 points in all, 1 left: the button stays and says what is missing.
    await box(wings).click()
    await expect(regain(wings)).toBeDisabled()
    await expect(regain(wings)).toHaveAttribute('title', 'Needs 3 Sorcery Points')
  })
}

test('b: Beguiling Magic takes one Bardic Inspiration, on the Features tab too', async ({ page }) => {
  await openActions(page, seeded('pool-b', [{ className: 'Bard', subclass: 'College of Glamour', level: 3 }]))
  await page.getByRole('tab', { name: 'Features' }).click()
  const magic = row(page, 'Beguiling Magic', 'Features & Traits')
  await box(magic).click()
  await expect(regain(magic)).toHaveText('Regain: 1 Bardic Inspiration')
  await regain(magic).click()
  await expect(regain(magic)).toHaveCount(0)
  expect(await uses(page)).toMatchObject({ 'Bardic Inspiration': 1 })
})

test('c: Zealous Presence takes a Rage and Know Your Enemy a Superiority Die', async ({ page }) => {
  await openActions(page, seeded('pool-c', [{ className: 'Barbarian', subclass: 'Path of the Zealot', level: 10 }, { className: 'Fighter', subclass: 'Battle Master', level: 7 }]))
  const presence = row(page, 'Zealous Presence')
  await box(presence).click()
  await expect(regain(presence)).toHaveText('Regain: 1 Rage')
  await regain(presence).click()
  await expect(regain(presence)).toHaveCount(0)
  const enemy = row(page, 'Know Your Enemy')
  await box(enemy).click()
  await expect(regain(enemy)).toHaveText('Regain: 1 Superiority Die')
  await regain(enemy).click()
  await expect(regain(enemy)).toHaveCount(0)
  expect(await uses(page)).toMatchObject({ Rage: 1, 'Superiority Die': 1 })
})

test('d: a Psi Warrior and Soulknife pays each feature from its own class dice', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 844 })
  await openActions(page, seeded('pool-d', [{ className: 'Fighter', subclass: 'Psi Warrior', level: 3 }, { className: 'Rogue', subclass: 'Soulknife', level: 17 }]))
  const movement = row(page, 'Telekinetic Movement')
  await box(movement).click()
  await regain(movement).click()
  await expect(regain(movement)).toHaveCount(0)
  const rend = row(page, 'Rend Mind')
  await box(rend).click()
  await expect(regain(rend)).toHaveText('Regain: 3 Psionic Energy Dice')
  // The longest label of all, on the narrowest phone.
  const button = await regain(rend).boundingBox()
  expect(button!.x).toBeGreaterThanOrEqual(0)
  expect(button!.x + button!.width).toBeLessThanOrEqual(360)
  await regain(rend).click()
  await expect(regain(rend)).toHaveCount(0)
  expect(await uses(page)).toMatchObject({ 'Psionic Energy Die (Fighter)': 1, 'Psionic Energy Die (Rogue)': 3 })
})

test('e: Telekinetic Master shares its use with the Telekinesis spell and keeps a use spent before', async ({ page }) => {
  await openActions(page, seeded('pool-e', [{ className: 'Fighter', subclass: 'Psi Warrior', level: 18 }], { 'spell:subclass:Psi Warrior:telekinesis|XPHB': 1 }))
  const master = row(page, 'Telekinetic Master')
  await expect(master.locator('.sheet__use-box--used')).toHaveCount(1)
  await expect(regain(master)).toHaveText('Regain: 1 Psionic Energy Die')
  await regain(master).click()
  await expect(master.locator('.sheet__use-box--used')).toHaveCount(0)
  expect(await uses(page)).toEqual({ 'Psionic Energy Die': 1 })
})
