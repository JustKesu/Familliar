import { expect, test, type Page } from '@playwright/test'

/* D468: a summoning action from the AI. Gemini is mocked. Death Cultist (XMM): CR 8, 3900 XP. Skeleton (XMM): CR 1/4, 50 XP, HP 13. */

const ENCOUNTERS = 'familliar:encounters'
const GEMINI = /generativelanguage\.googleapis\.com/
const ID = 'enc-crypt'
const TEXT = 'Bones claw their way out of the graves.'
const SUMMON = { name: 'Raise the Dead', text: TEXT, monster: { name: 'Skeleton', source: 'XMM' }, count: 3 }

const encounter = (aiSummon?: unknown) => ({
  id: ID,
  name: 'Crypt',
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-26T10:00:00.000Z',
  party: { size: 4, level: 8 },
  players: ['Ana'],
  partySheets: [],
  groups: [{ id: 'g-morrow', monster: { name: 'Death Cultist', source: 'XMM' }, name: 'Morrow', oneInitiative: false, members: [{ id: 'm-morrow', name: 'Morrow' }], ...(aiSummon ? { aiSummon } : {}) }],
  npcs: [],
  combat: null,
  notes: '',
})

async function seed(page: Page, values: Record<string, unknown>): Promise<void> {
  await page.goto('/')
  await page.evaluate((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries(values).map(([key, value]) => [key, JSON.stringify(value)]))
}
const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).encounters[0], ENCOUNTERS)
const fitsWidth = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
const order = (page: Page) => page.getByRole('list', { name: 'Turn order' })
const skeletons = (page: Page) => page.getByRole('listitem', { name: 'Skeleton group' })

async function mockSummon(page: Page, summon: unknown): Promise<string[]> {
  const prompts: string[] = []
  await page.route(GEMINI, async (route) => {
    prompts.push(route.request().postDataJSON().contents[0].parts[0].text)
    const answer = { notes: 'Tactics: stay behind the dead.', groups: [{ group: 1, traits: [], summon }] }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }], role: 'model' }, finishReason: 'STOP' }] }) })
  })
  await seed(page, { 'familliar:ai': { apiKey: 'TEST-KEY', model: 'gemini-3.5-flash-lite' }, [ENCOUNTERS]: { schemaVersion: 8, encounters: [encounter()] } })
  await page.goto(`/#/dm/encounter/${ID}`)
  await page.getByRole('button', { name: 'Write with AI' }).click()
  return prompts
}

test('D468 a: the AI adds a summoning action, the app limits the count and it can be removed', async ({ page }) => {
  const prompts = await mockSummon(page, { name: 'Raise the Dead', text: TEXT, creature: 'Skeleton', count: 20 })
  const actions = page.getByRole('list', { name: 'Morrow AI actions' })
  await expect(actions).toContainText('Raise the Dead (1/Day). Bones claw their way out of the graves. Summons 6 × Skeleton (CR 1/4 each)')
  expect(prompts[0]).toContain('Creatures to summon (name | CR):')
  await expect(page.getByRole('region', { name: 'Difficulty' })).toContainText('4200 XP')
  await page.getByText('Stat block', { exact: true }).click()
  await expect(page.getByRole('article', { name: 'Morrow stat block' }).getByRole('region', { name: 'Actions', exact: true })).toContainText('Raise the Dead (1/Day). AI')
  await fitsWidth(page)

  await page.getByRole('button', { name: 'Remove AI action Raise the Dead' }).click()
  await expect(actions).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Difficulty' })).toContainText('3900 XP')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('.encounters__item')).toContainText('3900 XP')
  expect((await stored(page)).groups[0].aiSummon).toBeUndefined()
})

test('D468 b: a creature that is too strong is left out with a note', async ({ page }) => {
  await mockSummon(page, { name: 'Call the master', text: TEXT, creature: 'Archmage', count: 1 })
  await expect(page.getByText('The AI summoning action was left out: its creature or wording broke the rules.')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Morrow AI actions' })).toHaveCount(0)
})

async function fight(page: Page, mobile: boolean): Promise<void> {
  await seed(page, { [ENCOUNTERS]: { schemaVersion: 9, encounters: [encounter(SUMMON)] } })
  await page.goto(`/#/dm/encounter/${ID}/run`)
  await page.getByRole('spinbutton', { name: 'Initiative Morrow' }).fill('15')
  await page.getByRole('spinbutton', { name: 'Initiative Ana' }).fill('10')
  await page.getByRole('button', { name: 'Begin' }).click()
  await expect(page.getByRole('listitem', { name: 'Morrow', exact: true })).toContainText('Summon 0/1')
  await page.getByRole('button', { name: 'Stat block for Morrow' }).click()
  await page.getByRole('button', { name: 'Summon with Raise the Dead' }).click()

  // They act right after the summoner, with their own HP and stat block.
  await expect(order(page).locator('> li')).toHaveCount(3)
  await expect(order(page).locator('> li').nth(1)).toHaveAttribute('aria-label', 'Skeleton group')
  await expect(skeletons(page)).toContainText('Summoned by Morrow')
  await expect(skeletons(page).getByRole('listitem', { name: 'Skeleton 3' })).toContainText('13 / 13')
  await expect(page.getByRole('listitem', { name: 'Morrow', exact: true })).toContainText('Summon 1/1')
  await fitsWidth(page)
  await page.getByRole('button', { name: 'Next turn' }).click()
  await expect(skeletons(page).locator('[aria-current="true"]').first()).toBeVisible()
  await page.getByRole('checkbox', { name: 'Select Skeleton 1' }).check()
  await page.getByRole('spinbutton', { name: 'Amount' }).fill('5')
  await page.getByRole('button', { name: 'Damage', exact: true }).click()
  await page.reload()
  await expect(skeletons(page).getByRole('listitem', { name: 'Skeleton 1' })).toContainText('8 / 13')
  await page.getByRole('button', { name: 'Stat block for Skeleton 1' }).click()
  await expect(page.getByRole('article', { name: 'Skeleton stat block' })).toBeVisible()
  if (mobile) await page.getByRole('button', { name: '← Back' }).click()

  // Dismissing the acting group passes the turn on.
  await page.getByRole('button', { name: 'Dismiss Skeleton x3 summoned by Morrow' }).click()
  await expect(skeletons(page)).toHaveCount(0)
  await expect(page.getByRole('listitem', { name: 'Ana', exact: true })).toHaveAttribute('aria-current', 'true')

  // The setup never gains the summoned creatures.
  await page.getByRole('button', { name: 'End encounter' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'End encounter' }).click()
  await expect(page.locator('.encounters__item')).toContainText('4050 XP')
  const saved = await stored(page)
  expect(saved.combat).toBeNull()
  expect(saved.groups).toEqual(encounter(SUMMON).groups)
}

test('D468 c: summoning brings the creatures into the fight and Dismiss sends them off', async ({ page }) => {
  await fight(page, false)
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('D468 c: summoning in a fight on 390x844', async ({ page }) => {
    await fight(page, true)
  })

  test('D468 a: the summoning action in the setup fits 390x844', async ({ page }) => {
    await mockSummon(page, { name: 'Raise the Dead', text: TEXT, creature: 'Skeleton', count: 3 })
    await expect(page.getByRole('list', { name: 'Morrow AI actions' })).toContainText('Summons 3 × Skeleton')
    await fitsWidth(page)
  })
})
