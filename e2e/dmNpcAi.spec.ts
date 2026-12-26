import { expect, test, type Page } from '@playwright/test'

/* D466. Gemini is always mocked with page.route; an unmocked call would fail the test. */

const GEMINI = /generativelanguage\.googleapis\.com/
const CHARACTERS = 'familliar:characters'

const ZARA = {
  name: 'Zara',
  level: 9,
  levelStated: false,
  className: 'Sorcerer',
  subclass: 'Draconic Sorcery',
  species: 'Human',
  background: 'Sage',
  abilityPriority: ['charisma', 'constitution', 'dexterity', 'wisdom', 'intelligence', 'strength'],
}
const TEXTS = { appearance: 'Ash-grey hair.', personality: 'Proud and quick to anger.', tactics: 'Opens with Fireball.', remember: ['Metamagic', 'Wall of Fire'] }

const geminiOk = (fields: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(fields) }], role: 'model' }, finishReason: 'STOP' }] })

/** Answers the concept call with `concept` and the picks call with `spells` for its spell choice; returns the prompts. */
async function mockGemini(page: Page, answers: { concept: unknown; spells: string[]; texts?: unknown }): Promise<string[]> {
  const prompts: string[] = []
  await page.unroute(GEMINI)
  await page.route(GEMINI, async (route) => {
    const prompt: string = route.request().postDataJSON().contents[0].parts[0].text
    prompts.push(prompt)
    const choice = Number(/^(\d+)\. Spells \(level/m.exec(prompt)?.[1])
    const body = prompt.startsWith('You design') ? answers.concept : { picks: [{ choice, names: answers.spells }], ...(answers.texts ?? TEXTS) as object }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(geminiOk(body)) })
  })
  return prompts
}

async function open(page: Page, key = true): Promise<void> {
  await page.addInitScript((withKey) => {
    if (withKey) localStorage.setItem('familliar:ai', JSON.stringify({ apiKey: 'SECRET', model: 'gemini-3.5-flash' }))
  }, key)
  await page.goto('/#/dm/npcs')
}

const panel = (page: Page) => page.getByRole('region', { name: 'Create an NPC with AI' })
const result = (page: Page) => page.getByRole('group', { name: 'NPC from AI' })
const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]'), CHARACTERS)

async function create(page: Page, sentence: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Describe the NPC' }).fill(sentence)
  await page.getByRole('button', { name: 'Create NPC' }).click()
  await expect(result(page).getByRole('heading', { name: 'Zara' })).toBeVisible({ timeout: 20_000 })
}

test('D466 a: a sentence makes a finished NPC with a guessed level, notes on its sheet and a card in the list', async ({ page }) => {
  const prompts = await mockGemini(page, { concept: ZARA, spells: ['Fireball', 'Wall of Fire', 'Wish'] })
  await open(page)
  await create(page, 'ohnivá čarodějka')
  expect(prompts).toHaveLength(2)
  expect(prompts[0]).toContain('ohnivá čarodějka')
  await expect(result(page)).toContainText('Human · Sorcerer 9 (Draconic Sorcery)')
  await expect(result(page)).toContainText('Level 9, guessed by AI.')
  await expect(result(page)).toContainText('Magic items:')
  await expect(result(page)).toContainText('something else was used: Wish')
  await expect(page.locator('.char-card__name')).toHaveText(['Zara'])

  await result(page).getByRole('button', { name: 'Open sheet' }).click()
  await expect(page.getByRole('heading', { name: 'Zara' })).toBeVisible()
  await page.getByRole('tab', { name: 'Spells' }).click()
  await expect(page.getByText('Wall of Fire').first()).toBeVisible()
  await page.getByRole('tab', { name: 'Notes' }).click()
  await page.locator('summary', { hasText: /^Notes$/ }).click()
  await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveValue(/Tactics:\nOpens with Fireball\.\n\nRemember:\n- Metamagic/)

  await page.goBack()
  await expect(result(page).getByRole('heading', { name: 'Zara' })).toBeVisible()
})

for (const width of [1366, 390]) {
  test(`D475: the level follows the party of the last encounter and the difficulty (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await mockGemini(page, { concept: ZARA, spells: ['Fireball'] })
    const encounter = { id: 'e1', name: 'Bridge', createdAt: '2026-12-26T10:00:00.000Z', updatedAt: '2026-12-26T10:00:00.000Z', party: { size: 4, level: 8 }, players: [], groups: [], npcs: [], combat: null }
    await page.addInitScript((value) => localStorage.setItem('familliar:encounters', value), JSON.stringify({ schemaVersion: 3, encounters: [encounter] }))
    await open(page)
    await expect(panel(page).getByRole('spinbutton', { name: 'Players' })).toHaveValue('4')
    await expect(panel(page).getByRole('spinbutton', { name: 'Their level' })).toHaveValue('8')
    await panel(page).getByRole('spinbutton', { name: 'Enemies this strong' }).fill('2')
    await create(page, 'fire mage')
    // 4 × 1700 XP for two = CR 7 each; the AI's own guess was 9.
    await expect(result(page)).toContainText('Level 10, about CR 7: one of 2 equal enemies in a Moderate fight for 4 players of level 8.')
    await expect(page.locator('.char-card__badge')).toHaveText('≈ CR 7')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

    await panel(page).getByRole('combobox', { name: 'Fight' }).selectOption('No fight')
    await expect(panel(page).getByRole('spinbutton')).toHaveCount(0)
    await expect(panel(page)).toContainText('AI picks the level.')
  })
}

test('D466 b: Change it rebuilds the same NPC, Undo change brings the old one back', async ({ page }) => {
  await mockGemini(page, { concept: ZARA, spells: ['Fireball', 'Wall of Fire'] })
  await open(page)
  await create(page, 'fire mage')
  const [before] = await stored(page)

  const prompts = await mockGemini(page, { concept: { ...ZARA, level: 12, levelStated: true }, spells: ['Counterspell'], texts: { ...TEXTS, tactics: 'Counters first.' } })
  await page.getByRole('textbox', { name: 'What to change' }).fill('level 12, more defence')
  await page.getByRole('button', { name: 'Change it' }).click()
  await expect(result(page)).toContainText('Sorcerer 12', { timeout: 20_000 })
  await expect(result(page)).not.toContainText('guessed')
  expect(prompts[1]).toContain('Requested change: level 12, more defence')
  const [after] = await stored(page)
  expect(after).toMatchObject({ id: before.id, npc: true, name: 'Zara' })
  expect(after.notes).toContain('Counters first.')
  expect(JSON.stringify(after.spellChoices)).toContain('Wall of Fire')

  await page.getByRole('button', { name: 'Undo change' }).click()
  await expect(result(page)).toContainText('Sorcerer 9')
  expect(await stored(page)).toEqual([before])
})

test('D466 c: without a key the button waits, a refused key shows the reason and saves nothing', async ({ page }) => {
  await open(page, false)
  await page.getByRole('textbox', { name: 'Describe the NPC' }).fill('fire mage')
  await expect(page.getByRole('button', { name: 'Create NPC' })).toBeDisabled()
  await expect(panel(page)).toContainText('Save a Gemini key in AI settings')

  await page.route(GEMINI, (route) => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { message: 'API key not valid' } }) }))
  await page.getByText('AI settings', { exact: true }).click()
  await page.getByLabel('Gemini API key').fill('WRONG')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('button', { name: 'Create NPC' }).click()
  await expect(panel(page).getByRole('alert')).toContainText('API key not valid')
  await expect(page.getByRole('textbox', { name: 'Describe the NPC' })).toHaveValue('fire mage')
  expect(await stored(page)).toEqual([])
})

test('D466 d: on a phone the card menu opens the change field and nothing overflows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockGemini(page, { concept: ZARA, spells: ['Fireball'] })
  await open(page)
  await create(page, 'fire mage')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  // A reload drops the result; the NPC stays and can still be changed.
  await page.reload()
  await expect(result(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'More actions for Zara' }).click()
  await page.getByRole('button', { name: 'Change with AI' }).click()
  await expect(page.getByRole('textbox', { name: 'What to change' })).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('an NPC of a species the library shows gets the picture the AI picked; a name on no list leaves the letter', async ({ page }) => {
  const portrait = (name: string) => mockGemini(page, { concept: { ...ZARA, species: 'Human' }, spells: ['Fireball'], texts: { ...TEXTS, portrait: name } })
  const prompts = await portrait('Red mage (female)')
  await open(page)
  await create(page, 'fire mage')
  expect(prompts.at(-1)).toContain('Red mage (female); ')
  await expect(page.getByRole('img', { name: 'Portrait of Zara' })).toBeVisible()
  expect((await stored(page))[0].portrait).toMatch(/^data:image\/jpeg;base64,/)

  await portrait('Mona Lisa')
  await create(page, 'another fire mage')
  await expect.poll(async () => (await stored(page)).length).toBe(2)
  expect((await stored(page))[1].portrait).toBeUndefined()
})
