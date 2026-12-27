import { expect, test, type Page } from '@playwright/test'

/* D470: help with a failed save, and an NPC's slots in its row. Animal Lord (XMM): Magic Resistance, Legendary Resistance (4/Day). Wolf (XMM) has neither.
   Warlock 5 (XPHB): 2 pact slots of level 3. Wizard 3 (XPHB): 4 first-level and 2 second-level slots. */

const ID = 'enc-saves'
const member = (group: string, monster: string, id: string) => ({ id: group, monster: { name: monster, source: 'XMM' }, oneInitiative: false, members: [{ id, name: monster }] })
const entry = (groupId: string, memberId: string, initiative: number) => ({ kind: 'member', groupId, memberId, initiative, bonus: 0 })
const npc = (id: string, name: string, className: string, level: number, spentSpellSlots: unknown) => ({
  schemaVersion: 73,
  id,
  name,
  classes: [{ className, classSource: 'XPHB', subclass: null, level }],
  abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 10, charisma: 12 } },
  species: { name: 'Elf', source: 'XPHB' },
  currentHp: 10,
  npc: true,
  play: { spentSpellSlots },
})

async function open(page: Page): Promise<void> {
  const encounter = {
    id: ID,
    name: 'Saves',
    createdAt: '2026-12-26T10:00:00.000Z',
    updatedAt: '2026-12-26T10:00:00.000Z',
    party: null,
    players: [],
    groups: [member('g-lord', 'Animal Lord', 'a1'), member('g-wolf', 'Wolf', 'w1')],
    npcs: [
      { id: 'npc-hex', characterId: 'n-hex', name: 'Hex', cr: null },
      { id: 'npc-wiz', characterId: 'n-wiz', name: 'Wiz', cr: null },
    ],
    combat: {
      round: 1,
      turn: 0,
      order: [entry('g-lord', 'a1', 20), entry('g-wolf', 'w1', 15), { kind: 'npc', npcId: 'npc-hex', initiative: 12, bonus: 0 }, { kind: 'npc', npcId: 'npc-wiz', initiative: 11, bonus: 0 }],
      hp: {},
      conditions: {},
      adv: {},
      saveResults: {},
    },
  }
  await page.goto('/')
  await page.evaluate(
    ([characters, encounters]) => {
      localStorage.setItem('familliar:characters', characters)
      localStorage.setItem('familliar:encounters', encounters)
    },
    [
      JSON.stringify([npc('n-hex', 'Hex', 'Warlock', 5, { pact: 1 }), npc('n-wiz', 'Wiz', 'Wizard', 3, { ordinary: { 1: 3 } })]),
      JSON.stringify({ schemaVersion: 3, encounters: [encounter] }),
    ],
  )
  await page.goto(`/#/dm/encounter/${ID}/run`)
}

const row = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true })
const chip = (page: Page, name: string) => row(page, name).getByRole('button', { name: new RegExp(`^Save for ${name}:`) })

/** Forces every d20 until the next call: 0 = 1, 0.95 = 20. */
const force = (page: Page, value: number) => page.evaluate((v) => void (Math.random = () => v), value)

for (const [layout, viewport] of [
  ['desktop', { width: 1366, height: 1000 }],
  ['mobile', { width: 390, height: 844 }],
] as const) {
  test.describe(layout, () => {
    test.use({ viewport })

    test('a failed save offers Magic Resistance and Legendary Resistance; NPC rows show slots', async ({ page }) => {
      await open(page)
      await expect(row(page, 'Hex')).toContainText('Slots used: Pact 3rd 1/2')
      await expect(row(page, 'Wiz')).toContainText('Slots used: 1st 3/4 · 2nd 0/2')

      const roll = async () => {
        const mobile = layout === 'mobile'
        if (mobile) await page.getByRole('button', { name: /^Save: / }).click()
        await page.getByRole('combobox', { name: 'Save', exact: true }).selectOption('dex')
        await page.getByRole('spinbutton', { name: 'DC' }).fill('20')
        await force(page, 0)
        await page.getByRole('button', { name: 'Roll saves' }).click()
        if (mobile) await page.getByRole('button', { name: 'Done' }).click()
      }
      await page.getByRole('checkbox', { name: 'Select Animal Lord' }).check()
      await page.getByRole('checkbox', { name: 'Select Wolf' }).check()
      await roll()
      const second = page.getByRole('button', { name: 'Magic Resistance for Animal Lord: roll the second d20' })
      const legendary = page.getByRole('button', { name: 'Use Legendary Resistance for Animal Lord' })
      await expect(chip(page, 'Wolf')).toContainText('✗')
      await expect(row(page, 'Wolf').locator('.combat__save-options')).toHaveCount(0)
      await expect(legendary).toHaveText('Legendary Resistance (4 left)')
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

      // The second d20 stays low: the roll is used up, the save still failed.
      await second.click()
      await expect(second).toHaveCount(0)
      await expect(chip(page, 'Animal Lord')).toContainText('✗')

      await legendary.click()
      await expect(chip(page, 'Animal Lord')).toContainText('✓')
      await expect(row(page, 'Animal Lord').locator('.combat__use-counts')).toContainText('LR 1/4')
      await expect(legendary).toHaveCount(0)

      // A high second d20 turns the save around without spending a use.
      await roll()
      await force(page, 0.95)
      await second.click()
      await expect(chip(page, 'Animal Lord')).toContainText('✓')
      await expect(row(page, 'Animal Lord').locator('.combat__use-counts')).toContainText('LR 1/4')
    })
  })
}

test.describe('at 360px', () => {
  test.use({ viewport: { width: 360, height: 640 } })

  test('D511: a save with a warning keeps the name in one piece and the card button on the screen', async ({ page }) => {
    await open(page)
    await page.getByRole('checkbox', { name: 'Select Wolf' }).check()
    await page.getByRole('spinbutton', { name: 'Condition rounds' }).fill('10')
    await page.getByRole('combobox', { name: 'Add condition' }).selectOption('Unconscious')
    await page.getByRole('button', { name: /^Save: / }).click()
    await page.getByRole('combobox', { name: 'Save', exact: true }).selectOption('dex')
    await page.getByRole('spinbutton', { name: 'DC' }).fill('20')
    await page.getByRole('button', { name: 'Roll saves' }).click()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(row(page, 'Wolf')).toContainText('auto-fail (Unconscious)')
    const button = (await row(page, 'Wolf').getByRole('button', { name: 'Stat block for Wolf' }).boundingBox())!
    expect(button.x + button.width).toBeLessThanOrEqual(360)
    const condition = (await row(page, 'Wolf').locator('.combat__condition').boundingBox())!
    expect(condition.height).toBeLessThan(32)
    expect(condition.x + condition.width).toBeLessThanOrEqual((await row(page, 'Wolf').locator('.combat__hp').boundingBox())!.x)
    expect((await row(page, 'Wolf').boundingBox())!.height).toBeLessThan(200)
  })
})
