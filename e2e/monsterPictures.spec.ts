import { expect, test, type Page } from '@playwright/test'

/* Library pictures of monsters: in the stat block and in the fight, and nothing where none fits. */

const ENCOUNTER = {
  id: 'enc-pics',
  name: 'Pictures',
  createdAt: '2026-11-27T10:00:00.000Z',
  updatedAt: '2026-11-27T10:00:00.000Z',
  party: { size: 4, level: 2 },
  players: [],
  groups: [
    { id: 'g-wolf', monster: { name: 'Wolf', source: 'XMM' }, oneInitiative: true, members: [1, 2].map((n) => ({ id: `w${n}`, name: `Wolf ${n}` })) },
    { id: 'g-ogre', monster: { name: 'Ogre', source: 'XMM' }, oneInitiative: false, members: [{ id: 'o1', name: 'Ogre' }] },
    { id: 'g-owl', monster: { name: 'Owlbear', source: 'XMM' }, oneInitiative: false, members: [{ id: 'b1', name: 'Owlbear' }] },
  ],
  npcs: [],
  combat: null,
}

const loaded = (page: Page, selector: string) => page.locator(selector).evaluateAll((images) => images.map((image) => (image as unknown as { naturalWidth: number }).naturalWidth > 0))

test('the bestiary shows a picture only where the library has the monster', async ({ page }) => {
  await page.goto('/#/dm/bestiary')
  for (const [name, count] of [['Ogre', 1], ['Owlbear', 0]] as const) {
    await page.getByRole('searchbox', { name: 'Search monsters' }).fill(name)
    await page.getByRole('list', { name: 'Monsters' }).getByRole('button', { name: new RegExp(`^${name} ?\\d`) }).click()
    await expect(page.getByRole('article', { name: `${name} stat block` })).toBeVisible()
    await expect(page.getByRole('img', { name: `Picture of ${name}` })).toHaveCount(count)
  }
})

for (const width of [1280, 390]) {
  test(`a fight shows the pictures at ${width} px and nothing overflows`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await page.evaluate((value) => localStorage.setItem('familliar:encounters', value), JSON.stringify({ schemaVersion: 3, encounters: [ENCOUNTER] }))
    await page.goto('/#/dm/encounter/enc-pics')
    await page.getByRole('button', { name: 'Start' }).click()
    await page.getByRole('button', { name: 'Begin' }).click()
    await expect(page.locator('.combat__picture')).toHaveCount(2)
    await expect.poll(() => loaded(page, '.combat__picture')).toEqual([true, true])
    await expect(page.getByRole('listitem', { name: 'Owlbear', exact: true }).locator('img')).toHaveCount(0)
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(width)
    if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/boj-${width}.png` })
    await page.getByRole('button', { name: 'Stat block for Ogre' }).click()
    await expect(page.getByRole('img', { name: 'Picture of Ogre' })).toBeVisible()
    if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/karta-${width}.png` })
  })
}
