import { expect, test, type Page } from '@playwright/test'

/* Search and filters: how a name is typed never hides it, and a filter never hides something that belongs there. */

const base = {
  schemaVersion: 60,
  abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 15, charisma: 10 } },
}
const RANGER = {
  ...base,
  id: 'search-ranger',
  name: 'Search Ranger',
  classes: [{ className: 'Ranger', classSource: 'XPHB', subclass: null, level: 5 }],
  inventory: [{ name: "Thieves' Tools", source: 'XPHB', quantity: 1 }],
}

async function openTab(page: Page, tab: string): Promise<void> {
  await page.addInitScript((payload) => {
    if (localStorage.getItem('familliar:characters') === null) localStorage.setItem('familliar:characters', payload)
  }, JSON.stringify([RANGER]))
  await page.goto(`/#/character/${RANGER.id}`)
  await page.getByRole('tab', { name: tab }).click()
}

for (const width of [1366, 390]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 844 } })

    test('Manage Spells finds Hunter\'s Mark with a phone apostrophe and without one', async ({ page }) => {
      await openTab(page, 'Spells')
      await page.getByRole('button', { name: 'Manage Spells', exact: true }).click()
      const add = page.getByRole('dialog', { name: 'Manage Spells' }).getByRole('region', { name: 'Add Spells' })
      for (const typed of ['hunter’s mark', 'hunters mark', "HUNTER'S MARK "]) {
        await add.getByRole('searchbox').fill(typed)
        await expect(add.locator('.manage-spells__name')).toHaveText(["Hunter's Mark"])
      }
      await add.getByRole('searchbox').fill('xyz')
      await expect(add.getByText('No spells match.')).toBeVisible()
    })

    test('the inventory tab and Add Items find Thieves\' Tools, and two books\' same item is told apart', async ({ page }) => {
      await openTab(page, 'Inventory')
      await page.getByRole('searchbox', { name: 'Search inventory' }).fill('thieves’ tools')
      await expect(page.locator('.inventory-tab__name')).toHaveText(["Thieves' Tools"])
      await page.getByRole('button', { name: 'Manage Inventory', exact: true }).click()
      const add = page.getByRole('dialog', { name: 'Manage Inventory' }).getByRole('region', { name: 'Add Items' })
      await add.getByRole('searchbox').fill('thieves tools')
      await expect(add.locator('.manage-spells__name')).toHaveText(["Thieves' Tools"])
      await add.getByRole('searchbox').fill('prosthetic')
      await expect(add.locator('.manage-spells__name')).toHaveText(['Prosthetic Limb (FRHoF)', 'Prosthetic Limb (XDMG)'])
    })

    test('Bestiary: an environment also lists the monsters that live anywhere', async ({ page }) => {
      await page.goto('/#/dm/bestiary')
      const environment = page.getByRole('combobox', { name: 'Environment' })
      await environment.selectOption({ label: 'Forest' })
      await page.getByRole('searchbox', { name: 'Search monsters' }).fill('bandit captain')
      await expect(page.locator('.bestiary__name')).toHaveText(['Bandit Captain'])
      await expect(environment.locator('option', { hasText: /^Any$/ })).toHaveCount(0)
    })
  })
}

test('Spells tab: a search without a result says so', async ({ page }) => {
  await openTab(page, 'Spells')
  await page.getByRole('searchbox', { name: 'Search spells' }).fill('xyz')
  await expect(page.getByText('No spells match.')).toBeVisible()
})
