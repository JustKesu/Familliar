import { expect, test, type Page } from '@playwright/test'

/* D491: reminders at 0 HP and at the start of a turn. XMM: Zombie (15 HP, CON +3, Undead Fortitude), Troll (Regeneration 15, also from 0 HP). */

const ID = 'enc-survival'
const member = (group: string, monster: string, id: string) => ({ id: group, monster: { name: monster, source: 'XMM' }, oneInitiative: false, members: [{ id, name: monster }] })
const entry = (groupId: string, memberId: string, initiative: number) => ({ kind: 'member', groupId, memberId, initiative, bonus: 0 })

async function open(page: Page, first = 'Troll', firstHp = 12): Promise<void> {
  const encounter = {
    id: ID,
    name: 'Survival',
    createdAt: '2026-12-26T10:00:00.000Z',
    updatedAt: '2026-12-26T10:00:00.000Z',
    party: null,
    players: [],
    groups: [member('g-w', 'Wolf', 'w1'), member('g-t', first, 't1'), member('g-z', 'Zombie', 'z1')],
    npcs: [],
    combat: {
      round: 1,
      turn: 0,
      order: [entry('g-w', 'w1', 20), entry('g-t', 't1', 15), entry('g-z', 'z1', 10)],
      hp: { t1: firstHp, z1: 12 },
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
const hp = (page: Page, name: string) => row(page, name).locator('.combat__hp-text')

for (const [layout, viewport] of [
  ['desktop', { width: 1366, height: 1000 }],
  ['mobile', { width: 390, height: 844 }],
] as const) {
  test.describe(layout, () => {
    test.use({ viewport })

    test('Undead Fortitude and Regeneration are reminded, the DM confirms', async ({ page }) => {
      await open(page)
      await page.getByRole('checkbox', { name: 'Select Troll' }).check()
      await page.getByRole('checkbox', { name: 'Select Zombie' }).check()
      await page.getByRole('spinbutton', { name: 'Amount' }).fill('13')
      await page.getByRole('button', { name: 'Damage', exact: true }).click()

      await expect(row(page, 'Zombie')).toContainText('Undead Fortitude: CON save DC 18')
      await expect(row(page, 'Troll')).toContainText('may regenerate')
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await page.evaluate(() => void (Math.random = () => 0.95))
      await page.getByRole('button', { name: 'Roll Undead Fortitude for Zombie' }).click()
      await expect(row(page, 'Zombie')).toContainText('Rolled 23: success')
      await expect(hp(page, 'Zombie')).toContainText('0 /')
      await page.getByRole('button', { name: 'Set Zombie to 1 HP' }).click()
      await expect(hp(page, 'Zombie')).toContainText('1 /')
      await expect(row(page, 'Zombie')).not.toContainText('Undead Fortitude')

      // The troll at 0 HP still gets its turn, also after a reload.
      await page.reload()
      await page.getByRole('button', { name: 'Next turn' }).click()
      await expect(row(page, 'Troll')).toHaveAttribute('aria-current', 'true')
      const strip = page.getByRole('list', { name: 'Regeneration reminders' })
      await expect(strip).toContainText('Troll: Regeneration, 15 HP now. If the troll takes Acid or Fire damage')
      await strip.getByRole('button', { name: 'Regenerate Troll' }).click()
      await expect(hp(page, 'Troll')).toContainText('15 /')
      await expect(strip).toHaveCount(0)

      // Down again and declared dead: its next turn is skipped.
      await page.getByRole('checkbox', { name: 'Select Troll' }).check()
      await page.getByRole('spinbutton', { name: 'Amount' }).fill('40')
      await page.getByRole('button', { name: 'Damage', exact: true }).click()
      for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next turn' }).click()
      await strip.getByRole('button', { name: 'Troll dies' }).click()
      await expect(row(page, 'Troll')).not.toContainText('may regenerate')
      for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next turn' }).click()
      await expect(row(page, 'Zombie')).toHaveAttribute('aria-current', 'true')
    })

    test('a Regeneration reminder goes away when the creature dies during its turn', async ({ page }) => {
      await open(page, 'Oni', 50)
      await page.getByRole('button', { name: 'Next turn' }).click()
      const strip = page.getByRole('list', { name: 'Regeneration reminders' })
      await expect(strip).toContainText('Oni: Regeneration, 10 HP now.')
      await page.getByRole('checkbox', { name: 'Select Oni' }).check()
      await page.getByRole('spinbutton', { name: 'Amount' }).fill('60')
      await page.getByRole('button', { name: 'Damage', exact: true }).click()
      await expect(hp(page, 'Oni')).toContainText('0 /')
      await expect(strip).toHaveCount(0)
    })
  })
}
