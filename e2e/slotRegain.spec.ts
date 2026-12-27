import { expect, test, type Locator, type Page } from '@playwright/test'

/* D507: a spent use bought back with a spell slot. Seeds at schema 61, Charisma 15, Wisdom 14. */
const STORAGE_KEY = 'familliar:characters'

type Held = { className: string; subclass: string | null; level: number; classSource?: string; subclassSource?: string }

function seeded(id: string, held: Held[]) {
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

const panel = (page: Page, name = 'Actions'): Locator => page.getByRole('tabpanel', { name })
const row = (page: Page, name: string, tab = 'Actions'): Locator => panel(page, tab).locator('.sheet__group-row').filter({ has: page.locator('.sheet__group-row-name').getByText(name, { exact: true }) })
const used = (scope: Locator): Locator => scope.locator('.sheet__use-box--used')
const regain = (scope: Locator): Locator => scope.locator('.sheet__slot-regain-button')
const spentSlots = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0].play?.spentSpellSlots ?? null, STORAGE_KEY)

for (const width of [1366, 390, 360]) {
  test(`a: Universal Speech comes back for the lowest slot left at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openActions(page, seeded('regain-a', [{ className: 'Bard', subclass: 'College of Eloquence', subclassSource: 'TCE', level: 6 }]))
    const speech = row(page, 'Universal Speech')
    await expect(regain(speech)).toHaveCount(0)
    await speech.locator('.sheet__use-box').click()
    await expect(regain(speech)).toHaveText('Regain: 1st slot')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    const button = await regain(speech).boundingBox()
    expect(button!.x + button!.width).toBeLessThanOrEqual(width)
    await regain(speech).click()
    await expect(used(speech)).toHaveCount(0)
    await expect(regain(speech)).toHaveCount(0)
    expect(await spentSlots(page)).toEqual({ ordinary: { 1: 1 } })

    // Font of Inspiration: offered on the row with the dice only.
    const inspiration = row(page, 'Bardic Inspiration')
    await inspiration.locator('.sheet__use-box').first().click()
    await expect(panel(page).locator('.sheet__slot-regain-button')).toHaveCount(1)
    await regain(inspiration).click()
    await expect(used(inspiration)).toHaveCount(0)
    expect(await spentSlots(page)).toEqual({ ordinary: { 1: 2 } })
  })
}

test('b: Mantle of Majesty wants a level 3+ slot and says when none is left', async ({ page }) => {
  await openActions(page, seeded('regain-b', [{ className: 'Bard', subclass: 'College of Glamour', level: 6 }]))
  const mantle = row(page, 'Mantle of Majesty')
  for (let slot = 0; slot < 3; slot++) {
    await mantle.locator('.sheet__use-box').click()
    await expect(regain(mantle)).toHaveText('Regain: 3rd slot')
    await regain(mantle).click()
  }
  await mantle.locator('.sheet__use-box').click()
  await expect(regain(mantle)).toHaveText('Regain: 3rd+ slot')
  await expect(regain(mantle)).toBeDisabled()
  expect(await spentSlots(page)).toEqual({ ordinary: { 3: 3 } })
})

test('c: a Fiend Warlock pays with a Pact Magic slot only, also beside ordinary slots', async ({ page }) => {
  await openActions(page, seeded('regain-c', [{ className: 'Warlock', subclass: 'Fiend Patron', level: 14 }, { className: 'Bard', subclass: null, level: 5 }]))
  const hurl = row(page, 'Hurl Through Hell')
  await hurl.locator('.sheet__use-box').click()
  await expect(regain(hurl)).toHaveText('Regain: Pact slot')
  await regain(hurl).click()
  await expect(used(hurl)).toHaveCount(0)
  expect(await spentSlots(page)).toEqual({ pact: 1 })

  const inspiration = row(page, 'Bardic Inspiration')
  await inspiration.locator('.sheet__use-box').first().click()
  await expect(regain(inspiration)).toHaveText(['Regain: 1st slot', 'Regain: Pact slot'])
})

test('d: Wild Shape is offered only with no uses left', async ({ page }) => {
  await openActions(page, seeded('regain-d', [{ className: 'Druid', subclass: null, level: 5 }]))
  const wildShape = row(page, 'Wild Shape')
  await expect(wildShape.locator('.sheet__use-box')).toHaveCount(2)
  await wildShape.locator('.sheet__use-box').first().click()
  await expect(used(wildShape)).toHaveCount(1)
  await expect(regain(wildShape)).toHaveCount(0)
  await wildShape.locator('.sheet__use-box').last().click()
  await regain(wildShape).click()
  await expect(used(wildShape)).toHaveCount(1)
})

for (const width of [1366, 390]) {
  test(`e: Manifest Mind counts the conjuring and the spells apart at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openActions(page, seeded('regain-e', [{ className: 'Wizard', subclass: 'Order of Scribes', subclassSource: 'TCE', level: 6 }]))
    const mind = row(page, 'Manifest Mind')
    await expect(mind.locator('.sheet__use-box')).toHaveCount(4)
    await mind.getByRole('group', { name: 'Manifest Mind (spells) uses' }).locator('.sheet__use-box').first().click()
    await expect(regain(mind)).toHaveCount(0)
    await mind.getByRole('group', { name: 'Manifest Mind (conjure) uses' }).locator('.sheet__use-box').click()
    await regain(mind).click()
    await expect(used(mind)).toHaveCount(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)

    if (width < 768) return
    await page.getByRole('tab', { name: 'Features' }).click()
    const feature = row(page, 'Manifest Mind', 'Features & Traits')
    await feature.getByRole('group', { name: 'Manifest Mind (conjure) uses' }).locator('.sheet__use-box').click()
    await expect(regain(feature)).toHaveText('Regain: 1st slot')
  })
}

test('f: Reanimated Companion has its box', async ({ page }) => {
  await openActions(page, seeded('regain-f', [{ className: 'Artificer', classSource: 'EFA', subclass: 'Reanimator', subclassSource: 'RHW', level: 3 }]))
  const companion = row(page, 'Reanimated Companion')
  await companion.locator('.sheet__use-box').click()
  await regain(companion).click()
  await expect(used(companion)).toHaveCount(0)
  expect(await spentSlots(page)).toEqual({ ordinary: { 1: 1 } })
})
