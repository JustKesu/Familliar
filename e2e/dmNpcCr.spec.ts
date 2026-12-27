import { expect, test, type Page } from '@playwright/test'

/* NPC-3 (D439). Mira = Fighter 3 (XPHB), STR 15 DEX 14 CON 13, a held Greatsword: HP 25, AC 12 → defence CR 1/8 (hp 7-35, AC 13);
   2d6 + 2 = 9 × 1 attack, +4 → offence CR 1 (dpr 9-14, atk 3); (0.125 + 1) / 2 → CR 1/2 from the sheet; level 3 counts as CR 1 = 200 XP, the higher one (D475). Wolf (XMM) 50 XP.
   Party 4 × level 2: Low 400, Moderate 600, High 800; without the wolf's 50 XP: CR 1 (level 3), CR 2 (level 4), CR 3 (level 5). */

const CHARACTERS = 'familliar:characters'
const ENCOUNTERS = 'familliar:encounters'
const ID = 'enc-cr'
const TITLE = 
  'Estimate, the higher of two: level 3 counts as CR 1; the sheet gives CR 1/2 (DMG 2014 method: defence CR 1/8, offence CR 1, without spells of level 1+ and other features).'

const mira = {
  schemaVersion: 73,
  id: 'n-mira',
  name: 'Mira',
  classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 3 }],
  abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 } },
  species: { name: 'Elf', source: 'XPHB' },
  inventory: [{ name: 'Greatsword', source: 'XPHB', quantity: 1, equipped: 'held' }],
  npc: true,
}

function encounter(npcs: unknown[] = []) {
  return {
    id: ID,
    name: 'Ambush',
    createdAt: '2026-11-27T10:00:00.000Z',
    updatedAt: '2026-11-27T10:00:00.000Z',
    party: { size: 4, level: 2 },
    players: [],
    groups: [{ id: 'g-wolf', monster: { name: 'Wolf', source: 'XMM' }, oneInitiative: false, members: [{ id: 'w1', name: 'Wolf' }] }],
    npcs,
    combat: null,
  }
}

async function seed(page: Page, enc = encounter(), npc: unknown = mira): Promise<void> {
  await page.goto('/')
  await page.evaluate(
    ([c, cv, e, ev]) => {
      localStorage.setItem(c, cv)
      localStorage.setItem(e, ev)
    },
    [CHARACTERS, JSON.stringify([npc]), ENCOUNTERS, JSON.stringify({ schemaVersion: 3, encounters: [enc] })],
  )
}

const badge = (page: Page) => page.locator('.char-card', { hasText: 'Mira' }).locator('.char-card__badge')

test('NPC-3 a: the NPCs tab card shows the estimate and its tooltip', async ({ page }) => {
  await seed(page)
  await page.goto('/#/dm/npcs')
  await expect(badge(page)).toHaveText('≈ CR 1')
  await expect(badge(page)).toHaveAttribute('title', TITLE)
})

test('NPC-3 b, c: Add NPC prefills the estimate; clearing it leaves the NPC uncounted', async ({ page }) => {
  await seed(page)
  await page.goto(`/#/dm/encounter/${ID}`)
  const total = page.locator('.encounter-difficulty__total')
  await expect(total).toHaveText('50 XP')
  await page.getByRole('combobox', { name: 'Add NPC' }).selectOption('n-mira')
  const cr = page.getByRole('combobox', { name: 'Mira CR' })
  await expect(cr).toHaveValue('1')
  await expect(total).toHaveText('250 XP')
  // D475: the NPC's own XP does not count against its suggested level.
  await expect(page.getByRole('region', { name: 'Mira NPC' })).toContainText('Level that makes this fight: Low 3 · Moderate 4 · High 5')

  await cr.selectOption('')
  await expect(total).toHaveText('50 XP')
  await expect(page.getByText('1 NPC without CR not counted', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).encounters[0].npcs, ENCOUNTERS)
  expect(saved).toMatchObject([{ characterId: 'n-mira', cr: null }])
})

test('NPC-3 d: an NPC stored with no CR keeps it empty', async ({ page }) => {
  await seed(page, encounter([{ id: 'npc-1', characterId: 'n-mira', name: 'Mira', cr: null }]))
  await page.goto(`/#/dm/encounter/${ID}`)
  // The estimate is visible elsewhere, so it has had time to load.
  await page.goto('/#/dm/npcs')
  await expect(badge(page)).toHaveText('≈ CR 1')
  await page.goto(`/#/dm/encounter/${ID}`)
  await expect(page.getByRole('combobox', { name: 'Mira CR' })).toHaveValue('')
  await expect(page.getByText('1 NPC without CR not counted', { exact: true })).toBeVisible()
  await expect(page.locator('.encounter-difficulty__total')).toHaveText('50 XP')
})

test('D519: an attack a subclass gives counts in the estimate', async ({ page }) => {
  /* Bard 6, CON 13, CHA 15: HP 39, AC 12 → defence CR 1/4. Magic Coin 2d12 = 13 at +5 → offence CR 1 and one step up; unarmed alone would be CR 0. */
  await seed(page, encounter(), {
    ...mira,
    classes: [{ className: 'Bard', classSource: 'XPHB', subclass: 'College of Mercantile', level: 6 }],
    abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 14, constitution: 13, intelligence: 10, wisdom: 12, charisma: 15 } },
    inventory: [],
  })
  await page.goto('/#/dm/npcs')
  await expect(badge(page)).toHaveAttribute('title', /the sheet gives CR 1 \(DMG 2014 method: defence CR 1\/4, offence CR 2,/)
})

test('D527: an Eldritch Knight puts a cantrip in place of one attack', async ({ page }) => {
  /* Fighter 7: HP 53, AC 12 → defence CR 1/2. Two Longsword swings are 13 at +5 → offence CR 2; one swing and Booming Blade 6.5 + 11 = 17.5 → CR 3. */
  const knight = (subclass: string) => ({
    ...mira,
    classes: [{ className: 'Fighter', classSource: 'XPHB', subclass, level: 7 }],
    spellChoices: [{ className: 'Fighter', classSource: 'XPHB', spells: [{ name: 'Booming Blade', source: 'TCE' }] }],
    inventory: [{ name: 'Longsword', source: 'XPHB', quantity: 1, equipped: 'held' }],
  })
  await seed(page, encounter(), knight('Champion'))
  await page.goto('/#/dm/npcs')
  await expect(badge(page)).toHaveAttribute('title', /defence CR 1\/2, offence CR 2,/)
  await seed(page, encounter(), knight('Eldritch Knight'))
  await page.goto('/#/dm/npcs')
  await page.reload()
  await expect(badge(page)).toHaveAttribute('title', /defence CR 1\/2, offence CR 3,/)
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('NPC-3 e: the card label stays inside the card at 390px', async ({ page }) => {
    await seed(page)
    await page.goto('/#/dm/npcs')
    await expect(badge(page)).toHaveText('≈ CR 1')
    const card = page.locator('.char-card', { hasText: 'Mira' })
    const [cardBox, badgeBox] = await Promise.all([card.boundingBox(), badge(page).boundingBox()])
    expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width)
    const overflowing = await card.evaluate((element) => [element, ...element.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.className))
    expect(overflowing).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
