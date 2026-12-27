import { expect, test, type Page } from '@playwright/test'

/* D517: an NPC in a fight has the save advantages, condition immunities and death saves of its sheet. Seeds at character schema 73, encounters 3.
   Phantom 9 holds two soul trinkets (Life Essence); Barbarian 2 has Danger Sense; Elf has Fey Ancestry; Druid 10 of the Land has Nature's Ward (immune to Poisoned). */

const ID = 'enc-effects'
const npc = (id: string, name: string, className: string, level: number, extra: Record<string, unknown> = {}) => ({
  schemaVersion: 73,
  id,
  name,
  classes: [{ className, classSource: 'XPHB', subclass: null, level }],
  abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 8, wisdom: 10, charisma: 12 } },
  species: { name: 'Human', source: 'XPHB' },
  speciesSize: 'M',
  currentHp: 40,
  npc: true,
  ...extra,
})

const NPCS = [
  npc('n-ghost', 'Ghost', 'Rogue', 9, {
    classes: [{ className: 'Rogue', classSource: 'XPHB', subclass: 'Phantom', level: 9 }],
    play: { concentratingOn: { name: 'Bless', source: 'XPHB' } },
  }),
  npc('n-barb', 'Barb', 'Barbarian', 2, { currentHp: 20 }),
  npc('n-elf', 'Elf', 'Fighter', 3, { species: { name: 'Elf', source: 'XPHB' }, currentHp: 20 }),
  npc('n-dru', 'Dru', 'Druid', 10, { classes: [{ className: 'Druid', classSource: 'XPHB', subclass: 'Circle of the Land', level: 10 }] }),
  npc('n-mail', 'Mail', 'Fighter', 3, { currentHp: 20, inventory: [{ name: 'Red Dragon Scale Mail', source: 'XDMG', quantity: 1, attuned: true, equipped: 'worn' }] }),
  npc('n-cloak', 'Cloak', 'Fighter', 3, { currentHp: 20, inventory: [{ name: 'Cloak of Displacement', source: 'XDMG', quantity: 1, attuned: true }] }),
  npc('n-low', 'Low', 'Fighter', 3, { currentHp: 0 }),
]

async function open(page: Page): Promise<void> {
  const encounter = {
    id: ID,
    name: 'Effects',
    createdAt: '2026-12-27T10:00:00.000Z',
    updatedAt: '2026-12-27T10:00:00.000Z',
    party: null,
    players: [],
    groups: [],
    npcs: NPCS.map(({ id, name }) => ({ id: `e-${id}`, characterId: id, name, cr: null })),
    combat: {
      round: 1,
      turn: 0,
      order: NPCS.map(({ id }, index) => ({ kind: 'npc', npcId: `e-${id}`, initiative: 20 - index, bonus: 0 })),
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
    [JSON.stringify(NPCS), JSON.stringify({ schemaVersion: 3, encounters: [encounter] })],
  )
  await page.goto(`/#/dm/encounter/${ID}/run`)
}

const row = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true })
const chip = (page: Page, name: string) => row(page, name).getByRole('button', { name: new RegExp(`^Save for ${name}:`) })
const pick = (page: Page, name: string) => page.getByRole('checkbox', { name: `Select ${name}` })

/** The d20s of the next rolls in order; the last one repeats. */
const dice = (page: Page, ...faces: number[]) =>
  page.evaluate((list) => void (Math.random = () => ((list.length > 1 ? list.shift()! : list[0]) - 0.5) / 20), faces)

for (const width of [1366, 390, 360]) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 844 } })
    const mobile = width < 760

    const rollSave = async (page: Page, ability: string, ...faces: number[]) => {
      if (mobile) await page.getByRole('button', { name: /^Save: / }).click()
      await page.getByRole('combobox', { name: 'Save', exact: true }).selectOption(ability)
      await page.getByRole('spinbutton', { name: 'DC' }).fill('15')
      await dice(page, ...faces)
      await page.getByRole('button', { name: 'Roll saves' }).click()
      if (mobile) await page.getByRole('button', { name: 'Done' }).click()
    }
    const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    test('save advantages of the sheet reach the rolls', async ({ page }) => {
      await open(page)
      // Life Essence: Constitution saves roll two d20.
      await pick(page, 'Ghost').check()
      await rollSave(page, 'con', 2, 19)
      await expect(chip(page, 'Ghost')).toContainText('✓')
      await expect(row(page, 'Ghost')).toContainText('Advantage on Constitution saves (Life Essence)')
      await pick(page, 'Ghost').uncheck()

      // Danger Sense, then cancelled by Restrained: one d20 and no warning of Disadvantage.
      await pick(page, 'Barb').check()
      await rollSave(page, 'dex', 2, 19)
      await expect(chip(page, 'Barb')).toContainText('✓')
      await page.getByRole('combobox', { name: 'Add condition' }).selectOption('Restrained')
      await rollSave(page, 'dex', 2, 19)
      await expect(chip(page, 'Barb')).toContainText('✗')
      await expect(row(page, 'Barb')).toContainText('(Danger Sense), cancelled by Restrained')
      await expect(row(page, 'Barb')).not.toContainText('disadvantage')
      await pick(page, 'Barb').uncheck()

      // Fey Ancestry covers only Charmed, so the DM decides.
      await pick(page, 'Elf').check()
      await rollSave(page, 'wis', 2, 19)
      const second = page.getByRole('button', { name: 'Advantage applies for Elf: roll the second d20' })
      await expect(row(page, 'Elf')).toContainText('Advantage on saves to avoid or end Charmed (Fey Ancestry)')
      await fits(page)
      const box = (await second.boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      await second.click()
      await expect(chip(page, 'Elf')).toContainText('✓')
      await expect(second).toHaveCount(0)
      await pick(page, 'Elf').uncheck()

      // Magic armour that helps only against dragon breath: the DM decides too (D518).
      await pick(page, 'Mail').check()
      await rollSave(page, 'dex', 2, 19)
      await expect(row(page, 'Mail')).toContainText('against the breath weapons of Dragons (Red Dragon Scale Mail)')
      await page.getByRole('button', { name: 'Advantage applies for Mail: roll the second d20' }).click()
      await expect(chip(page, 'Mail')).toContainText('✓')
    })

    test('an NPC names the item that gives attackers Disadvantage (D526)', async ({ page }) => {
      await open(page)
      await expect(row(page, 'Cloak')).toContainText('Disadvantage on attack rolls against this NPC (Cloak of Displacement), except at Speed 0')
      await expect(row(page, 'Mail')).not.toContainText('Disadvantage on attack rolls')
      await fits(page)
      if (process.env.SHOTS) {
        await row(page, 'Cloak').scrollIntoViewIfNeeded()
        await page.screenshot({ path: `/tmp/z/fight-${width}.png` })
      }
    })

    test('Concentration, condition immunity and death saves match the sheet', async ({ page }) => {
      await open(page)
      const amount = page.getByRole('spinbutton', { name: 'Amount' })
      const damage = page.getByRole('button', { name: 'Damage', exact: true })

      await pick(page, 'Ghost').check()
      await amount.fill('6')
      await damage.click()
      await expect(row(page, 'Ghost')).toContainText('Advantage on Constitution saves (Life Essence)')
      await dice(page, 2, 19)
      await page.getByRole('button', { name: 'Roll Concentration for Ghost' }).click()
      await expect(row(page, 'Ghost')).toContainText('success')
      await pick(page, 'Ghost').uncheck()

      await pick(page, 'Dru').check()
      await page.getByRole('combobox', { name: 'Add condition' }).selectOption('Poisoned')
      await expect(row(page, 'Dru').locator('.combat__condition')).toContainText('immune')
      await pick(page, 'Dru').uncheck()

      await pick(page, 'Low').check()
      await amount.fill('4')
      await damage.click()
      await expect(row(page, 'Low')).toContainText('Death saves: 0/3 successes, 1/3 failures')
      await damage.click()
      await damage.click()
      await expect(row(page, 'Low')).toContainText('Dead')
      await fits(page)
    })
  })
}
