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
  creatures: [],
  mainGroupName: null,
  encounterName: null,
  question: null,
  ...fields,
})
const creature = (description: string, bestiaryName: string | null = null, role = 'any') => ({ description, role, bestiaryName })

const ZARA = answer({
  partySize: 4,
  partyLevel: 8,
  length: 'Medium',
  danger: 'Someone will likely drop',
  shape: 'Solo boss',
  type: 'humanoid',
  creatures: [creature('fire mage', 'Mage', 'boss')],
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
  await expect(page.getByLabel('Model')).toHaveValue('gemini-3.5-flash')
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
  expect(seen.prompts[0]).toContain('\nMage | 6\n')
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
  await mockGemini(page, 200, geminiOk(answer({ partySize: 4, partyLevel: 2, length: 'Medium', danger: 'Someone might drop', shape: 'Horde', type: 'beast', environment: 'forest', creatures: [creature('Pyro Dragon Queen', 'Pyro Dragon Queen')] })))
  await open(page, { [AI]: { apiKey: KEY, model: 'gemini-3.5-flash-lite' } })
  await describeAndFill(page, 'a dragon queen and her wolves')
  await expect(page.getByText('Not in the bestiary: Pyro Dragon Queen. Picked by type and environment instead.')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Preferred monsters' })).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: 'Environment' })).toHaveValue('forest')
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 1' })).toBeVisible()
})

/* AI-2a (D450). */

const LITE = { apiKey: KEY, model: 'gemini-3.5-flash-lite' }
const DEFAULT = { apiKey: KEY, model: 'gemini-3.5-flash' }
const CRABS = answer({ shape: 'Horde', creatures: [creature('giant crab'), creature('swarm of mosquitoes', 'Stirge')] })
const chips = (page: Page) => page.getByRole('list', { name: 'Preferred monsters' }).locator('li')

async function creaturesScenario(page: Page): Promise<void> {
  await mockGemini(page, 200, geminiOk(CRABS))
  await open(page, { [AI]: DEFAULT })
  await describeAndFill(page, 'a few giant crabs and mosquitoes')
  await expect(chips(page)).toHaveText([/^Giant Crab/, /^Stirge/])
}

async function layoutScenario(page: Page): Promise<void> {
  await open(page)
  const top = async (box: Promise<{ y: number } | null>) => (await box)!.y
  const players = await top(page.getByRole('spinbutton', { name: 'Players' }).boundingBox())
  expect(await top(describeField(page).boundingBox())).toBeLessThan(players)
  expect(await top(fillButton(page).boundingBox())).toBeLessThan(players)
  expect(await top(page.getByText('Fill sets the form from your description. Check it, then press Generate.').boundingBox())).toBeLessThan(players)
  expect(await top(page.getByText('AI settings', { exact: true }).boundingBox())).toBeGreaterThan(players)
}

test('AI-2a a: creature descriptions and bestiary names resolve to preferred monsters', async ({ page }) => {
  await creaturesScenario(page)
})

test('AI-2a f: Describe the fight is above Players', async ({ page }) => {
  await layoutScenario(page)
})

test.describe('AI-2a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('AI-2a a: creatures resolve and fit 390x844', async ({ page }) => {
    await creaturesScenario(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })

  test('AI-2a f: Describe the fight is above Players', async ({ page }) => {
    await layoutScenario(page)
  })
})

test('AI-2a b: the request carries the form and a null party keeps it, with no Needs you', async ({ page }) => {
  const seen = await mockGemini(page, 200, geminiOk(answer({})))
  await open(page, { [AI]: DEFAULT })
  await page.getByRole('spinbutton', { name: 'Players' }).fill('4')
  await page.getByRole('spinbutton', { name: 'Level' }).fill('5')
  await page.getByRole('combobox', { name: 'Environment' }).selectOption('forest')
  await describeAndFill(page, 'wolves')
  await expect(page.getByRole('heading', { name: 'Preferred monsters' })).toBeVisible()
  expect(seen.prompts[0]).toContain('Current form:\nPlayers: 4\nLevel: 5\nParty sheets picked: 0\nLength: Medium\nDanger: Someone might drop\nShape: Boss + minions\nType: Any\nEnvironment: forest\nMain group name: not set')
  await expect(page.getByRole('spinbutton', { name: 'Players' })).toHaveValue('4')
  await expect(page.getByRole('spinbutton', { name: 'Level' })).toHaveValue('5')
  await expect(page.getByRole('combobox', { name: 'Environment' })).toHaveValue('forest')
  await expect(page.getByText('Needs you')).toHaveCount(0)
})

test('AI-2a c: a limit on the default model retries once with the lite model', async ({ page }) => {
  const models: string[] = []
  await page.route(GEMINI, async (route) => {
    const model = /models\/([^:]+):/.exec(route.request().url())![1]!
    models.push(model)
    const limited = model === 'gemini-3.5-flash'
    await route.fulfill({ status: limited ? 429 : 200, contentType: 'application/json', body: JSON.stringify(limited ? { error: { message: 'quota' } } : geminiOk(CRABS)) })
  })
  await open(page, { [AI]: DEFAULT })
  await describeAndFill(page, 'crabs')
  await expect(page.getByText('Used gemini-3.5-flash-lite (limit of gemini-3.5-flash reached)')).toBeVisible()
  await expect(chips(page)).toHaveText([/^Giant Crab/, /^Stirge/])
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(models).toEqual(['gemini-3.5-flash', 'gemini-3.5-flash-lite'])
})

test('AI-2a d: Show AI answer shows the raw JSON of the last answer', async ({ page }) => {
  await mockGemini(page, 200, geminiOk(CRABS))
  await open(page, { [AI]: LITE })
  await expect(page.getByText('Show AI answer')).toHaveCount(0)
  await describeAndFill(page, 'crabs')
  const raw = page.getByLabel('AI answer', { exact: true })
  await expect(raw).toBeHidden()
  await page.getByText('Show AI answer').click()
  await expect(raw).toBeVisible()
  expect(JSON.parse((await raw.textContent())!)).toEqual(CRABS)
})

test('AI-2a e: Change it sends the change and the last answer, applies it and generates again', async ({ page }) => {
  const harder = answer({ danger: 'Someone will likely drop', creatures: [creature('giant crab'), creature('frog servant', 'Giant Frog', 'minion')] })
  const prompts: string[] = []
  await page.route(GEMINI, async (route) => {
    prompts.push(route.request().postDataJSON().contents[0].parts[0].text)
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(geminiOk(prompts.length === 1 ? CRABS : harder)) })
  })
  await open(page, { [AI]: DEFAULT })
  await page.getByRole('spinbutton', { name: 'Players' }).fill('4')
  await page.getByRole('spinbutton', { name: 'Level' }).fill('3')
  await describeAndFill(page, 'crabs on the beach')
  await expect(chips(page)).toHaveText([/^Giant Crab/, /^Stirge/])
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 1' })).toBeVisible()

  await page.getByRole('textbox', { name: 'What to change' }).fill('harder, add a frog servant')
  await page.getByRole('button', { name: 'Change it' }).click()
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 2' })).toBeVisible()
  expect(prompts).toHaveLength(2)
  expect(prompts[1]).toContain('crabs on the beach')
  expect(prompts[1]).toContain(`Previous answer:\n${JSON.stringify(CRABS)}`)
  expect(prompts[1]).toContain('Shape: Horde')
  expect(prompts[1]).toMatch(/harder, add a frog servant$/)
  await expect(chips(page)).toHaveText([/^Giant Crab/, /^Giant Frog/])
  await expect(page.getByRole('button', { name: 'Someone will likely drop' })).toHaveAttribute('aria-pressed', 'true')
  await expect(proposal(page).getByRole('list', { name: 'Proposed monsters' }).locator('li')).toHaveText([/^Giant (Crab|Frog) × /])
  await expect(page.getByRole('textbox', { name: 'What to change' })).toHaveValue('')
  // One generate per change.
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 3' })).toHaveCount(0)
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

/* D498: bugs found in the generator. */

async function answersInTurn(page: Page, ...answers: unknown[]): Promise<string[]> {
  const prompts: string[] = []
  await page.route(GEMINI, async (route) => {
    prompts.push(route.request().postDataJSON().contents[0].parts[0].text)
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(geminiOk(answers[prompts.length - 1])) })
  })
  return prompts
}

test('D498 a: a mixed group of far apart CRs is built and the named boss gets the name', async ({ page }) => {
  await answersInTurn(page, answer({ partySize: 4, partyLevel: 5, shape: 'Mixed group', creatures: [creature('goblin', 'Goblin Warrior | 1/4', 'minion'), creature('ogre', 'Ogre', 'boss')], mainGroupName: 'Grak' }))
  await open(page, { [AI]: LITE })
  await describeAndFill(page, 'ogre Grak and his goblins')
  await expect(chips(page)).toHaveText([/^Ogre/, /^Goblin Warrior/])
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await expect(proposal(page).getByRole('list', { name: 'Proposed monsters' }).locator('li')).toHaveText([/^Grak \(Ogre\) × 1 · CR /, /^Goblin Warrior × \d · CR /])
})

test('D498 b: a new description drops the name the AI gave the last fight, a typed one stays', async ({ page }) => {
  const wolves = answer({ creatures: [creature('wolf', 'Wolf')] })
  const prompts = await answersInTurn(page, ZARA, wolves, wolves)
  await open(page, { [AI]: LITE })
  const mainName = page.getByRole('textbox', { name: 'Main group name' })
  await describeAndFill(page, 'fire mage Zara')
  await expect(mainName).toHaveValue('Pyromancer Zara')
  await describeAndFill(page, 'a pack of wolves')
  await expect(chips(page)).toHaveText([/^Wolf/])
  await expect(mainName).toHaveValue('')
  expect(prompts[1]).toContain('Main group name: not set')
  await mainName.fill('Fang')
  await describeAndFill(page, 'a big pack of wolves')
  await expect.poll(() => prompts.length).toBe(3)
  await expect(fillButton(page)).toBeEnabled()
  await expect(mainName).toHaveValue('Fang')
})

test('D498 c: a change answered without creatures keeps the picked monsters', async ({ page }) => {
  await answersInTurn(page, ZARA, { danger: 'Party could die' })
  await open(page, { [AI]: LITE })
  await describeAndFill(page, 'fire mage Zara')
  await expect(chips(page)).toHaveText([/^Mage/])
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await page.getByRole('textbox', { name: 'What to change' }).fill('deadlier')
  await page.getByRole('button', { name: 'Change it' }).click()
  await expect(page.getByRole('button', { name: 'Party could die' })).toHaveAttribute('aria-pressed', 'true')
  await expect(chips(page)).toHaveText([/^Mage/])
})
