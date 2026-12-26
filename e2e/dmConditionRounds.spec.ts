import { expect, test, type Page } from '@playwright/test'

/* D485: a condition with a number of rounds counts down at the end of its creature's turn; at 0 it is only highlighted.
   Order: Mira (NPC) 20, Wolf 1 15, Wolf 2 10. */

const CHARACTERS = 'familliar:characters'
const ENCOUNTERS = 'familliar:encounters'
const ID = 'enc-rounds'

const MIRA = {
  schemaVersion: 73,
  id: 'n-mira',
  name: 'Mira',
  classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 3 }],
  abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 } },
  species: { name: 'Elf', source: 'XPHB' },
  currentHp: 20,
  npc: true,
}

const ENCOUNTER = {
  id: ID,
  name: 'Ambush',
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-26T10:00:00.000Z',
  party: { size: 4, level: 2 },
  players: [],
  groups: [{ id: 'g-wolf', monster: { name: 'Wolf', source: 'XMM' }, oneInitiative: false, members: [{ id: 'w1', name: 'Wolf 1' }, { id: 'w2', name: 'Wolf 2' }] }],
  npcs: [{ id: 'e-mira', characterId: 'n-mira', name: 'Mira', cr: null }],
  combat: null,
}

async function begin(page: Page): Promise<void> {
  await page.goto('/')
  await page.evaluate(
    ([c, cv, e, ev]) => {
      localStorage.setItem(c, cv)
      localStorage.setItem(e, ev)
    },
    [CHARACTERS, JSON.stringify([MIRA]), ENCOUNTERS, JSON.stringify({ schemaVersion: 3, encounters: [ENCOUNTER] })],
  )
  await page.goto(`/#/dm/encounter/${ID}`)
  await page.getByRole('button', { name: 'Start' }).click()
  for (const [name, value] of [['Mira', '20'], ['Wolf 1', '15'], ['Wolf 2', '10']]) await page.getByRole('spinbutton', { name: `Initiative ${name}` }).fill(value)
  await page.getByRole('button', { name: 'Begin' }).click()
}

const chips = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true }).locator('.combat__condition')
const next = (page: Page) => page.getByRole('button', { name: 'Next turn' }).click()

async function add(page: Page, names: string[], condition: string, rounds: string): Promise<void> {
  for (const name of names) await page.getByRole('checkbox', { name: `Select ${name}` }).check()
  await page.getByRole('spinbutton', { name: 'Condition rounds' }).fill(rounds)
  await page.getByRole('combobox', { name: 'Add condition' }).selectOption(condition)
  await expect(page.getByRole('spinbutton', { name: 'Condition rounds' })).toHaveValue('')
  for (const name of names) await page.getByRole('checkbox', { name: `Select ${name}` }).uncheck()
}

test('D485: rounds count down per creature, survive a reload and end as a highlighted reminder', async ({ page }) => {
  await begin(page)
  await add(page, ['Mira', 'Wolf 1'], 'Frightened', '2')
  await add(page, ['Wolf 1'], 'Prone', '')
  await expect(chips(page, 'Mira')).toHaveText(['Frightened· 2 rounds×'])
  await expect(chips(page, 'Wolf 1')).toHaveText(['Frightened· 2 rounds×', 'Prone×'])

  // Only the creature whose turn ended loses a round.
  await next(page)
  await expect(chips(page, 'Mira')).toHaveText(['Frightened· 1 round×'])
  await expect(chips(page, 'Wolf 1')).toHaveText(['Frightened· 2 rounds×', 'Prone×'])
  await next(page)
  await expect(chips(page, 'Wolf 1')).toHaveText(['Frightened· 1 round×', 'Prone×'])
  await page.reload()
  await expect(chips(page, 'Mira')).toHaveText(['Frightened· 1 round×'])

  await next(page)
  await next(page)
  await expect(chips(page, 'Mira')).toHaveText(['Frightened· time’s up×'])
  await expect(chips(page, 'Mira')).toHaveClass(/combat__condition--over/)
  await next(page)
  await expect(chips(page, 'Wolf 1')).toHaveText(['Frightened· time’s up×', 'Prone×'])
  // A full round later it is still there: the DM removes it.
  for (let turn = 0; turn < 3; turn++) await next(page)
  await expect(chips(page, 'Wolf 1')).toHaveText(['Frightened· time’s up×', 'Prone×'])

  // Removed and added again without a number, it has no countdown.
  await page.getByRole('button', { name: 'Remove Frightened from Mira' }).click()
  await expect(chips(page, 'Mira')).toHaveCount(0)
  await add(page, ['Mira'], 'Frightened', '')
  await expect(chips(page, 'Mira')).toHaveText(['Frightened×'])
  // A new number on a condition that is already there restarts its countdown.
  await add(page, ['Wolf 1'], 'Frightened', '3')
  await expect(chips(page, 'Wolf 1')).toHaveText(['Frightened· 3 rounds×', 'Prone×'])
})

test('D492: a creature at 0 HP is skipped, but its rounds still pass', async ({ page }) => {
  await begin(page)
  await add(page, ['Mira'], 'Poisoned', '3')
  await page.getByRole('checkbox', { name: 'Select Mira' }).check()
  await page.getByRole('spinbutton', { name: 'Amount' }).fill('20')
  await page.getByRole('button', { name: 'Damage', exact: true }).click()
  await next(page)
  await next(page)
  await expect(chips(page, 'Mira')).toHaveText(['Poisoned· 2 rounds×'])
  // Wolf 2 to Wolf 1, over Mira.
  await next(page)
  await expect(chips(page, 'Mira')).toHaveText(['Poisoned· 1 round×'])
})

test.describe('at 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('D485: the rounds field fits the bottom bar and the chips fit the row', async ({ page }) => {
    await begin(page)
    await page.getByRole('checkbox', { name: 'Select Wolf 1' }).check()
    const bar = page.getByRole('toolbar', { name: 'Selected creatures' })
    await bar.getByRole('button', { name: /^Save/ }).click()
    const panel = page.getByRole('region', { name: 'Save settings' })
    await panel.getByRole('combobox', { name: 'Save', exact: true }).selectOption('dex')
    await panel.getByRole('spinbutton', { name: 'DC' }).fill('13')
    await panel.getByRole('button', { name: 'Done' }).click()
    await add(page, ['Mira', 'Wolf 1'], 'Incapacitated', '1')
    await add(page, ['Mira'], 'Frightened', '10')
    await next(page)
    await expect(chips(page, 'Mira')).toHaveText(['Incapacitated· time’s up×', 'Frightened· 9 rounds×'])
    for (const control of await bar.locator('button, select, input').all()) {
      const box = await control.boundingBox()
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(380)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
