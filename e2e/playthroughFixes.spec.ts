import { expect, test, type Page } from '@playwright/test'

/* D478: what a playthrough with ready-made characters found. Seeded at schema 61. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

function seeded(id: string, className: string, subclass: string | null, level: number, extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 61,
    id,
    name: id,
    classes: [{ className, classSource: XPHB, subclass, level }],
    levelOrder: Array.from({ length: level }, () => ({ className, classSource: XPHB })),
    createdAtLevel: level,
    // STR 16 (+3), DEX 14 (+2), WIS 16 (+3).
    abilityScores: { method: 'roll', scores: { strength: 16, dexterity: 14, constitution: 12, intelligence: 10, wisdom: 16, charisma: 10 } },
    species: { name: 'Human', source: XPHB },
    speciesSize: 'M',
    background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
    maxHpOverride: 20,
    currentHp: 20,
    ...extra,
  }
}

async function open(page: Page, subject: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([subject]) },
  )
  await page.goto(`/#/character/${subject.id}`)
}

const spells = (className: string, names: string[]) => [{ className, classSource: XPHB, spells: names.map((name) => ({ name, source: XPHB })) }]

test('a: Bracers of Defense do not add to worn armour, and the breakdown says why', async ({ page }) => {
  await open(
    page,
    seeded('play-a', 'Fighter', null, 1, {
      inventory: [
        { name: 'Plate Armor', source: XPHB, quantity: 1, equipped: 'worn' },
        { name: 'Bracers of Defense', source: 'XDMG', quantity: 1, attuned: true },
      ],
    }),
  )
  await page.getByRole('button', { name: 'Armour Class breakdown', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.drawer__value')).toHaveText('18')
  await expect(dialog).toContainText('not available while using Plate Armor')
})

test('b: Meteor Swarm rolls both halves of its damage', async ({ page }) => {
  await open(page, seeded('play-b', 'Sorcerer', null, 17, { spellChoices: spells('Sorcerer', ['Meteor Swarm']) }))
  await page.getByRole('tab', { name: 'Actions' }).click()
  await expect(page.getByRole('tabpanel', { name: 'Actions' }).getByRole('button', { name: 'Roll Meteor Swarm damage' })).toHaveText(['20d6', '20d6'])
})

test('c: Spare the Dying reaches 60 feet at level 11', async ({ page }) => {
  await open(page, seeded('play-c', 'Cleric', null, 11, { spellChoices: spells('Cleric', ['Spare the Dying']) }))
  await page.getByRole('tab', { name: 'Spells' }).click()
  await expect(page.getByRole('tabpanel', { name: 'Spells' }).locator('.sheet__spell-row', { hasText: 'Spare the Dying' }).first()).toContainText('60 feet')
})

test('d: an Abyssal Tiefling sees 60 feet in the dark', async ({ page }) => {
  await open(page, seeded('play-d', 'Fighter', null, 1, { species: { name: 'Tiefling; Abyssal Legacy', source: XPHB } }))
  await expect(page.locator('body')).toContainText(/Darkvision:\s*60 ft\./)
})

for (const width of [1366, 390]) {
  test(`e: Circle Forms raises a form's AC to 13 + Wisdom at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, seeded('play-e', 'Druid', 'Circle of the Moon', 3, { wildShapeForms: [{ className: 'Druid', classSource: XPHB, forms: [{ name: 'Wolf', source: 'XMM' }] }] }))
    if (width === 390) {
      await page.getByRole('tab', { name: 'More' }).click()
      await page.getByRole('group', { name: 'More sections' }).getByRole('button', { name: 'Extras' }).click()
    } else {
      await page.getByRole('tab', { name: 'Extras' }).click()
    }
    const row = page.locator('#sheet-panel-extras').locator('.extras-tab__item', { hasText: 'Wolf' })
    await expect(row.locator('.extras-tab__cell').first()).toHaveText('16')
    await expect(row).toContainText('AC from Circle Forms')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    await row.getByRole('button', { name: 'Wolf', exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('AC 16')
  })
}

test('f: Remove level names the lost option group, not its data code', async ({ page }) => {
  await open(page, seeded('play-f', 'Warlock', null, 2, { createdAtLevel: 1, optionalFeatureChoices: [{ featureType: 'EI', choices: [{ name: 'Armor of Shadows', source: XPHB, level: 2 }] }] }))
  await page.getByRole('button', { name: 'Remove level 2', exact: true }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Remove level 2?' })
  await expect(dialog).toContainText('Eldritch Invocations: Armor of Shadows')
  await expect(dialog).not.toContainText('EI option')
})
