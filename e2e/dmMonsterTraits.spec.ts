import { expect, test, type Page } from '@playwright/test'

/* D489: what a monster's own text changes in the fight. XMM: Assassin has Evasion and Gear, Zombie is immune to Poisoned,
   Vampire's Charm is a spellcasting block with {@recharge 5}. */

const ID = 'enc-traits'
const member = (group: string, monster: string, id: string) => ({ id: group, monster: { name: monster, source: 'XMM' }, oneInitiative: false, members: [{ id, name: monster }] })
const entry = (groupId: string, memberId: string, initiative: number) => ({ kind: 'member', groupId, memberId, initiative, bonus: 0 })

async function open(page: Page): Promise<void> {
  const encounter = {
    id: ID,
    name: 'Traits',
    createdAt: '2026-12-26T10:00:00.000Z',
    updatedAt: '2026-12-26T10:00:00.000Z',
    party: null,
    players: [],
    groups: [member('g-a', 'Assassin', 'a1'), member('g-z', 'Zombie', 'z1'), member('g-v', 'Vampire', 'v1')],
    npcs: [],
    combat: {
      round: 1,
      turn: 0,
      order: [entry('g-a', 'a1', 20), entry('g-z', 'z1', 15), entry('g-v', 'v1', 10)],
      hp: {},
      conditions: {},
      adv: {},
      saveResults: {},
    },
  }
  await page.goto('/')
  await page.evaluate((value) => localStorage.setItem('familliar:encounters', value), JSON.stringify({ schemaVersion: 3, encounters: [encounter] }))
  await page.goto(`/#/dm/encounter/${ID}/run`)
}

const row = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true })

for (const [layout, viewport] of [
  ['desktop', { width: 1366, height: 1000 }],
  ['mobile', { width: 390, height: 844 }],
] as const) {
  test.describe(layout, () => {
    test.use({ viewport })

    test('Evasion, a condition immunity, a recharging spell and Gear', async ({ page }) => {
      await open(page)
      const mobile = layout === 'mobile'
      const hp = async (name: string) => Number((await row(page, name).locator('.combat__hp-text').innerText()).split('/')[0])
      const [assassin, zombie] = [await hp('Assassin'), await hp('Zombie')]

      await page.getByRole('checkbox', { name: 'Select Assassin' }).check()
      await page.getByRole('checkbox', { name: 'Select Zombie' }).check()
      if (mobile) await page.getByRole('button', { name: /^Save: / }).click()
      await page.getByRole('combobox', { name: 'Save', exact: true }).selectOption('dex')
      await page.getByRole('spinbutton', { name: 'DC' }).fill('30')
      await page.evaluate(() => void (Math.random = () => 0))
      await page.getByRole('button', { name: 'Roll saves' }).click()
      if (mobile) await page.getByRole('button', { name: 'Done' }).click()
      await expect(row(page, 'Assassin')).toContainText('Evasion: half damage')
      await expect(row(page, 'Zombie')).not.toContainText('Evasion')
      await page.getByRole('button', { name: /^Save for Assassin:/ }).click()
      await expect(row(page, 'Assassin')).toContainText('Evasion: no damage')
      await page.getByRole('button', { name: /^Save for Assassin:/ }).click()

      await page.getByRole('spinbutton', { name: 'Amount' }).fill('11')
      await page.getByRole('button', { name: 'Damage', exact: true }).click()
      await expect(row(page, 'Assassin').locator('.combat__hp-text')).toContainText(`${assassin - 5} /`)
      await expect(row(page, 'Zombie').locator('.combat__hp-text')).toContainText(`${zombie - 11} /`)

      await page.getByRole('combobox', { name: 'Add condition' }).selectOption('Poisoned')
      await expect(row(page, 'Zombie').locator('.combat__condition')).toContainText('immune')
      await expect(row(page, 'Assassin').locator('.combat__condition')).not.toContainText('immune')
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

      await page.getByRole('button', { name: 'Stat block for Assassin' }).click()
      const card = page.getByRole('region', { name: 'Stat block Assassin' })
      await expect(card.locator('.beast__line').filter({ hasText: /^Gear/ })).toContainText('Shortsword')
      await card.getByRole('button', { name: mobile ? '← Back' : 'Close' }).click()

      await page.getByRole('button', { name: 'Stat block for Vampire' }).click()
      const vampire = page.getByRole('region', { name: 'Stat block Vampire' })
      await vampire.getByRole('button', { name: 'Use Charm' }).click()
      await expect(vampire.getByRole('button', { name: 'Charm spent, mark ready' })).toHaveText('SPENT · Recharge 5-6')
      await vampire.getByRole('button', { name: mobile ? '← Back' : 'Close' }).click()
      await page.getByRole('button', { name: 'Next turn' }).click()
      await page.getByRole('button', { name: 'Next turn' }).click()
      await expect(page.getByRole('list', { name: 'Recharge reminders' })).toContainText('Vampire: Charm is spent')
    })
  })
}
