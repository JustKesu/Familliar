import { expect, test, type Locator, type Page } from '@playwright/test'

/* D499: what a Short Rest gives back when the rule sits in another feature, or in the spell grant. Seeds at schema 61. */
const STORAGE_KEY = 'familliar:characters'

function seeded(id: string, className: string, classSource: string, subclass: string | null, level: number, play: Record<string, unknown> = {}) {
  return {
    schemaVersion: 61,
    id,
    name: id,
    classes: [{ className, classSource, subclass, level }],
    levelOrder: Array.from({ length: level }, () => ({ className, classSource })),
    createdAtLevel: 1,
    abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 12, charisma: 10 } },
    species: { name: 'Human', source: 'XPHB' },
    speciesSize: 'M',
    background: { name: 'Acolyte', source: 'XPHB', skillProficiencies: ['insight', 'religion'], toolProficiency: "Calligrapher's Supplies" },
    hitPointLevels: Array.from({ length: level - 1 }, (_, index) => ({ level: index + 2, kind: 'average', dieResult: 5 })),
    play,
  }
}

async function openTab(page: Page, character: { id: string }, tab: string): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
  await page.getByRole('tab', { name: tab }).click()
}

async function shortRest(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Short Rest', exact: true }).click()
  const drawer = page.getByRole('dialog', { name: 'Short Rest' })
  await drawer.getByRole('button', { name: 'Finish Short Rest' }).click()
  await expect(drawer).toHaveCount(0)
}

const counter = (page: Page, name: string): Locator => page.getByRole('tabpanel', { name: 'Actions' }).getByRole('group', { name: `${name} uses`, exact: true }).first()
const used = (page: Page, name: string): Locator => counter(page, name).locator('.sheet__use-box--used')
const storedPlay = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0].play ?? {}, STORAGE_KEY)

test('D499 a: Artificer 14 gets one Flash of Genius back on a Short Rest', async ({ page }) => {
  await openTab(page, seeded('d499-a', 'Artificer', 'EFA', null, 14, { resourceUses: { 'Flash of Genius': 2 } }), 'Actions')
  await expect(used(page, 'Flash of Genius')).toHaveCount(2)
  await shortRest(page)
  await expect(used(page, 'Flash of Genius')).toHaveCount(1)
})

test('D499 b: Artificer 13 keeps the spent Flash of Genius', async ({ page }) => {
  await openTab(page, seeded('d499-b', 'Artificer', 'EFA', null, 13, { resourceUses: { 'Flash of Genius': 2 } }), 'Actions')
  await expect(used(page, 'Flash of Genius')).toHaveCount(2)
  await shortRest(page)
  await expect(used(page, 'Flash of Genius')).toHaveCount(2)
})

test('D499 c: Ranger 10 loses one Exhaustion level on a Short Rest, Ranger 9 does not', async ({ page, browser }) => {
  await openTab(page, seeded('d499-c', 'Ranger', 'XPHB', null, 10, { exhaustion: 3 }), 'Actions')
  await expect(counter(page, 'Tireless')).toBeVisible()
  await shortRest(page)
  await expect.poll(async () => (await storedPlay(page)).exhaustion).toBe(2)

  const other = await (await browser.newContext()).newPage()
  await other.addInitScript(({ key, payload }) => localStorage.setItem(key, payload), { key: STORAGE_KEY, payload: JSON.stringify([seeded('d499-d', 'Ranger', 'XPHB', null, 9, { exhaustion: 3 })]) })
  await other.goto('/#/character/d499-d')
  await shortRest(other)
  expect((await storedPlay(other)).exhaustion).toBe(3)
})

test('D499 d: Phantom 9 casts Speak with Dead once without a slot, back on a Short Rest', async ({ page }) => {
  await openTab(page, seeded('d499-e', 'Rogue', 'XPHB', 'Phantom', 9), 'Spells')
  const cast = page.getByRole('button', { name: /Speak with Dead/ }).filter({ hasText: 'USE' }).first()
  await cast.click()
  await expect.poll(async () => Object.values((await storedPlay(page)).resourceUses ?? {})).toEqual([1])
  await shortRest(page)
  await expect.poll(async () => (await storedPlay(page)).resourceUses).toBeUndefined()
})

test('D499 e: Ancestral Guardian 10 has one use for Augury and Clairvoyance together', async ({ page }) => {
  await openTab(page, seeded('d499-f', 'Barbarian', 'XPHB', 'Path of the Ancestral Guardian', 10), 'Spells')
  await page.getByRole('button', { name: /Augury/ }).filter({ hasText: 'USE' }).first().click()
  await expect.poll(async () => (await storedPlay(page)).resourceUses).toEqual({ 'Consult the Spirits': 1 })
  await expect(page.getByRole('button', { name: /Clairvoyance/ }).filter({ hasText: 'USE' }).first()).toBeDisabled()
  await page.getByRole('tab', { name: 'Actions' }).click()
  await expect(used(page, 'Consult the Spirits')).toHaveCount(1)
})
