import { expect, test, type Locator, type Page } from '@playwright/test'

/* F-SC (D449): fixes from the sheet-calc bug hunt. Seeded as in reviewF34.spec.ts. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'
const SCORES = { strength: 15, dexterity: 14, constitution: 13, intelligence: 10, wisdom: 16, charisma: 12 }

function seeded(id: string, classes: [string, string | null, number][], extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 61,
    id,
    name: id,
    classes: classes.map(([className, subclass, level]) => ({ className, classSource: XPHB, subclass, level })),
    levelOrder: classes.flatMap(([className, , level]) => Array.from({ length: level }, () => ({ className, classSource: XPHB }))),
    createdAtLevel: 1,
    abilityScores: { method: 'roll', scores: SCORES },
    species: { name: 'Human', source: XPHB },
    speciesSize: 'M',
    spellChoices: [],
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

const score = (page: Page, ability: string): Locator => page.locator(`.ability-card[data-ability="${ability}"]:visible .ability-card__score`)

async function expectBreakdown(page: Page, button: string, dialog: string, text: string): Promise<void> {
  await page.getByRole('button', { name: button, exact: true }).click()
  await expect(page.getByRole('dialog', { name: dialog, exact: true })).toContainText(text)
  await page.keyboard.press('Escape')
}

test('F-SC a: Paladin 2 / Cleric 3 shows the Cleric table\'s 2 Channel Divinity uses', async ({ page }) => {
  await open(page, seeded('fsc-a', [['Paladin', null, 2], ['Cleric', null, 3]]))
  await page.getByRole('tab', { name: 'Actions' }).click()
  const counter = page.getByRole('tabpanel', { name: 'Actions' }).getByRole('group', { name: 'Channel Divinity uses', exact: true }).first()
  // XPHB Cleric table, level 3: Channel Divinity 2.
  await expect(counter.getByRole('button')).toHaveCount(2)
})

test('F-SC b: STR 20 — Manage Feats does not offer Strength for a half-feat', async ({ page }) => {
  // Rolled 18 + ASI +2 = 20.
  await open(page, seeded('fsc-b', [['Fighter', null, 4]], { abilityScores: { method: 'roll', scores: { ...SCORES, strength: 18 } }, featAsiChoices: [{ level: 4, kind: 'asi', increases: { strength: 2 } }] }))
  await expect(score(page, 'strength')).toHaveText('20')
  await page.getByRole('tab', { name: 'Features & Traits' }).click()
  await page.getByRole('button', { name: 'Manage Feats', exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'Manage Feats' })
  await panel.getByRole('region', { name: 'Add Feats' }).getByRole('searchbox', { name: 'Search feats' }).fill('Athlete')
  await panel.getByRole('region', { name: 'Add Feats' }).getByRole('button', { name: 'Add Athlete', exact: true }).click()
  const athlete = panel.getByRole('region', { name: 'My Feats' }).locator('.manage-spells__row', { hasText: 'Athlete' }).first()
  const ability = athlete.getByRole('combobox', { name: 'Ability', exact: true })
  await expect(ability.locator('option[value="strength"]')).toHaveJSProperty('disabled', true)
  await expect(ability.locator('option[value="dexterity"]')).toHaveJSProperty('disabled', false)
})

for (const [label, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['390x844', { width: 390, height: 844 }],
] as const) {
  test.describe(label, () => {
    test.use({ viewport })
    test(`F-SC c (${label}): Barbarian 20 — STR and CON 4 above the stored scores, the breakdown names Primal Champion`, async ({ page }) => {
      await open(page, seeded(`fsc-c-${label}`, [['Barbarian', null, 20]]))
      await expect(score(page, 'strength')).toHaveText(String(SCORES.strength + 4))
      await expect(score(page, 'constitution')).toHaveText(String(SCORES.constitution + 4))
      await expect(score(page, 'dexterity')).toHaveText(String(SCORES.dexterity))
      await expectBreakdown(page, 'Strength score breakdown', 'Strength', 'Primal Champion')
    })
  })
}

test('F-SC d: Gloom Stalker 3 — initiative adds the WIS modifier as "Dread Ambusher"', async ({ page }) => {
  await open(page, seeded('fsc-d', [['Ranger', 'Gloom Stalker', 3]]))
  // DEX 14 (+2) + WIS 16 (+3).
  await expect(page.getByRole('button', { name: 'Roll initiative' })).toHaveText('+5')
  await expectBreakdown(page, 'Initiative breakdown', 'Initiative', 'Dread Ambusher')
})

test('F-SC e: CON 3 Wizard 3 — every level gives at least 1 hit point', async ({ page }) => {
  await open(page, seeded('fsc-e', [['Wizard', null, 3]], { abilityScores: { method: 'roll', scores: { ...SCORES, constitution: 3 } } }))
  // d6, CON -4: level 1 max(1, 6-4) = 2, levels 2-3 max(1, 4-4) = 1 each.
  const expected = Math.max(1, 6 - 4) + 2 * Math.max(1, 4 - 4)
  await expect(page.locator('.sheet__hit-points-value').first()).toContainText(`/ ${expected}`)
  await expectBreakdown(page, 'Hit points details', 'Hit Points', 'minimum 1 hit point per level')
})
