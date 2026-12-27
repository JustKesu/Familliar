import { expect, test, type Page } from '@playwright/test'

/* Item descriptions keep their tables, and no 5etools tag reaches the sheet. */
const character = {
  schemaVersion: 66,
  id: 'item-tables',
  name: 'item-tables',
  classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 1 }],
  abilityScores: { method: 'standardArray', scores: { strength: 16, dexterity: 14, constitution: 13, intelligence: 8, wisdom: 10, charisma: 12 } },
  inventory: ['Alchemy Jug', 'Teeth of Dahlver-Nar', 'Dwarven Thrower'].map((name) => ({ name, source: name.startsWith('Teeth') ? 'TCE' : 'XDMG', quantity: 1 })),
}

async function openItem(page: Page, name: string) {
  const item = page.getByRole('tabpanel', { name: 'Inventory' }).locator('.inventory-tab__item', { hasText: name })
  await item.getByRole('button', { name: /description$/ }).click()
  return item
}

for (const [label, viewport] of [['desktop', { width: 1366, height: 1000 }], ['phone', { width: 390, height: 844 }]] as const) {
  test(`item tables and attunement notes read as in the book, ${label}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.addInitScript((payload) => localStorage.setItem('familliar:characters', payload), JSON.stringify([character]))
    await page.goto('/#/character/item-tables')
    await page.getByRole('tab', { name: 'Inventory' }).click()

    const jug = await openItem(page, 'Alchemy Jug')
    await expect(jug.getByRole('row', { name: 'Acid 8 ounces', exact: true })).toBeVisible()
    const teeth = await openItem(page, 'Teeth of Dahlver-Nar')
    await expect(teeth.getByRole('row').nth(1).getByRole('cell')).toHaveCount(4)

    const thrower = page.locator('.inventory-tab__item', { hasText: 'Dwarven Thrower' })
    await expect(thrower).toContainText('by a Dwarf or a Creature Attuned to a Belt of Dwarvenkind')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}
