import { expect, test, type Locator, type Page } from '@playwright/test'

/* D509: copied weapons keep their properties, and the Griffon's Saddlebag features that were text only. Seeds at schema 61, Strength 16, Dexterity 18, Wisdom 14, Charisma 15. */
const STORAGE_KEY = 'familliar:characters'

function seeded(id: string, className: string, subclass: string | null, level: number, extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 61,
    id,
    name: id,
    classes: [{ className, classSource: 'XPHB', subclass, level }],
    levelOrder: Array.from({ length: level }, () => ({ className, classSource: 'XPHB' })),
    createdAtLevel: level,
    abilityScores: { method: 'roll', scores: { strength: 16, dexterity: 18, constitution: 13, intelligence: 10, wisdom: 14, charisma: 15 } },
    species: { name: 'Human', source: 'XPHB' },
    speciesSize: 'M',
    background: { name: 'Acolyte', source: 'XPHB', skillProficiencies: ['insight', 'religion'], toolProficiency: "Calligrapher's Supplies" },
    ...extra,
  }
}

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

async function copyItem(panel: Locator, item: string, name: string): Promise<void> {
  await panel.locator('summary', { hasText: 'Create a custom item' }).click()
  await panel.getByRole('button', { name: /Copy an existing item/ }).click()
  await panel.getByPlaceholder('Search items by name…').fill(item)
  await panel.getByRole('radio', { name: `${item} (XPHB)`, exact: true }).check()
  await panel.getByLabel('Custom item name').fill(name)
}

const panelOf = (page: Page, name = 'Actions'): Locator => page.getByRole('tabpanel', { name })
const attack = (page: Page, name: string): Locator => panelOf(page).locator('tr.sheet__action-row').filter({ has: page.getByRole('button', { name: `${name} breakdown`, exact: true }) })
const feature = (page: Page, name: string): Locator => panelOf(page).locator('.sheet__group-row').filter({ has: page.locator('.sheet__group-row-name').getByText(name, { exact: true }) })
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const width of [1366, 390]) {
  test(`a: a copied Shortbow keeps its range and arrows, and survives a reload at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, seeded('hb-a', 'Fighter', null, 1, { inventory: [{ name: 'Arrow', source: 'XPHB', quantity: 7 }] }))
    const panel = await openManage(page)
    await copyItem(panel, 'Shortbow', 'Whisper')
    await expect(panel.getByRole('checkbox', { name: 'Custom item weapon property: Ammunition' })).toBeChecked()
    await expect(panel.getByRole('combobox', { name: 'Custom item ammunition' })).toHaveValue('arrow|xphb')
    await expect(panel.getByRole('textbox', { name: 'Custom item range in feet' })).toHaveValue('80/320')
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    await panel.getByRole('button', { name: 'Add custom item' }).click()
    await panel.getByRole('button', { name: 'Equip Whisper' }).click()
    await page.keyboard.press('Escape')
    await page.reload()
    await page.getByRole('tab', { name: 'Actions' }).click()
    await expect(attack(page, 'Whisper')).toContainText('80/320 ft.')
    await expect(attack(page, 'Whisper')).toContainText('Properties: Ammunition, Two-Handed')
    await expect(attack(page, 'Whisper')).toContainText('7')
  })
}

test('b: Finesse ticked by hand lets a custom weapon use Dexterity', async ({ page }) => {
  await open(page, seeded('hb-b', 'Fighter', null, 1))
  const panel = await openManage(page)
  await panel.locator('summary', { hasText: 'Create a custom item' }).click()
  await panel.getByLabel('Custom item name').fill('Fang')
  await panel.getByRole('combobox', { name: 'Custom item kind' }).selectOption('weapon')
  await panel.getByRole('textbox', { name: 'Custom item damage dice', exact: true }).fill('1d8')
  await panel.getByRole('combobox', { name: 'Custom item weapon category' }).selectOption('martial')
  await panel.getByRole('checkbox', { name: 'Custom item weapon property: Finesse' }).check()
  await panel.getByRole('button', { name: 'Add custom item' }).click()
  await panel.getByRole('button', { name: 'Equip Fang' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Actions' }).click()
  // DEX 4 + PB 2.
  await expect(page.getByRole('button', { name: 'Roll Fang to hit' })).toHaveText('+6')
})

test('c: a negative Armour Class is not taken, and a copied Sling Bullet stays readable', async ({ page }) => {
  await open(page, seeded('hb-c', 'Fighter', null, 1))
  const panel = await openManage(page)
  await copyItem(panel, 'Sling Bullet', 'Pebble')
  await panel.getByRole('button', { name: 'Add custom item' }).click()
  await panel.getByLabel('Custom item name').fill('Bark Plate')
  await panel.getByRole('combobox', { name: 'Custom item kind' }).selectOption('armour')
  const armourClass = panel.getByRole('spinbutton', { name: 'Custom item armour class' })
  await armourClass.fill('-3')
  await expect(armourClass).toHaveValue('')
  await panel.getByRole('button', { name: 'Add custom item' }).click()
  await expect(panel.getByRole('button', { name: 'Edit Pebble' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Edit Bark Plate' })).toBeVisible()
  await expect(panel).not.toContainText('cannot be read')
})

test('d: a +1 weapon edited into an ordinary thing loses the bonus nothing could remove', async ({ page }) => {
  await open(page, seeded('hb-d', 'Fighter', null, 1, { inventory: [{ name: 'Fang', source: 'Custom', quantity: 1, magicBonus: 1, custom: { name: 'Fang', kind: 'weapon', damageDice: '1d8' } }] }))
  const panel = await openManage(page)
  await panel.getByRole('button', { name: /^Edit .*Fang/ }).click()
  await panel.getByRole('combobox', { name: 'Custom item kind' }).selectOption('other')
  await panel.getByRole('button', { name: /^Save/ }).click()
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0].inventory[0], STORAGE_KEY)).not.toHaveProperty('magicBonus')
})

for (const width of [1366, 390]) {
  test(`e: Hellfire Claw shows its die and rides on attacks at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, seeded('hb-e', 'Barbarian', 'Path of the Infernal', 6))
    await page.getByRole('tab', { name: 'Actions' }).click()
    await expect(feature(page, 'Hellfire Claw')).toContainText('1d8 fire')
    await expect(attack(page, 'Unarmed Strike')).toContainText('Hellfire Claw: +1d8 fire')
    expect(await overflow(page)).toBeLessThanOrEqual(0)
  })
}

test('f: Grim Surgeon shows its healing and Temporary Hit Points', async ({ page }) => {
  await open(page, seeded('hb-f','Rogue', 'Grim Surgeon', 13))
  await page.getByRole('tab', { name: 'Actions' }).click()
  await expect(feature(page, 'Transfusion')).toContainText('4 Temporary Hit Points')
  await expect(feature(page, 'Field Surgeon')).toContainText('7d6 healing')
})

test('g: a Steel Hawk holds a Lance with a shield, 1d8 in one hand and 1d12 in two', async ({ page }) => {
  await open(page, seeded('hb-g', 'Fighter', 'Steel Hawk', 3, { inventory: [{ name: 'Lance', source: 'XPHB', quantity: 1 }, { name: 'Shield', source: 'XPHB', quantity: 1, equipped: 'held' }] }))
  const panel = await openManage(page)
  await panel.getByRole('button', { name: 'Equip Lance' }).click()
  await expect(panel.getByRole('button', { name: 'Put down Lance' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Put down Shield' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Actions' }).click()
  await expect(attack(page, 'Lance')).toContainText('1d8 + 3')
  await expect(attack(page, 'Lance')).toContainText('Nimble Lancer')

  await openManage(page)
  await panel.getByRole('button', { name: 'Put down Shield' }).click()
  await panel.getByRole('combobox', { name: 'Grip for Lance' }).selectOption('two-handed')
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Actions' }).click()
  await expect(attack(page, 'Lance')).toContainText('1d12 + 3')
})

test('h: Armored Focus says a Paladin spell needs no save', async ({ page }) => {
  await open(
    page,
    seeded('hb-h', 'Paladin', 'Oath of the Spelldrinker', 15, {
      spellChoices: [{ className: 'Paladin', classSource: 'XPHB', spells: [{ name: 'Bless', source: 'XPHB' }] }],
      maxHpOverride: 100,
      currentHp: 100,
      play: { concentratingOn: { name: 'Bless', source: 'XPHB' } },
    }),
  )
  const hp = page.getByRole('group', { name: 'Damage and healing' })
  await hp.getByRole('spinbutton', { name: 'Amount' }).fill('5')
  await hp.getByRole('button', { name: 'Damage' }).click()
  await expect(page.getByRole('status', { name: 'Concentration save' })).toContainText('No save is needed for a Paladin spell')
})
