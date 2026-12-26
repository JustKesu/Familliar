import { expect, test, type Page } from '@playwright/test'

/* SCL-1 (D445): scale a monster group to a chosen CR. Numbers as in src/encounters/scaleMonster.test.ts:
   Wolf 1/4 → 3: HP 27 (5d8 + 5), AC 12, Bite +5, 16 (4d6 + 2), "makes two Bite attacks", 700 XP.
   Haunting Revenant 10 → 1: HP 72 (5d20 + 20), "makes one Object Slam attack". */

const KEY = 'familliar:encounters'
const ID = 'enc-scale'
const group = (id: string, name: string, count: number, cr?: string) => ({
  id,
  monster: { name, source: 'XMM' },
  oneInitiative: true,
  members: Array.from({ length: count }, (_, i) => ({ id: `${id}-${i + 1}`, name: `${name} ${i + 1}` })),
  ...(cr === undefined ? {} : { cr }),
})
const encounter = (groups: ReturnType<typeof group>[]) => ({
  id: ID,
  name: 'Scaled',
  createdAt: '2026-11-27T10:00:00.000Z',
  updatedAt: '2026-11-27T10:00:00.000Z',
  party: { size: 4, level: 3 },
  players: [],
  partySheets: [],
  groups,
  npcs: [],
  combat: null,
})

async function seed(page: Page, schemaVersion: number, groups: ReturnType<typeof group>[]): Promise<void> {
  await page.goto('/')
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ schemaVersion, encounters: [encounter(groups)] })])
}

const groupCard = (page: Page, name: string) => page.getByRole('region', { name: `${name} group` })
const statBlock = async (page: Page, name: string) => {
  const card = groupCard(page, name)
  if (!(await card.locator('details').evaluate((el) => (el as HTMLDetailsElement).open))) await card.getByText('Stat block', { exact: true }).click()
  return card.locator('.monster-card')
}

test('SCL-1 a: Wolf group set to CR 3 shows scaled HP, AC, to hit, Multiattack and XP, and keeps CR 3 after reload', async ({ page }) => {
  await seed(page, 4, [group('g-wolf', 'Wolf', 3)])
  await page.goto(`/#/dm/encounter/${ID}`)
  const wolf = groupCard(page, 'Wolf')
  await expect(wolf.getByRole('combobox', { name: 'Wolf CR' })).toHaveValue('1/4')
  await expect(page.locator('.encounter-difficulty__total')).toHaveText('150 XP')

  await wolf.getByRole('combobox', { name: 'Wolf CR' }).selectOption('3')
  await expect(wolf.locator('.encounter-group__meta')).toHaveText('CR 3 (scaled from 1/4) · 700 XP each')
  await expect(page.locator('.encounter-difficulty__total')).toHaveText('2100 XP')
  const card = await statBlock(page, 'Wolf')
  await expect(card.locator('.beast__vitals')).toContainText('HP 27 (5d8 + 5)')
  await expect(card.locator('.beast__vitals')).toContainText('AC 12')
  await expect(card).toContainText('CR 3 (scaled from 1/4) (XP 700; PB +2)')
  const actions = card.getByRole('region', { name: 'Actions' })
  await expect(actions).toContainText('Multiattack. The Wolf makes two Bite attacks.')
  await expect(actions).toContainText('+5')
  await expect(actions).toContainText('16 (4d6 + 2)')

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.reload()
  await page.goto(`/#/dm/encounter/${ID}`)
  await expect(groupCard(page, 'Wolf').getByRole('combobox', { name: 'Wolf CR' })).toHaveValue('3')
  await expect(page.locator('.encounter-difficulty__total')).toHaveText('2100 XP')
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEY)
  expect(stored.schemaVersion).toBe(9)
  expect(stored.encounters[0].groups[0].cr).toBe('3')
})

test('SCL-1 c, d: a CR 10 monster scaled to CR 1 has fewer attacks and less HP; back to CR 10 restores the card', async ({ page }) => {
  await seed(page, 5, [group('g-rev', 'Haunting Revenant', 1)])
  await page.goto(`/#/dm/encounter/${ID}`)
  const select = groupCard(page, 'Haunting Revenant').getByRole('combobox', { name: 'Haunting Revenant CR' })
  const card = await statBlock(page, 'Haunting Revenant')
  const actions = card.getByRole('region', { name: 'Actions' })
  await expect(actions).toContainText('makes two Object Slam attacks')
  await expect(card.locator('.beast__vitals')).toContainText('HP 203 (14d20 + 56)')

  await select.selectOption('1')
  await expect(actions).toContainText('The revenant makes one Object Slam attack and uses Invitation.')
  await expect(card.locator('.beast__vitals')).toContainText('HP 72 (5d20 + 20)')

  await select.selectOption('10')
  await expect(actions).toContainText('The revenant makes two Object Slam attacks and uses Invitation.')
  await expect(card.locator('.beast__vitals')).toContainText('HP 203 (14d20 + 56)')
  await expect(card).not.toContainText('scaled from')
  await expect(groupCard(page, 'Haunting Revenant').locator('.encounter-group__meta')).toHaveText('CR 10 · 5900 XP each')
})

test('BUGS-dm2: a CR 0 Commoner scaled to CR 1 hits for about the damage of CR 1', async ({ page }) => {
  await seed(page, 8, [group('g-commoner', 'Commoner', 1)].map((g) => ({ ...g, oneInitiative: false })))
  await page.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key)!)
    data.encounters[0].notes = ''
    localStorage.setItem(key, JSON.stringify(data))
  }, KEY)
  await page.goto(`/#/dm/encounter/${ID}`)
  await groupCard(page, 'Commoner').getByRole('combobox', { name: 'Commoner CR' }).selectOption('1')
  await expect((await statBlock(page, 'Commoner')).getByRole('region', { name: 'Actions' })).toContainText('12 (5d4)')
})

test('SCL-1 e: a schema 4 encounter loads unchanged', async ({ page }) => {
  await seed(page, 4, [group('g-wolf', 'Wolf', 2)])
  await page.goto('/#/dm')
  await expect(page.locator('.encounters__item')).toContainText('Wolf x2')
  await expect(page.locator('.encounters__xp')).toContainText('100 XP')
  await page.getByRole('button', { name: 'Edit Scaled' }).click()
  await expect(groupCard(page, 'Wolf').locator('.encounter-group__meta')).toHaveText('CR 1/4 · 50 XP each')
  await expect(page.getByRole('textbox', { name: 'Wolf name 2' })).toHaveValue('Wolf 2')
})

async function rollScaledBite(page: Page): Promise<void> {
  await seed(page, 5, [group('g-wolf', 'Wolf', 3, '3')])
  await page.goto(`/#/dm/encounter/${ID}`)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('spinbutton', { name: 'Initiative Wolf x3' }).fill('15')
  await page.getByRole('button', { name: 'Begin' }).click()
  await page.getByRole('button', { name: 'Stat block for Wolf 3' }).click()
  const button = page.locator('.monster-card').getByRole('button', { name: 'Roll Wolf 3 · Bite to hit', exact: true })
  await expect(button).toHaveText('+5')
  await button.click()
  await expect(page.locator('.roll-toast__label')).toHaveText('Wolf 3 · Bite to hit')
  await expect(page.locator('.roll-toast__sum')).toContainText('+ 5 =')
}

test('SCL-1 b: in combat a roll from the scaled card uses the new to-hit bonus', async ({ page }) => {
  await rollScaledBite(page)
})

test('D464: a CR change during the fight keeps the damage each wolf took', async ({ page }) => {
  await seed(page, 5, [group('g-wolf', 'Wolf', 3)])
  await page.goto(`/#/dm/encounter/${ID}`)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: 'Begin' }).click()
  const wolf = (n: number) => page.getByRole('listitem', { name: `Wolf ${n}`, exact: true })
  await page.getByRole('checkbox', { name: 'Select Wolf 2' }).check()
  await page.getByRole('spinbutton', { name: 'Amount' }).fill('4')
  await page.getByRole('button', { name: 'Damage', exact: true }).click()
  await expect(wolf(2)).toContainText('7 / 11')
  await page.goto(`/#/dm/encounter/${ID}`)
  await groupCard(page, 'Wolf').getByRole('combobox', { name: 'Wolf CR' }).selectOption('3')
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(wolf(1)).toContainText('27 / 27')
  await expect(wolf(2)).toContainText('23 / 27')
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('SCL-1 b at 390×844: the scaled card rolls +5', async ({ page }) => {
    await rollScaledBite(page)
  })
})
