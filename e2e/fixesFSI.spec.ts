import { expect, test, type Locator, type Page } from '@playwright/test'

/* F-SI (D456): fixes from the sheet-inventory bug hunt. Fighter 3, STR 15 (+2), PB +2, seeded into storage. */
const STORAGE_KEY = 'familliar:characters'
const ENCOUNTERS = 'familliar:encounters'

function fighter(id: string, inventory: Record<string, unknown>[] = [], extra: Record<string, unknown> = {}, strength = 15) {
  return {
    schemaVersion: 54,
    id,
    name: `Fighter ${id}`,
    classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 3 }],
    species: { name: 'Human', source: 'XPHB' },
    abilityScores: { method: 'roll', scores: { strength, dexterity: 14, constitution: 13, intelligence: 8, wisdom: 12, charisma: 10 } },
    inventory,
    ...extra,
  }
}

const custom = (name: string, definition: Record<string, unknown>, row: Record<string, unknown> = {}) => ({ name, source: 'custom', quantity: 1, custom: { name, kind: 'other', ...definition }, ...row })
const ring = { name: 'Ring of Protection', source: 'XDMG', quantity: 1 }

async function open(page: Page, character: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
}

async function openManage(page: Page): Promise<Locator> {
  await page.getByRole('tab', { name: 'Inventory' }).click()
  await page.getByRole('button', { name: 'Manage Inventory', exact: true }).click()
  return page.getByRole('dialog', { name: 'Manage Inventory' })
}

const mine = (panel: Locator): Locator => panel.getByRole('region', { name: 'My Inventory' })
const storedInventory = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0].inventory, STORAGE_KEY)
const score = (page: Page, ability: string): Locator => page.locator(`.ability-card[data-ability="${ability}"] .ability-card__score`)

test('F-SI a: 15 silver carries into gold once, however often the field is left again', async ({ page }) => {
  await open(page, fighter('fsi-a', [], { currencyCopper: 150 }))
  const panel = await openManage(page)
  const silver = panel.getByRole('spinbutton', { name: 'Silver' })
  const gold = panel.getByRole('spinbutton', { name: 'Gold' })
  await silver.fill('15')
  await silver.blur()
  await expect(gold).toHaveValue('2')
  await expect(silver).toHaveValue('5')
  await silver.focus()
  await silver.blur()
  await expect(gold).toHaveValue('2')
})

test('F-SI b: two custom daggers differing only in a bonus stay two after one is put down', async ({ page }) => {
  const dagger = (amount: number, row: Record<string, unknown> = {}) =>
    custom('Charm', { kind: 'weapon', damageDice: '1d4', damageType: 'piercing', weaponRange: 'melee', weaponCategory: 'simple', bonuses: [{ target: 'armourClass', amount }] }, row)
  await open(page, fighter('fsi-b', [dagger(1), dagger(2, { equipped: 'held' })]))
  const panel = await openManage(page)
  await mine(panel).getByRole('button', { name: 'Put down Charm' }).click()
  await page.reload()
  const rows: { custom: { bonuses: { amount: number }[] } }[] = await storedInventory(page)
  expect(rows.map((row) => row.custom.bonuses[0]!.amount)).toEqual([1, 2])
})

test('F-SI c: equipping a stack closes an edit that would otherwise land on another row', async ({ page }) => {
  await open(page, fighter('fsi-c', [{ name: 'Dagger', source: 'XPHB', quantity: 2 }, custom('Lucky Coin', {}), custom('Old Map', {})]))
  const panel = await openManage(page)
  await mine(panel).getByRole('button', { name: 'Edit Old Map' }).click()
  await expect(panel.getByRole('button', { name: 'Save changes' })).toBeVisible()
  await mine(panel).getByRole('button', { name: 'Equip Dagger' }).click()
  await expect(panel.getByRole('button', { name: 'Save changes' })).toHaveCount(0)
  expect((await storedInventory(page)).map((row: { name: string }) => row.name)).toEqual(['Dagger', 'Dagger', 'Lucky Coin', 'Old Map'])
})

test('F-SI d: taking one out of an attuned stack does not spend another attunement', async ({ page }) => {
  const knife = custom('Bound Knife', { kind: 'weapon', damageDice: '1d4', damageType: 'piercing', weaponRange: 'melee', weaponCategory: 'simple', requiresAttunement: true }, { quantity: 2, attuned: true })
  await open(page, fighter('fsi-d', [knife, custom('Amulet', { requiresAttunement: true }, { attuned: true })]))
  const panel = await openManage(page)
  await expect(panel.locator('.sheet__attunement-count')).toContainText('2 of 3 attuned')
  await mine(panel).getByRole('button', { name: 'Equip Bound Knife' }).click()
  await expect(mine(panel).locator('.manage-spells__row')).toHaveCount(3)
  await expect(panel.locator('.sheet__attunement-count')).toContainText('2 of 3 attuned')
})

test('F-SI e: a second Ring of Protection is refused, and AC gains 1 only', async ({ page }) => {
  // Unarmoured 10 + DEX 2 + one ring.
  await open(page, fighter('fsi-e', [ring, ring]))
  const panel = await openManage(page)
  const attune = mine(panel).getByRole('button', { name: 'Attune to Ring of Protection' })
  await attune.first().click()
  await attune.click()
  await expect(panel).toContainText('Cannot attune to Ring of Protection: you are already attuned to another copy of it.')
  await expect(panel.locator('.sheet__attunement-count')).toContainText('1 of 3 attuned')
  await page.keyboard.press('Escape')
  await expect(page.locator('.sheet__armour-class-value')).toHaveText('13')
})

test('F-SI f: a custom Strength -2 lowers the score', async ({ page }) => {
  await open(page, fighter('fsi-f', []))
  const panel = await openManage(page)
  await panel.locator('summary', { hasText: 'Create a custom item' }).click()
  await panel.getByLabel('Custom item name').fill('Cursed Band')
  await panel.getByRole('button', { name: '+ Add ability score' }).click()
  await panel.getByRole('combobox', { name: 'Custom item ability score 1 ability' }).selectOption('strength')
  await panel.getByRole('combobox', { name: 'Custom item ability score 1 kind' }).selectOption('add')
  await panel.getByRole('spinbutton', { name: 'Custom item ability score 1 number' }).fill('-2')
  await panel.getByRole('button', { name: 'Add custom item' }).click()
  await page.keyboard.press('Escape')
  await expect(score(page, 'strength')).toHaveText('13')
  await page.getByRole('button', { name: 'Strength score breakdown', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Strength', exact: true })).toContainText('Cursed Band: -2')
})

test('F-SI f: the penalty stops at Strength 1', async ({ page }) => {
  await open(page, fighter('fsi-f1', [custom('Cursed Band', { abilityScores: [{ ability: 'strength', kind: 'add', amount: -2, max: 20 }] })], {}, 2))
  await expect(score(page, 'strength')).toHaveText('1')
})

test('F-SI g: a copy of a +2 Moon Sickle keeps +2 to hit', async ({ page }) => {
  await open(page, fighter('fsi-g'))
  const panel = await openManage(page)
  await panel.locator('summary', { hasText: 'Create a custom item' }).click()
  await panel.getByRole('button', { name: /Copy an existing item/ }).click()
  await panel.getByPlaceholder('Search items by name…').fill('+2 Moon Sickle')
  await panel.getByRole('radio', { name: /^\+2 Moon Sickle/ }).check()
  await panel.getByRole('button', { name: 'Add custom item' }).click()
  await mine(panel).getByRole('button', { name: 'Attune to +2 Moon Sickle' }).click()
  await mine(panel).getByRole('button', { name: 'Equip +2 Moon Sickle' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Actions' }).click()
  // STR 2 + PB 2 + the sickle's 2.
  await expect(page.getByRole('button', { name: 'Roll +2 Moon Sickle to hit' })).toHaveText('+6')
})

test('D457 i: holding one of two bonus charms without attunement does not double AC or Strength', async ({ page }) => {
  const charm = custom(
    'Charm',
    {
      kind: 'weapon',
      damageDice: '1d4',
      damageType: 'piercing',
      weaponRange: 'melee',
      weaponCategory: 'simple',
      bonuses: [{ target: 'armourClass', amount: 1 }],
      abilityScores: [{ ability: 'strength', kind: 'add', amount: 2, max: 20 }],
    },
    { quantity: 2 },
  )
  await open(page, fighter('fsi-i', [charm]))
  await expect(page.locator('.sheet__armour-class-value')).toHaveText('13')
  const panel = await openManage(page)
  await mine(panel).getByRole('button', { name: 'Equip Charm' }).click()
  await expect(mine(panel).locator('.manage-spells__row')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(page.locator('.sheet__armour-class-value')).toHaveText('13')
  await expect(score(page, 'strength')).toHaveText('17')
})

const encounter = {
  id: 'enc-fsi',
  name: 'Crab beach',
  createdAt: '2026-12-08T10:00:00.000Z',
  updatedAt: '2026-12-08T10:00:00.000Z',
  party: { size: 4, level: 1 },
  players: [],
  partySheets: [],
  groups: [],
  npcs: [],
  combat: null,
  notes: '',
}

for (const [label, viewport] of [['desktop', { width: 1280, height: 720 }], ['390x844', { width: 390, height: 844 }]] as const) {
  test(`F-SI h (${label}): the generator opened from an encounter names it`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('/')
    await page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [ENCOUNTERS, JSON.stringify({ schemaVersion: 8, encounters: [encounter] })])
    await page.goto('/#/dm/generate/enc-fsi')
    await expect(page.getByText('For encounter: Crab beach')).toBeVisible()
    await page.goto('/#/dm/generate')
    await expect(page.getByText('For encounter:')).toHaveCount(0)
  })
}
