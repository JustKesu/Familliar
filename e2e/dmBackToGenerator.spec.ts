import { expect, test, type Page } from '@playwright/test'

/* GB-1 (D452). Gemini is always mocked with page.route; an unmocked call would fail the test. */

const AI = 'familliar:ai'
const ENCOUNTERS = 'familliar:encounters'
const SETTINGS = { apiKey: 'SECRET-TEST-KEY-123', model: 'gemini-3.5-flash-lite' }
const GEMINI = /generativelanguage\.googleapis\.com/
const ID = 'enc-beach'
const DESCRIPTION = 'giant crabs in tide pools'

const fill = (fields: Record<string, unknown>) => ({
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
const CRABS = fill({ partySize: 4, partyLevel: 1, shape: 'Horde', environment: 'coastal', creatures: [{ description: 'giant crab', role: 'any', bestiaryName: null }], encounterName: 'Crab beach' })
const FROGS = fill({ creatures: [{ description: 'giant frog', role: 'any', bestiaryName: 'Giant Frog' }] })
const NOTES_1 = 'Tactics: crabs hide in the pools.'
const NOTES_2 = 'Tactics: frogs leap from the reeds.'

const geminiOk = (fields: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(fields) }], role: 'model' }, finishReason: 'STOP' }] })

/** Fill calls answer CRABS, then FROGS; notes calls answer NOTES_1, then NOTES_2. */
async function mockGemini(page: Page) {
  const seen = { fills: [] as string[], notes: [] as string[] }
  await page.route(GEMINI, async (route) => {
    const prompt: string = route.request().postDataJSON().contents[0].parts[0].text
    let body: unknown
    if (prompt.startsWith('You help a Dungeon Master')) {
      seen.notes.push(prompt)
      body = { notes: seen.notes.length === 1 ? NOTES_1 : NOTES_2, groups: [] }
    } else {
      seen.fills.push(prompt)
      body = seen.fills.length === 1 ? CRABS : FROGS
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(geminiOk(body)) })
  })
  return seen
}

async function seed(page: Page, values: Record<string, unknown>): Promise<void> {
  await page.goto('/')
  await page.evaluate((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries(values).map(([key, value]) => [key, JSON.stringify(value)]))
}

const SNAPSHOT = {
  description: DESCRIPTION,
  players: '4',
  level: '1',
  sheets: [],
  length: 'Medium',
  danger: 'Someone might drop',
  shape: 'Horde',
  type: '',
  environment: 'coastal',
  preferred: ['Giant Crab'],
  boss: null,
  mainName: '',
  lastAnswer: CRABS,
}
const crab = { id: 'g-crab', monster: { name: 'Giant Crab', source: 'XMM' }, oneInitiative: false, members: [{ id: 'm-crab', name: 'Giant Crab' }] }
const encounter = (extra: Record<string, unknown> = {}) => ({
  id: ID,
  name: 'Crab beach',
  createdAt: '2026-11-30T10:00:00.000Z',
  updatedAt: '2026-11-30T10:00:00.000Z',
  party: { size: 4, level: 1 },
  players: [],
  partySheets: [],
  groups: [crab],
  npcs: [],
  combat: null,
  notes: NOTES_1,
  generator: SNAPSHOT,
  ...extra,
})

const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), ENCOUNTERS)
const backButton = (page: Page) => page.getByRole('button', { name: 'Back to generator' })
const notesField = (page: Page) => page.getByRole('textbox', { name: 'DM notes' })
const proposal = (page: Page) => page.getByRole('region', { name: 'Proposal' })
const fitsWidth = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)

test('GB-1 a+b: Use this saves the inputs; Back to generator reopens them and replaces the same encounter', async ({ page }) => {
  const gemini = await mockGemini(page)
  await seed(page, { [AI]: SETTINGS })
  await page.goto('/#/dm/generate')
  await page.getByRole('textbox', { name: 'Describe the fight' }).fill(DESCRIPTION)
  await page.getByRole('button', { name: 'Fill from description' }).click()
  await expect(page.getByRole('list', { name: 'Preferred monsters' })).toHaveText(/^Giant Crab/)
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await page.getByRole('button', { name: 'Use this' }).click()
  await expect(page.getByRole('heading', { name: 'Edit encounter' })).toBeVisible()
  await expect(notesField(page)).toHaveValue(NOTES_1)
  await expect(backButton(page)).toBeEnabled()
  const first = await stored(page)
  expect(first.schemaVersion).toBe(9)
  const id: string = first.encounters[0].id
  expect(first.encounters[0].generator).toMatchObject({ description: DESCRIPTION, players: '4', level: '1', shape: 'Horde', environment: 'coastal', preferred: ['Giant Crab'], lastAnswer: CRABS })

  await backButton(page).click()
  await expect(page).toHaveURL(new RegExp(`#/dm/generate/${id}$`))
  await expect(page.getByRole('textbox', { name: 'Describe the fight' })).toHaveValue(DESCRIPTION)
  await expect(page.getByRole('spinbutton', { name: 'Players' })).toHaveValue('4')
  await expect(page.getByRole('spinbutton', { name: 'Level' })).toHaveValue('1')
  await expect(page.getByRole('button', { name: 'Horde' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('list', { name: 'Preferred monsters' })).toHaveText(/^Giant Crab/)
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 1' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Encounter name' })).toHaveCount(0)

  await page.getByRole('textbox', { name: 'What to change' }).fill('frogs instead')
  await page.getByRole('button', { name: 'Change it' }).click()
  await expect(proposal(page).getByRole('heading', { name: 'Proposal 2' })).toBeVisible()
  expect(gemini.fills).toHaveLength(2)
  expect(gemini.fills[1]).toContain(DESCRIPTION)
  expect(gemini.fills[1]).toContain(`Previous answer:\n${JSON.stringify(CRABS)}`)
  await expect(proposal(page).getByRole('list', { name: 'Proposed monsters' }).locator('li')).toHaveText([/^Giant Frog × /])

  await page.getByRole('button', { name: 'Use this' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Replace the monsters of Crab beach?' })
  await expect(dialog).toContainText('DM notes will be rewritten.')
  await dialog.getByRole('button', { name: 'Replace' }).click()
  await expect(page).toHaveURL(new RegExp(`#/dm/encounter/${id}$`))
  await expect(notesField(page)).toHaveValue(NOTES_2)
  expect(gemini.notes).toHaveLength(2)
  expect(gemini.notes[1]).toContain('Giant Frog')
  expect(gemini.notes[1]).not.toContain("The DM's notes so far")
  const after = await stored(page)
  expect(after.encounters).toHaveLength(1)
  expect(after.encounters[0]).toMatchObject({ id, name: 'Crab beach', notes: NOTES_2, generator: { description: DESCRIPTION, lastAnswer: FROGS, preferred: ['Giant Frog'] } })
  expect(after.encounters[0].groups.map((g: { monster: { name: string } }) => g.monster.name)).toEqual(['Giant Frog'])
})

test('GB-1 c: Cancel in the replace dialog changes nothing; Back returns to the encounter', async ({ page }) => {
  await seed(page, { [ENCOUNTERS]: { schemaVersion: 8, encounters: [encounter()] } })
  const before = await stored(page)
  await page.goto(`/#/dm/encounter/${ID}`)
  await backButton(page).click()
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await page.getByRole('button', { name: 'Use this' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Replace the monsters of Crab beach?' })
  await expect(dialog).toContainText('DM notes stay as they are.')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`#/dm/generate/${ID}$`))
  expect(await stored(page)).toEqual(before)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`#/dm/encounter/${ID}$`))
  await expect(page.getByRole('heading', { name: 'Edit encounter' })).toBeVisible()
})

test('GB-1 d: a schema 7 encounter without a snapshot has no Back to generator', async ({ page }) => {
  const { generator: _, ...old } = encounter()
  await seed(page, { [AI]: SETTINGS, [ENCOUNTERS]: { schemaVersion: 7, encounters: [old] } })
  await page.goto(`/#/dm/encounter/${ID}`)
  await expect(page.getByRole('button', { name: 'Write with AI' })).toBeVisible()
  await expect(backButton(page)).toHaveCount(0)
})

test('GB-1 e: a running fight disables Back to generator', async ({ page }) => {
  await seed(page, { [ENCOUNTERS]: { schemaVersion: 8, encounters: [encounter()] } })
  await page.goto(`/#/dm/encounter/${ID}/run`)
  await page.getByRole('button', { name: 'Begin' }).click()
  await expect.poll(async () => (await stored(page)).encounters[0].combat).not.toBeNull()
  await page.goto(`/#/dm/encounter/${ID}`)
  await expect(backButton(page)).toBeDisabled()
  await expect(page.getByText('End the fight first')).toBeVisible()
})

test('GB-1 f: Write with AI sends the stored description and environment', async ({ page }) => {
  const gemini = await mockGemini(page)
  await seed(page, { [AI]: SETTINGS, [ENCOUNTERS]: { schemaVersion: 8, encounters: [encounter({ notes: '' })] } })
  await page.goto(`/#/dm/encounter/${ID}`)
  await page.getByRole('button', { name: 'Write with AI' }).click()
  await expect(notesField(page)).toHaveValue(NOTES_1)
  expect(gemini.notes[0]).toContain(`\nDescription: ${DESCRIPTION}\nEnvironment: coastal\n`)
})

test('BUGS-dm2: notes still being written for the replaced monsters never land in the encounter', async ({ page }) => {
  await seed(page, { [AI]: SETTINGS, [ENCOUNTERS]: { schemaVersion: 8, encounters: [encounter({ notes: '' })] } })
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let calls = 0
  await page.route(GEMINI, async (route) => {
    const first = ++calls === 1
    if (first) await held
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(geminiOk({ notes: first ? NOTES_1 : NOTES_2, groups: [] })) })
  })
  await page.goto(`/#/dm/encounter/${ID}`)
  await page.getByRole('button', { name: 'Write with AI' }).click()
  await expect(page.getByText('AI is writing notes...')).toBeVisible()
  await backButton(page).click()
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await page.getByRole('button', { name: 'Use this' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
  await expect(notesField(page)).toHaveValue(NOTES_2)
  const late = page.waitForResponse(GEMINI)
  release()
  await (await late).finished()
  await page.waitForTimeout(200)
  await expect(notesField(page)).toHaveValue(NOTES_2)
  expect((await stored(page)).encounters[0].notes).toBe(NOTES_2)
  expect(calls).toBe(2)
})

test('D464: replacing the monsters drops the characters that no longer play and keeps typed names', async ({ page }) => {
  const character = (id: string, name: string) => ({
    schemaVersion: 73,
    id,
    name,
    classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 3 }],
    abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 } },
    species: { name: 'Elf', source: 'XPHB' },
  })
  await seed(page, {
    'familliar:characters': [character('c-ana', 'Ana'), character('c-bob', 'Bob')],
    [ENCOUNTERS]: { schemaVersion: 8, encounters: [encounter({ players: ['Ana', 'Guest'], partySheets: ['c-ana'], generator: { ...SNAPSHOT, sheets: ['c-ana'] } })] },
  })
  await page.goto(`/#/dm/encounter/${ID}`)
  await backButton(page).click()
  await page.getByRole('button', { name: 'Remove party sheet Ana' }).click()
  await page.getByRole('combobox', { name: 'Add party sheet' }).selectOption('c-bob')
  await page.getByRole('button', { name: 'Generate', exact: true }).click()
  await page.getByRole('button', { name: 'Use this' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
  await expect(page.getByRole('list', { name: 'Players' }).locator('li')).toHaveText([/^Guest/, /^Bob/])
  expect((await stored(page)).encounters[0]).toMatchObject({ players: ['Guest', 'Bob'], partySheets: ['c-bob'] })
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('GB-1 g: Back to generator is visible and fits 390x844', async ({ page }) => {
    await seed(page, { [AI]: SETTINGS, [ENCOUNTERS]: { schemaVersion: 8, encounters: [encounter()] } })
    await page.goto(`/#/dm/encounter/${ID}`)
    await expect(backButton(page)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Write with AI' })).toBeVisible()
    await fitsWidth(page)
    await backButton(page).click()
    await expect(page.getByRole('textbox', { name: 'Describe the fight' })).toHaveValue(DESCRIPTION)
    await fitsWidth(page)
  })
})
