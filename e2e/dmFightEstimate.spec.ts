import { expect, test, type Page } from '@playwright/test'

/* GEN-1 (D441). 6 Wolves (XMM) vs party 4 x level 2; Ana = Fighter 3 with a Greatsword (same build as Mira in dmNpcCr). */

const CHARACTERS = 'familliar:characters'
const ENCOUNTERS = 'familliar:encounters'
const ID = 'enc-gen1'

const ana = {
  schemaVersion: 73,
  id: 'c-ana',
  name: 'Ana',
  classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 3 }],
  abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 } },
  species: { name: 'Elf', source: 'XPHB' },
  inventory: [{ name: 'Greatsword', source: 'XPHB', quantity: 1, equipped: 'held' }],
}

const encounter = {
  id: ID,
  name: 'Wolves',
  createdAt: '2026-11-28T10:00:00.000Z',
  updatedAt: '2026-11-28T10:00:00.000Z',
  party: { size: 4, level: 2 },
  players: [],
  partySheets: [],
  groups: [
    {
      id: 'g-wolf',
      monster: { name: 'Wolf', source: 'XMM' },
      oneInitiative: false,
      members: Array.from({ length: 6 }, (_, i) => ({ id: `w${i + 1}`, name: `Wolf ${i + 1}` })),
    },
  ],
  npcs: [],
  combat: null,
}

async function seed(page: Page): Promise<void> {
  await page.goto('/')
  await page.evaluate(
    ([c, cv, e, ev]) => {
      localStorage.setItem(c, cv)
      localStorage.setItem(e, ev)
    },
    [CHARACTERS, JSON.stringify([ana]), ENCOUNTERS, JSON.stringify({ schemaVersion: 4, encounters: [encounter] })],
  )
  await page.goto(`/#/dm/encounter/${ID}`)
}

const line = (page: Page) => page.locator('.encounter-estimate__line')
const details = (page: Page) => page.locator('.encounter-estimate__details')
const ESTIMATE = /^~\d+ rounds? \((Short|Medium|Long)\) · (Party could die|Someone will likely drop|Someone might drop|Nobody should drop)$/

test('GEN-1 a-c: estimate line, a party sheet adds the player and changes it, a deleted sheet shows the note', async ({ page }) => {
  await seed(page)
  await expect(line(page)).toHaveText(ESTIMATE)
  await expect(details(page)).toHaveText(/^Party DPR [\d.]+ · Enemy HP \d+ · Enemy damage \d+$/)
  const before = await details(page).textContent()

  await page.getByRole('combobox', { name: 'Add party sheet' }).selectOption('c-ana')
  await expect(page.getByRole('list', { name: 'Players' })).toContainText('Ana')
  await expect(page.getByRole('list', { name: 'Party sheets' })).toContainText('Ana')
  await expect(details(page)).not.toHaveText(before!)
  await expect(line(page)).toHaveText(ESTIMATE)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), ENCOUNTERS)
  expect(saved.schemaVersion).toBe(9)
  expect(saved.encounters[0]).toMatchObject({ partySheets: ['c-ana'], players: ['Ana'] })

  await page.evaluate((key) => localStorage.setItem(key, '[]'), CHARACTERS)
  await page.goto('/')
  await page.goto(`/#/dm/encounter/${ID}`)
  await expect(page.locator('.encounter-estimate .encounter-difficulty__note')).toHaveText('1 party sheet deleted, ignored')
  await expect(page.getByRole('list', { name: 'Party sheets' })).toContainText('Deleted sheet')
  await expect(details(page)).toHaveText(before!)
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('GEN-1 d: the same estimate is visible at 390x844', async ({ page }) => {
    await seed(page)
    await expect(line(page)).toHaveText(ESTIMATE)
    await expect(line(page)).toBeInViewport()
    await expect(details(page)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})

/* D476. Wizard 7 (INT 15): Fire Bolt 2d10 = 11 at +5, Fireball DC 13, eleven slots, HP 37. Without a prepared Fireball only the cantrip counts. */
test('D476: the leveled spells of an NPC make the fight more dangerous', async ({ page }) => {
  const mage = (id: string, spells: string[]) => ({
    schemaVersion: 73,
    id,
    name: id,
    classes: [{ className: 'Wizard', classSource: 'XPHB', subclass: null, level: 7 }],
    abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 12, charisma: 10 } },
    species: { name: 'Elf', source: 'XPHB' },
    spellChoices: [{ className: 'Wizard', classSource: 'XPHB', spells: spells.map((name) => ({ name, source: 'XPHB' })) }],
    npc: true,
  })
  const openWith = async (id: string) => {
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [ENCOUNTERS, JSON.stringify({ schemaVersion: 4, encounters: [{ ...encounter, groups: [], npcs: [{ id: 'npc-1', characterId: id, name: id, cr: '4' }] }] })],
    )
    await page.goto('/#/dm')
    // Without the wait the two hash changes can merge into none and the old fight stays on screen.
    await expect(line(page)).toHaveCount(0)
    await page.goto(`/#/dm/encounter/${ID}`)
  }
  // The line shows before the NPC's sheet has loaded, without its damage.
  const shown = async () => Number(/Enemy damage (\d+)$/.exec((await details(page).textContent()) ?? '')?.[1] ?? 0)
  await page.goto('/')
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [CHARACTERS, JSON.stringify([mage('plain', ['Fire Bolt']), mage('burning', ['Fire Bolt', 'Fireball'])])])
  await openWith('plain')
  await expect.poll(shown).toBeGreaterThan(0)
  const plain = await shown()
  await openWith('burning')
  await expect.poll(shown).toBeGreaterThan(3 * plain)
})
