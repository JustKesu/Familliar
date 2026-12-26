import { expect, test, type Page } from '@playwright/test'
import { createFighter, expectStep, next, wizardNav } from './wizard.ts'

/* D493: what another tab saves is shown here and never silently overwritten; a refused save is seen. */
const CHARACTERS = 'familliar:characters'
const ENCOUNTERS = 'familliar:encounters'

type Stored = Record<string, unknown> & { id: string; name: string; currentHp?: number; notes?: string }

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

const AMBUSH = {
  id: 'enc',
  name: 'Ambush',
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-26T10:00:00.000Z',
  party: { size: 4, level: 2 },
  players: ['Ana'],
  partySheets: [],
  notes: 'Old notes',
  groups: [{ id: 'g-wolf', monster: { name: 'Wolf', source: 'XMM' }, oneInitiative: false, members: [{ id: 'w1', name: 'Wolf' }] }],
  npcs: [{ id: 'npc-mira', characterId: 'n-mira', name: 'Mira', cr: '1' }],
  combat: null as unknown,
}

const FIGHT = {
  round: 1,
  turn: 0,
  order: [
    { kind: 'npc', npcId: 'npc-mira', initiative: 15, bonus: 2 },
    { kind: 'member', groupId: 'g-wolf', memberId: 'w1', initiative: 10, bonus: 2 },
  ],
  hp: {},
  conditions: {},
  adv: {},
  saveResults: {},
}

/** The other tab only needs the same origin; it writes the way the app would. */
async function otherTab(page: Page): Promise<Page> {
  const other = await page.context().newPage()
  await other.goto('/#/')
  return other
}

const patchCharacter = (other: Page, change: Record<string, unknown>) =>
  other.evaluate(
    ([key, patch]) => {
      const [first, ...rest] = JSON.parse(localStorage.getItem(key as string)!) as object[]
      localStorage.setItem(key as string, JSON.stringify([{ ...first, ...(patch as object) }, ...rest]))
    },
    [CHARACTERS, change] as const,
  )
const patchEncounter = (other: Page, change: Record<string, unknown>) =>
  other.evaluate(
    ([key, patch]) => {
      const stored = JSON.parse(localStorage.getItem(key as string)!) as { encounters: object[] }
      localStorage.setItem(key as string, JSON.stringify({ ...stored, encounters: [{ ...stored.encounters[0], ...(patch as object) }] }))
    },
    [ENCOUNTERS, change] as const,
  )
const storedCharacter = (page: Page) => page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as Stored[])[0]!, CHARACTERS)
const storedEncounter = (page: Page) => page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as { encounters: Record<string, unknown>[] }).encounters[0]!, ENCOUNTERS)

async function seed(page: Page, encounter: object = AMBUSH): Promise<void> {
  await page.goto('/')
  await page.evaluate(
    ([c, cv, e, ev]) => {
      localStorage.setItem(c, cv)
      localStorage.setItem(e, ev)
    },
    [CHARACTERS, JSON.stringify([MIRA]), ENCOUNTERS, JSON.stringify({ schemaVersion: 9, encounters: [encounter] })],
  )
  // A hash change alone would keep the list read before the seed.
  await page.reload()
}

/** Every write of `key` is refused as on a full storage. */
const refuseWrites = (page: Page, key: string) =>
  page.evaluate((refused) => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name === refused) throw new DOMException('full', 'QuotaExceededError')
      write.call(this, name, value)
    }
  }, key)

const row = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true })

async function damageBoth(page: Page): Promise<void> {
  await page.getByRole('checkbox', { name: 'Select Mira' }).check()
  await page.getByRole('checkbox', { name: 'Select Wolf' }).check()
  await page.getByRole('spinbutton', { name: 'Amount' }).fill('5')
  await page.getByRole('button', { name: 'Damage' }).click()
}

const openNotes = (page: Page) => page.locator('.sheet__text-section summary').filter({ hasText: /^Notes$/ }).click()

test('D493 a: notes and hit points saved in another tab show on the open sheet and typing here keeps them', async ({ page }) => {
  await seed(page)
  await page.goto('/#/character/n-mira')
  await page.getByRole('tab', { name: 'Notes' }).click()
  await openNotes(page)
  const notes = page.getByRole('textbox', { name: 'Notes', exact: true })
  const other = await otherTab(page)
  await patchCharacter(other, { notes: 'From the other tab.', currentHp: 9 })
  await expect(notes).toHaveValue('From the other tab.')
  await expect(page.locator('.sheet__hit-points-value').first()).toContainText('9')
  await notes.press('Control+End')
  await notes.pressSequentially(' And here.')
  await expect.poll(async () => (await storedCharacter(page)).notes).toBe('From the other tab. And here.')
  expect((await storedCharacter(page)).currentHp).toBe(9)
})

test('D493 b: Edit keeps hit points from another tab, and asks before it replaces a changed build', async ({ page }) => {
  await createFighter(page, { name: 'Tabby', level: 1, species: 'Dwarf|XPHB', background: { radio: 'Farmer (XPHB)', plusTwo: 'strength', plusOne: 'constitution' } })
  const other = await otherTab(page)
  const save = wizardNav(page).getByRole('button', { name: 'Save changes' })
  const editTo = async (name: string) => {
    await page.getByRole('button', { name: 'Edit character' }).click()
    await expectStep(page, 'Class and level')
    await page.getByLabel('Character name').fill(name)
    while (!(await save.isVisible())) await next(page)
  }

  await editTo('Tabby One')
  await patchCharacter(other, { currentHp: 2, notes: 'Kept' })
  await save.click()
  await expect(page).toHaveURL(/#\/character\/[^/]+$/)
  expect(await storedCharacter(page)).toMatchObject({ name: 'Tabby One', currentHp: 2, notes: 'Kept' })

  await editTo('Tabby Two')
  await patchCharacter(other, { name: 'Renamed elsewhere' })
  await save.click()
  await expect(page.getByText('This character was changed in another tab while you were here.')).toBeVisible()
  expect((await storedCharacter(page)).name).toBe('Renamed elsewhere')
  await save.click()
  await expect(page).toHaveURL(/#\/character\/[^/]+$/)
  expect((await storedCharacter(page)).name).toBe('Tabby Two')
})

test('D493 c: a fight counts from hit points and turns saved in another tab', async ({ page }) => {
  await seed(page, { ...AMBUSH, combat: FIGHT })
  await page.goto('/#/dm/encounter/enc/run')
  await expect(row(page, 'Mira').locator('.combat__hp-text')).toHaveText('20 / 25')
  const other = await otherTab(page)
  await patchCharacter(other, { currentHp: 10 })
  await patchEncounter(other, { combat: { ...FIGHT, round: 3, hp: { w1: 8 } } })
  await expect(row(page, 'Mira').locator('.combat__hp-text')).toHaveText('10 / 25')
  await expect(page.locator('.combat__round-value')).toHaveText('3')
  await damageBoth(page)
  await expect(row(page, 'Mira').locator('.combat__hp-text')).toHaveText('5 / 25')
  await expect(row(page, 'Wolf').locator('.combat__hp-text')).toHaveText('3 / 11')
  expect(await storedEncounter(page)).toMatchObject({ combat: { round: 3, hp: { w1: 3 } } })
})

test('D493 d: damage an NPC could not take on a full storage leaves the fight as it was and says so', async ({ page }) => {
  await seed(page, { ...AMBUSH, combat: FIGHT })
  await page.goto('/#/dm/encounter/enc/run')
  await expect(row(page, 'Mira').locator('.combat__hp-text')).toHaveText('20 / 25')
  await refuseWrites(page, CHARACTERS)
  await damageBoth(page)
  await expect(page.getByRole('alert')).toContainText('Local storage is full')
  await expect(row(page, 'Mira').locator('.combat__hp-text')).toHaveText('20 / 25')
  await expect(row(page, 'Wolf').locator('.combat__hp-text')).toHaveText('11 / 11')
})

test('D493 e: the encounter setup asks before it replaces a setup saved in another tab', async ({ page }) => {
  await seed(page)
  await page.goto('/#/dm/encounter/enc')
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Mine')
  const other = await otherTab(page)
  await patchEncounter(other, { notes: 'New notes' })
  const save = page.getByRole('button', { name: 'Save', exact: true })
  await save.click()
  await expect(page.getByRole('alert')).toContainText('This encounter was changed in another tab')
  expect(await storedEncounter(page)).toMatchObject({ name: 'Ambush', notes: 'New notes' })
  await save.click()
  await expect(page.locator('.encounters__name')).toHaveText('Mine')
  expect(await storedEncounter(page)).toMatchObject({ name: 'Mine', notes: 'Old notes' })
})

test('D493 f: encounters saved by a newer version are not offered for clearing', async ({ page }) => {
  await page.goto('/')
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ schemaVersion: 999, encounters: [{ id: 'x' }] })), ENCOUNTERS)
  await page.goto('/#/dm')
  await expect(page.getByRole('alert')).toContainText('Reload the page to open them.')
  await expect(page.getByRole('button', { name: 'Clear encounter data' })).toHaveCount(0)
})

test.describe('at 390px', () => {
  // Short enough that the Notes page scrolls.
  test.use({ viewport: { width: 390, height: 480 } })

  test('D493 g: a refused save is visible from the bottom of the sheet', async ({ page }) => {
    await seed(page)
    await page.goto('/#/character/n-mira')
    await page.getByRole('tab', { name: 'More' }).click()
    await page.getByRole('button', { name: 'Notes', exact: true }).or(page.getByRole('tab', { name: 'Notes', exact: true })).first().click()
    await openNotes(page)
    await refuseWrites(page, CHARACTERS)
    const notes = page.getByRole('textbox', { name: 'Notes', exact: true })
    await notes.fill('Long\n'.repeat(60))
    await notes.blur()
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await expect(page.locator('.sheet-view > .error')).toContainText('Local storage is full')
    await expect(page.locator('.sheet-view > .error')).toBeInViewport({ ratio: 1 })
  })
})
