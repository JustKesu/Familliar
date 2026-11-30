import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

/* AI-1 (D448). Gemini is always mocked with page.route; an unmocked call would fail the test. */

const AI = 'familliar:ai'
const CHARACTERS = 'familliar:characters'
const LIBRARY = 'familliar:monsters'
const ENCOUNTERS = 'familliar:encounters'
const KEY = 'SECRET-TEST-KEY-123'
const GEMINI = /generativelanguage\.googleapis\.com/

const ana = {
  schemaVersion: 73,
  id: 'c-ana',
  name: 'Ana',
  classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 3 }],
  abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 } },
  species: { name: 'Elf', source: 'XPHB' },
}
const SHADOW = { id: 'lib-shadow', name: 'Shadow Wolf', base: { name: 'Wolf', source: 'XMM' }, cr: '3', createdAt: '2026-11-30T10:00:00.000Z' }

const answer = (fields: Record<string, unknown>) => ({
  partySize: null,
  partyLevel: null,
  length: null,
  danger: null,
  shape: null,
  type: null,
  environment: null,
  preferredMonsters: [],
  mainGroupName: null,
  encounterName: null,
  question: null,
  ...fields,
})

const ZARA = answer({
  partySize: 4,
  partyLevel: 8,
  length: 'Medium',
  danger: 'Someone will likely drop',
  shape: 'Solo boss',
  type: 'humanoid',
  preferredMonsters: ['Mage'],
  mainGroupName: 'Pyromancer Zara',
  encounterName: 'Fire in the tower',
})

/** Answers every Gemini call with `body`; returns the posted request bodies and key headers. */
async function mockGemini(page: Page, status: number, body: unknown): Promise<{ prompts: string[]; keys: (string | undefined)[] }> {
  const seen = { prompts: [] as string[], keys: [] as (string | undefined)[] }
  await page.route(GEMINI, async (route) => {
    const request = route.request()
    seen.keys.push(request.headers()['x-goog-api-key'])
    seen.prompts.push(request.postDataJSON().contents[0].parts[0].text)
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  })
  return seen
}

const geminiOk = (fields: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(fields) }], role: 'model' }, finishReason: 'STOP' }] })

async function open(page: Page, values: Record<string, unknown> = {}): Promise<void> {
  await page.goto('/')
  await page.evaluate((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries(values).map(([key, value]) => [key, JSON.stringify(value)]))
  await page.goto('/#/dm/generate')
  await expect(page.getByRole('region', { name: 'Proposal' })).toContainText('Pick the fight and press Generate.')
}

const fillButton = (page: Page) => page.getByRole('button', { name: 'Fill from description' })
const describeField = (page: Page) => page.getByRole('textbox', { name: 'Describe the fight' })
const proposal = (page: Page) => page.getByRole('region', { name: 'Proposal' })

async function saveKey(page: Page): Promise<void> {
  await page.getByText('AI settings', { exact: true }).click()
  await expect(page.getByLabel('Model')).toHaveValue('gemini-3.5-flash-lite')
  await page.getByLabel('Gemini API key').fill(KEY)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Key saved.')).toBeVisible()
}

async function describeAndFill(page: Page, text: string): Promise<void> {
  await describeField(page).fill(text)
  await fillButton(page).click()
}

test('AI-1 a: without a key Fill from description is disabled with a hint', async ({ page }) => {
  let called = false
  await page.route(GEMINI, (route) => {
    called = true
    return route.abort()
  })
  await open(page)
  await describeField(page).fill('fire mage enemy for 4 level 8 players, hard')
  await expect(fillButton(page)).toBeDisabled()
  await expect(fillButton(page)).toHaveAccessibleDescription('Save a Gemini key in AI settings to fill the form from a description.')
  await page.getByText('AI settings', { exact: true }).click()
  await expect(page.getByText('Open aistudio.google.com and sign in with Google.')).toBeVisible()
  await expect(page.getByText('Choose Get API key, then Create API key.')).toBeVisible()
  await expect(page.getByLabel('Gemini API key')).toHaveAttribute('type', 'password')
  expect(called).toBe(false)
})

async function zaraScenario(page: Page): Promise<void> {
  const seen = await mockGemini(page, 200, geminiOk(ZARA))
  await open(page)
  await saveKey(page)
  await describeAndFill(page, 'fire mage enemy for 4 level 8 players, hard')
  await expect(page.getByRole('spinbutton', { name: 'Players' })).toHaveValue('4')
  await expect(page.getByRole('spinbutton', { name: 'Level' })).toHaveValue('8')
  expect(seen.keys).toEqual([KEY])
  expect(seen.prompts[0]).toContain('Mage | 6 | humanoid')
  expect(seen.prompts[0]).toMatch(/Description:\nfire mage enemy for 4 level 8 players, hard$/)
  await expect(page.getByRole('button', { name: 'Someone will likely drop' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Solo boss' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('combobox', { name: 'Type' })).toHaveValue('humanoid')
  await expect(page.getByRole('list', { name: 'Preferred monsters' })).toHaveText(/^Mage/)
  await expect(page.getByRole('textbox', { name: 'Main group name' })).toHaveValue('Pyromancer Zara')
  await expect(page.getByText('Needs you')).toHaveCount(0)

  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 1' })).toBeVisible()
  await expect(proposal(page).getByRole('list', { name: 'Proposed monsters' }).locator('li')).toHaveText([/^Pyromancer Zara \(Mage\) × 1 · CR /])
  await expect(proposal(page).getByRole('textbox', { name: 'Encounter name' })).toHaveValue('Fire in the tower')
  await page.getByRole('button', { name: 'Use this' }).click()
  await expect(page.getByRole('heading', { name: 'Edit encounter' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Pyromancer Zara group' })).toBeVisible()
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), ENCOUNTERS)
  expect(saved.encounters[0]).toMatchObject({ name: 'Fire in the tower', party: { size: 4, level: 8 } })
  expect(saved.encounters[0].groups[0]).toMatchObject({ monster: { name: 'Mage', source: 'XMM' }, name: 'Pyromancer Zara', members: [{ name: 'Pyromancer Zara' }] })
}

test('AI-1 b: a description fills the form; the proposal and Use this carry Pyromancer Zara', async ({ page }) => {
  await zaraScenario(page)
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('AI-1 b: the AI fill works and fits 390x844', async ({ page }) => {
    await mockGemini(page, 200, geminiOk(ZARA))
    await open(page)
    await saveKey(page)
    await describeAndFill(page, 'fire mage enemy for 4 level 8 players, hard')
    await expect(page.getByRole('textbox', { name: 'Main group name' })).toHaveValue('Pyromancer Zara')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    for (const name of ['Fill from description', 'Save', 'Remove', 'Remove Mage']) {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(390)
    }
    await page.getByRole('button', { name: 'Generate', exact: true }).click()
    await expect(proposal(page).getByRole('heading', { name: 'Proposal 1' })).toBeInViewport()
    await expect(proposal(page)).toContainText('Pyromancer Zara (Mage)')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})

test('AI-1 c: a missing party level is highlighted and the AI question is shown', async ({ page }) => {
  await mockGemini(page, 200, geminiOk(answer({ partySize: 4, danger: 'Someone might drop', length: 'Short', shape: 'Horde', question: 'Jakou úroveň má družina?' })))
  await open(page, { [AI]: { apiKey: KEY, model: 'gemini-3.5-flash-lite' } })
  await describeAndFill(page, 'Smečka vlků v lese pro 4 hráče')
  await expect(page.getByText('AI asks: Jakou úroveň má družina?')).toBeVisible()
  const level = page.getByRole('spinbutton', { name: 'Level', exact: true })
  await expect(level).toHaveAccessibleDescription('Needs you')
  await expect(page.getByRole('spinbutton', { name: 'Players', exact: true })).toHaveValue('4')
  await expect(page.getByRole('spinbutton', { name: 'Players', exact: true })).toHaveAccessibleDescription('')
  await expect(page.getByText('Needs you')).toHaveCount(1)
  await level.fill('3')
  await expect(page.getByText('Needs you')).toHaveCount(0)
})

test('AI-1 d: the free limit shows the plain message and the API text', async ({ page }) => {
  await mockGemini(page, 429, { error: { code: 429, message: 'Resource has been exhausted (e.g. check quota).', status: 'RESOURCE_EXHAUSTED' } })
  await open(page, { [AI]: { apiKey: KEY, model: 'gemini-3.5-flash-lite' } })
  await describeAndFill(page, 'goblins')
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('The free AI limit is reached. It resets at midnight Pacific time.')
  await expect(alert).toContainText('Resource has been exhausted (e.g. check quota).')
})

test('AI-1 e: only an unknown monster name falls back to type and environment with a note', async ({ page }) => {
  await mockGemini(page, 200, geminiOk(answer({ partySize: 4, partyLevel: 2, length: 'Medium', danger: 'Someone might drop', shape: 'Horde', type: 'beast', environment: 'forest', preferredMonsters: ['Pyro Dragon Queen'] })))
  await open(page, { [AI]: { apiKey: KEY, model: 'gemini-3.5-flash-lite' } })
  await describeAndFill(page, 'a dragon queen and her wolves')
  await expect(page.getByText('Not in the bestiary: Pyro Dragon Queen. Picked by type and environment instead.')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Preferred monsters' })).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: 'Environment' })).toHaveValue('forest')
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 1' })).toBeVisible()
})

test('AI-1 f: a saved key is in neither the exported character nor the exported monster library', async ({ page }) => {
  await page.route(GEMINI, (route) => route.abort())
  await open(page, { [CHARACTERS]: [ana], [LIBRARY]: { schemaVersion: 1, monsters: [SHADOW] } })
  await saveKey(page)
  expect(await page.evaluate((key) => localStorage.getItem(key), AI)).toContain(KEY)
  expect(await page.evaluate(() => localStorage.getItem('familliar:settings') ?? '')).not.toContain(KEY)

  await page.goto('/#/')
  await page.getByRole('button', { name: 'More actions for Ana', exact: true }).click()
  const [character] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export', exact: true }).click()])
  const characterFile = readFileSync((await character.path())!, 'utf8')
  expect(characterFile).toContain('Ana')
  expect(characterFile).not.toContain(KEY)

  await page.goto('/#/dm/bestiary')
  await page.getByRole('checkbox', { name: 'My monsters' }).check()
  const [library] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()])
  const libraryFile = readFileSync((await library.path())!, 'utf8')
  expect(libraryFile).toContain('Shadow Wolf')
  expect(libraryFile).not.toContain(KEY)
})
