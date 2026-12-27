import { expect, test, type Page } from '@playwright/test'

/* D471. Gemini is always mocked with page.route; an unmocked call would fail the test. */

const GEMINI = /generativelanguage\.googleapis\.com/
const CHARACTERS = 'familliar:characters'

const ZARA = {
  name: 'Zara',
  level: 7,
  levelFrom: 'described',
  levelReason: 'She should burn down a dragon lair.',
  className: 'Sorcerer',
  subclass: 'Draconic Sorcery',
  species: 'Human',
  background: 'Sage',
  abilityPriority: ['charisma', 'constitution', 'dexterity', 'wisdom', 'intelligence', 'strength'],
}
const TEXTS = { appearance: 'Ash-grey hair.', personality: 'Proud and quick to anger.', backstory: 'Raised by a dragon cult.', tactics: 'Stay behind the fighter.', remember: ['Innate Sorcery'] }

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

async function open(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('familliar:ai', JSON.stringify({ apiKey: 'SECRET', model: 'gemini-3.5-flash' })))
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Create with AI' }).click()
}

const result = (page: Page) => page.getByRole('group', { name: 'Character from AI' })
const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]'), CHARACTERS)

async function create(page: Page): Promise<void> {
  await page.getByRole('textbox', { name: 'Describe your character' }).fill('ohnivá čarodějka')
  await page.getByRole('button', { name: 'Create character' }).click()
  await expect(result(page).getByRole('heading', { name: 'Zara' })).toBeVisible({ timeout: 20_000 })
}

test('D471 a: a sentence about its strength makes a player character with a proposed level and its texts, on the home screen and not among the NPCs', async ({ page }) => {
  const prompts = await mockGemini(page, { concept: ZARA, spells: ['Burning Hands'], texts: TEXTS })
  await open(page)
  await create(page)
  expect(prompts[0]).toContain('You design one player character')
  await expect(result(page)).toContainText('Human · Sorcerer 7')
  await expect(result(page)).toContainText('Level 7, proposed by AI. She should burn down a dragon lair.')
  await expect(page.locator('.char-card__name')).toHaveText(['Zara'])

  await result(page).getByRole('button', { name: 'Open sheet' }).click()
  await page.getByRole('tab', { name: 'Notes' }).click()
  await page.locator('summary', { hasText: /^Notes$/ }).click()
  await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveValue(/How to play:\nStay behind the fighter\./)
  await page.locator('summary', { hasText: /^Backstory$/ }).click()
  await expect(page.getByRole('textbox', { name: 'Backstory' })).toHaveValue('Raised by a dragon cult.')

  await page.goBack()
  await expect(result(page).getByRole('heading', { name: 'Zara' })).toBeVisible()
  await page.goto('/#/dm/npcs')
  await expect(page.getByText('No NPCs yet.')).toBeVisible()
  await expect(page.getByRole('group', { name: 'NPC from AI' })).toHaveCount(0)
})

test('D471 b: on a phone Change it raises the level with items and gold, Undo change takes it back, nothing overflows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockGemini(page, { concept: { ...ZARA, level: 1, levelFrom: 'stated' }, spells: ['Burning Hands'], texts: TEXTS })
  await open(page)
  await create(page)
  const [before] = await stored(page)
  expect(before.npc).toBeUndefined()

  await mockGemini(page, { concept: { ...ZARA, level: 5, levelFrom: 'stated' }, spells: ['Fireball'], texts: TEXTS })
  await page.getByRole('textbox', { name: 'What to change' }).fill('level 5')
  await page.getByRole('button', { name: 'Change it' }).click()
  await expect(result(page)).toContainText('Sorcerer 5 (Draconic Sorcery)', { timeout: 20_000 })
  await expect(result(page)).toContainText('Magic items:')
  const [after] = await stored(page)
  expect(after.npc).toBeUndefined()
  expect(after.currencyCopper - (before.currencyCopper ?? 0)).toBe(63_750)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await page.getByRole('button', { name: 'Undo change' }).click()
  await expect(result(page)).toContainText('Sorcerer 1')
  expect(await stored(page)).toEqual([before])
})

test('D483: a sentence that says nothing about strength makes nothing and asks for a level', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const prompts = await mockGemini(page, { concept: { ...ZARA, levelFrom: 'missing', levelReason: '' }, spells: [], texts: TEXTS })
  await open(page)
  await page.getByRole('textbox', { name: 'Describe your character' }).fill('ohnivá čarodějka')
  await page.getByRole('button', { name: 'Create character' }).click()
  await expect(page.getByRole('alert')).toContainText('The description names no level.')
  await expect(page.getByRole('textbox', { name: 'Describe your character' })).toHaveValue('ohnivá čarodějka')
  expect(prompts).toHaveLength(1)
  expect(await stored(page)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('D510: a broken answer, a lost connection, a mistyped key and an impossible level save nothing and say why', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await page.getByRole('textbox', { name: 'Describe your character' }).fill('mage, level 25')
  const fails = async (text: string) => {
    await page.getByRole('button', { name: 'Create character' }).click()
    await expect(page.getByRole('alert')).toContainText(text)
    await expect(page.getByRole('textbox', { name: 'Describe your character' })).toHaveValue('mage, level 25')
    expect(await stored(page)).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  }
  await page.route(GEMINI, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"name": "Zara", "lev' }] }, finishReason: 'MAX_TOKENS' }] }) }))
  await fails('The AI answer could not be read.')
  await page.unroute(GEMINI)
  await page.route(GEMINI, (route) => route.abort())
  await fails('Could not reach Google AI.')
  await mockGemini(page, { concept: { ...ZARA, level: 25, levelFrom: 'stated' }, spells: [] })
  await fails('A character can have a level from 1 to 20, not 25.')

  await page.getByText('AI settings', { exact: true }).click()
  await page.getByRole('textbox', { name: 'Gemini API key' }).fill('klíč')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await fails('Google rejected the AI key.')
})

test('D510: Change it leaves the inventory and choices as they are on the sheet', async ({ page }) => {
  await mockGemini(page, { concept: { ...ZARA, levelFrom: 'stated' }, spells: ['Burning Hands'] })
  await open(page)
  await create(page)
  await page.evaluate((key) => {
    const characters = JSON.parse(localStorage.getItem(key)!)
    const [first, ...others] = characters[0].inventory
    characters[0].inventory = [{ ...first, quantity: first.quantity + 3 }, ...others.slice(0, -1)]
    localStorage.setItem(key, JSON.stringify(characters))
  }, CHARACTERS)
  const [before] = await stored(page)

  await mockGemini(page, { concept: { ...ZARA, levelFrom: 'missing', levelReason: '' }, spells: [], texts: { ...TEXTS, personality: 'Gloomy.' } })
  await page.getByRole('textbox', { name: 'What to change' }).fill('more gloomy')
  await page.getByRole('button', { name: 'Change it' }).click()
  await expect(page.getByRole('button', { name: 'Undo change' })).toBeVisible({ timeout: 20_000 })
  const [after] = await stored(page)
  expect(after.notes).toContain('Gloomy.')
  expect({ ...after, notes: before.notes }).toEqual(before)
})
