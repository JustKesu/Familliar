import { expect, test, type Page } from '@playwright/test'

/* AI-2b (D451). Gemini is always mocked with page.route; an unmocked call would fail the test.
   Giant Crab (XMM): CR 1/8, AC 15, HP 13, Speed 30 ft., swim 30 ft., trait Amphibious, action Claw. */

const AI = 'familliar:ai'
const ENCOUNTERS = 'familliar:encounters'
const SETTINGS = { apiKey: 'SECRET-TEST-KEY-123', model: 'gemini-3.5-flash-lite' }
const GEMINI = /generativelanguage\.googleapis\.com/
const ID = 'enc-beach'

const TIDE = { name: 'Tide pools', text: 'Advantage on Stealth checks in the pools; swims 10 ft unseen.' }
const SAND = { name: 'Soft sand', text: 'The wet sand is difficult terrain for everyone but the crab.' }
const NOTES = 'Tactics: hide in the tide pools.\nEnemies: hungry and cowardly.\nRemember:\n- Amphibious'

const notesAnswer = (traits: unknown[] = [TIDE], notes = NOTES) => ({ notes, groups: [{ group: 1, traits }] })
const geminiOk = (fields: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(fields) }], role: 'model' }, finishReason: 'STOP' }] })
const fillAnswer = {
  partySize: 4,
  partyLevel: 1,
  length: null,
  danger: null,
  shape: 'Horde',
  type: null,
  environment: 'coastal',
  creatures: [{ description: 'giant crab', role: 'any', bestiaryName: null }],
  mainGroupName: null,
  encounterName: 'Crab beach',
  question: null,
}

const crab = (aiTraits?: unknown[]) => ({ id: 'g-crab', monster: { name: 'Giant Crab', source: 'XMM' }, oneInitiative: false, members: [{ id: 'm-crab', name: 'Giant Crab' }], ...(aiTraits ? { aiTraits } : {}) })
const encounter = (extra: Record<string, unknown> = {}) => ({
  id: ID,
  name: 'Beach',
  createdAt: '2026-11-30T10:00:00.000Z',
  updatedAt: '2026-11-30T10:00:00.000Z',
  party: { size: 4, level: 1 },
  players: [],
  partySheets: [],
  groups: [crab()],
  npcs: [],
  combat: null,
  notes: '',
  ...extra,
})

/** Notes calls wait for `release`; the form fill call answers at once. */
async function mockGemini(page: Page, notes: unknown, status = 200) {
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  const prompts: string[] = []
  await page.route(GEMINI, async (route) => {
    const prompt: string = route.request().postDataJSON().contents[0].parts[0].text
    const isNotes = prompt.startsWith('You help a Dungeon Master')
    if (isNotes) {
      prompts.push(prompt)
      await gate
    }
    const ok = !isNotes || status === 200
    await route.fulfill({ status: ok ? 200 : status, contentType: 'application/json', body: JSON.stringify(ok ? geminiOk(isNotes ? notes : fillAnswer) : notes) })
  })
  return { prompts, release: () => release() }
}

async function seed(page: Page, values: Record<string, unknown>): Promise<void> {
  await page.goto('/')
  await page.evaluate((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries(values).map(([key, value]) => [key, JSON.stringify(value)]))
}

const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), ENCOUNTERS)
const notesField = (page: Page) => page.getByRole('textbox', { name: 'DM notes' })
const writing = (page: Page) => page.getByText('AI is writing notes...')
const writeButton = (page: Page) => page.getByRole('button', { name: 'Write with AI' })
const crabCard = (page: Page) => page.getByRole('region', { name: 'Giant Crab group' })
const traitRows = (page: Page) => page.getByRole('list', { name: 'Giant Crab AI traits' }).locator('li')
const fitsWidth = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)

/** D451 F: the field gap under "Show AI answer" and under the proposal buttons. */
async function generateAndUse(page: Page): Promise<void> {
  await seed(page, { [AI]: SETTINGS })
  await page.goto('/#/dm/generate')
  await page.getByRole('textbox', { name: 'Describe the fight' }).fill('giant crabs in tide pools')
  await page.getByRole('button', { name: 'Fill from description' }).click()
  await expect(page.getByRole('list', { name: 'Preferred monsters' })).toHaveText(/^Giant Crab/)
  const answer = (await page.locator('.encounter-generator__answer').boundingBox())!
  const players = (await page.getByText('Players', { exact: true }).boundingBox())!
  expect(players.y - (answer.y + answer.height)).toBeGreaterThanOrEqual(8)

  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  const use = page.getByRole('button', { name: 'Use this' })
  const button = (await use.boundingBox())!
  const change = (await page.getByText('What to change').boundingBox())!
  expect(change.y - (button.y + button.height)).toBeGreaterThanOrEqual(8)
  await use.click()
  await expect(page.getByRole('heading', { name: 'Edit encounter' })).toBeVisible()
}

test('AI-2b a: Use this writes DM notes and an AI trait, and a reload keeps both', async ({ page }) => {
  const gemini = await mockGemini(page, notesAnswer())
  await generateAndUse(page)
  await expect(writing(page)).toBeVisible()
  await expect(notesField(page)).not.toBeEditable()
  await expect(writeButton(page)).toBeDisabled()
  gemini.release()
  await expect(notesField(page)).toHaveValue(NOTES)
  await expect(writing(page)).toHaveCount(0)
  await expect(traitRows(page)).toHaveCount(1)
  await expect(traitRows(page)).toContainText('Tide pools. Advantage on Stealth checks')
  await expect(traitRows(page).locator('.bestiary__badge')).toHaveText('AI')

  expect(gemini.prompts).toHaveLength(1)
  expect(gemini.prompts[0]).toContain('\nDescription: giant crabs in tide pools\nEnvironment: coastal\nParty: 4 player characters of level 1\n')
  expect(gemini.prompts[0]).toMatch(/\n1\. Giant Crab x\d+ \| base Giant Crab \| CR [\d/]+ \| AC \d+ \| HP \d+ \| Speed 30 ft\., swim 30 ft\. \| Traits: Amphibious \| Actions: Claw$/)

  // The merged answer is already saved, so Back needs no discard.
  await page.reload()
  await expect(notesField(page)).toHaveValue(NOTES)
  await expect(traitRows(page)).toContainText('Tide pools')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
})

test('AI-2b a: the answer is saved after prep is left', async ({ page }) => {
  const gemini = await mockGemini(page, notesAnswer())
  await generateAndUse(page)
  await expect(writing(page)).toBeVisible()
  const id = (await stored(page)).encounters[0].id
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.locator('.encounters__item')).toContainText('Crab beach')
  gemini.release()
  await expect.poll(async () => (await stored(page)).encounters[0].notes).toBe(NOTES)
  await page.goto(`/#/dm/encounter/${id}`)
  await expect(notesField(page)).toHaveValue(NOTES)
  await expect(traitRows(page)).toHaveCount(1)
})

test('AI-2b: a failed call shows the API text and the encounter stays usable', async ({ page }) => {
  const gemini = await mockGemini(page, { error: { message: 'The model is overloaded.' } }, 503)
  await generateAndUse(page)
  gemini.release()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Google AI returned an error. Try again later.')
  await expect(alert).toContainText('The model is overloaded.')
  await expect(notesField(page)).toBeEditable()
  await expect(writeButton(page)).toBeEnabled()
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page).toHaveURL(/\/run$/)
})

async function combatScenario(page: Page): Promise<void> {
  await seed(page, { [ENCOUNTERS]: { schemaVersion: 7, encounters: [encounter({ groups: [crab([TIDE])], notes: NOTES })] } })
  await page.goto(`/#/dm/encounter/${ID}/run`)
  await page.getByRole('button', { name: 'Begin' }).click()
  const notes = page.locator('details.combat__notes')
  await expect(notes).not.toHaveAttribute('open', /.*/)
  await expect(notes.getByText('hide in the tide pools')).toBeHidden()
  await notes.getByText('DM notes').click()
  await expect(notes.getByText('hide in the tide pools')).toBeVisible()
  await page.getByRole('button', { name: 'Stat block for Giant Crab' }).click()
  const traits = page.getByRole('article', { name: 'Giant Crab stat block' }).getByRole('region', { name: 'Traits' }).getByRole('listitem')
  await expect(traits).toHaveText([/^Amphibious\./, /^Tide pools\. AI Advantage on Stealth checks/])
  await expect(traits.last().locator('.bestiary__badge')).toHaveText('AI')
  await fitsWidth(page)
}

async function handMadeScenario(page: Page): Promise<void> {
  const gemini = await mockGemini(page, notesAnswer([TIDE], 'AI plan.'))
  gemini.release()
  await seed(page, { [ENCOUNTERS]: { schemaVersion: 7, encounters: [encounter()] } })
  await page.goto(`/#/dm/encounter/${ID}`)
  await expect(notesField(page)).toBeVisible()
  await expect(writeButton(page)).toHaveCount(0)
  await notesField(page).fill('High tide, slippery rocks.')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.goto(`/#/dm/encounter/${ID}`)
  await page.reload()
  await expect(notesField(page)).toHaveValue('High tide, slippery rocks.')

  await seed(page, { [AI]: SETTINGS })
  await page.goto(`/#/dm/encounter/${ID}`)
  await writeButton(page).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Keep notes' }).click()
  expect(gemini.prompts).toHaveLength(0)
  await writeButton(page).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
  await expect(notesField(page)).toHaveValue('AI plan.')
  await expect(traitRows(page)).toContainText('Tide pools')
  expect(gemini.prompts[0]).toContain("The DM's notes so far:\nHigh tide, slippery rocks.")
  await fitsWidth(page)
}

test('AI-2b b: combat shows DM notes collapsed and the stat block shows the AI trait', async ({ page }) => {
  await combatScenario(page)
})

test('AI-2b b: combat without notes has no DM notes', async ({ page }) => {
  await seed(page, { [ENCOUNTERS]: { schemaVersion: 7, encounters: [encounter()] } })
  await page.goto(`/#/dm/encounter/${ID}/run`)
  await page.getByRole('button', { name: 'Begin' }).click()
  await expect(page.getByRole('button', { name: 'Stat block for Giant Crab' })).toBeVisible()
  await expect(page.getByText('DM notes')).toHaveCount(0)
})

test('AI-2b d: a hand-made encounter keeps typed notes and Write with AI fills them', async ({ page }) => {
  await handMadeScenario(page)
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('AI-2b b: combat notes and the AI trait fit 390x844', async ({ page }) => {
    await combatScenario(page)
  })

  test('AI-2b d: hand-made notes and Write with AI fit 390x844', async ({ page }) => {
    await handMadeScenario(page)
  })

  test('AI-2b: the generator gaps and the prep notes fit 390x844', async ({ page }) => {
    const gemini = await mockGemini(page, notesAnswer())
    gemini.release()
    await generateAndUse(page)
    await expect(traitRows(page)).toHaveCount(1)
    await fitsWidth(page)
  })
})

test('AI-2b c: traits with dice or a DC are dropped with a note; a new encounter is saved first', async ({ page }) => {
  const bad = [
    { name: 'Boiling surf', text: 'The surf deals 2d6 damage.' },
    { name: 'Slick rock', text: 'Creatures must pass DC 13 or fall.' },
    SAND,
  ]
  const gemini = await mockGemini(page, notesAnswer(bad))
  gemini.release()
  await seed(page, { [AI]: SETTINGS })
  await page.goto('/#/dm')
  await page.getByRole('button', { name: 'New encounter' }).click()
  await page.getByRole('searchbox', { name: 'Search monsters' }).fill('giant crab')
  await page.getByRole('button', { name: 'Add Giant Crab', exact: true }).click()
  await writeButton(page).click()
  await expect(page).toHaveURL(/#\/dm\/encounter\/(?!new)[^/]+$/)
  await expect(page.getByText('2 AI traits dropped for breaking the trait rules.')).toBeVisible()
  await expect(traitRows(page)).toHaveCount(1)
  await expect(traitRows(page)).toContainText('Soft sand')
  await expect(crabCard(page)).not.toContainText('Boiling surf')
  expect((await stored(page)).encounters[0].groups[0].aiTraits).toEqual([SAND])
})

test('AI-2b e: an AI trait can be removed', async ({ page }) => {
  await seed(page, { [ENCOUNTERS]: { schemaVersion: 7, encounters: [encounter({ groups: [crab([TIDE, SAND])] })] } })
  await page.goto(`/#/dm/encounter/${ID}`)
  await expect(traitRows(page)).toHaveCount(2)
  await page.getByRole('button', { name: 'Remove AI trait Tide pools' }).click()
  await expect(traitRows(page)).toHaveText([/^Soft sand\./])
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.goto(`/#/dm/encounter/${ID}`)
  await page.reload()
  await expect(traitRows(page)).toHaveText([/^Soft sand\./])
  expect((await stored(page)).encounters[0].groups[0].aiTraits).toEqual([SAND])
})

test('AI-2b f: a schema 6 encounter loads unchanged', async ({ page }) => {
  const { notes: _, ...old } = encounter()
  await seed(page, { [ENCOUNTERS]: { schemaVersion: 6, encounters: [old] } })
  await page.goto(`/#/dm/encounter/${ID}`)
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Beach')
  await expect(page.getByRole('spinbutton', { name: 'Players' })).toHaveValue('4')
  await expect(page.getByLabel('Giant Crab count')).toHaveText('1')
  await expect(notesField(page)).toHaveValue('')
  await expect(page.getByRole('list', { name: 'Giant Crab AI traits' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('.encounters__item')).toContainText('Beach')
  const saved = await stored(page)
  expect(saved.schemaVersion).toBe(8)
  expect(saved.encounters[0]).toEqual({ ...old, notes: '', updatedAt: expect.any(String) })
})
