import { expect, test, type Locator, type Page } from '@playwright/test'

/* F-SA (D453): fixes from the sheet-actions bug hunt. Seeded as in fixesFSC.spec.ts. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'
const SCORES = { strength: 16, dexterity: 14, constitution: 13, intelligence: 13, wisdom: 14, charisma: 16 }

function seeded(id: string, classes: [string, string | null, number][], extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 73,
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

async function stored(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0], STORAGE_KEY)
}

const actions = (page: Page): Locator => page.getByRole('tabpanel', { name: 'Actions' })
const row = (page: Page, name: string): Locator => actions(page).locator('.sheet__action-row', { has: page.getByRole('button', { name: `${name} breakdown`, exact: true }) })
const filter = (page: Page, name: string): Promise<void> => actions(page).getByRole('group', { name: 'Filter actions' }).getByRole('button', { name, exact: true }).click()
const spells = (names: string[]) => names.map((name) => ({ name, source: XPHB }))

test('F-SA a: Kensei Longbow attacks with DEX even though STR is higher', async ({ page }) => {
  await open(
    page,
    seeded('fsa-a', [['Monk', 'Way of the Kensei', 3]], {
      kenseiWeapons: [{ name: 'Longsword', level: 3 }, { name: 'Longbow', level: 3 }],
      inventory: [{ name: 'Longbow', source: XPHB, quantity: 1, equipped: 'held' }],
    }),
  )
  await page.getByRole('tab', { name: 'Actions' }).click()
  // DEX 14 (+2) + PB 2; STR 16 (+3) would make it +5. The Longbow's 1d8 beats the Monk 3 Martial Arts d6.
  await expect(page.getByRole('button', { name: 'Roll Longbow to hit' })).toHaveText('+4')
  await expect(page.getByRole('button', { name: 'Roll Longbow damage' })).toContainText('1d8 + 2')
})

test('F-SA b: Warlock 5 / Wizard 1 — Ascendant Step Levitate has the Warlock DC', async ({ page }) => {
  await open(
    page,
    seeded('fsa-b', [['Warlock', null, 5], ['Wizard', null, 1]], {
      optionalFeatureChoices: [{ featureType: 'EI', choices: [{ name: 'Ascendant Step', source: XPHB, level: 5 }] }],
    }),
  )
  await page.getByRole('tab', { name: 'Actions' }).click()
  // CHA 16 (+3) + PB 3 (level 6) + 8; the Wizard's INT 13 would give DC 12.
  await expect(row(page, 'Levitate').locator('.sheet__action-to-hit')).toContainText('DC 14')
})

test('F-SA c: two split Daggers — Attack with on one leaves the other, and a reload keeps it', async ({ page }) => {
  const dagger = { name: 'Dagger', source: XPHB, quantity: 1, equipped: 'held' }
  await open(page, seeded('fsa-c', [['Fighter', null, 1]], { abilityScores: { method: 'roll', scores: { ...SCORES, dexterity: 12 } }, inventory: [dagger, dagger] }))
  await page.getByRole('tab', { name: 'Actions' }).click()
  const toHit = page.getByRole('button', { name: 'Roll Dagger to hit' })
  // STR 16 (+3) + PB 2 by default; DEX 12 (+1) + PB 2 once picked.
  await expect(toHit).toHaveText(['+5', '+5'])
  await page.getByRole('combobox', { name: 'Attack ability for Dagger' }).first().selectOption('dexterity')
  await expect(toHit).toHaveText(['+3', '+5'])
  await page.reload()
  await page.getByRole('tab', { name: 'Actions' }).click()
  await expect(toHit).toHaveText(['+3', '+5'])
  const inventory = (await stored(page))['inventory'] as Record<string, unknown>[]
  expect(inventory.map((item) => item['attackAbility'])).toEqual(['dexterity', undefined])
})

for (const [label, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['390x844', { width: 390, height: 844 }],
] as const) {
  test.describe(label, () => {
    test.use({ viewport })
    test(`F-SA d (${label}): Hellish Rebuke under Reaction, Spiritual Weapon under Bonus Action, neither under Action`, async ({ page }) => {
      await open(
        page,
        seeded(`fsa-d-${label}`, [['Warlock', null, 3], ['Cleric', null, 3]], {
          spellChoices: [
            { className: 'Warlock', classSource: XPHB, spells: spells(['Hellish Rebuke']) },
            { className: 'Cleric', classSource: XPHB, spells: spells(['Spiritual Weapon']) },
          ],
        }),
      )
      await page.getByRole('tab', { name: 'Actions' }).click()
      const table = actions(page).getByRole('table')
      await expect(row(page, 'Hellish Rebuke')).toHaveCount(1)
      await expect(row(page, 'Spiritual Weapon')).toHaveCount(1)

      await filter(page, 'Reaction')
      await expect(row(page, 'Hellish Rebuke')).toHaveCount(1)
      await expect(row(page, 'Spiritual Weapon')).toHaveCount(0)
      await expect(row(page, 'Unarmed Strike')).toHaveCount(0)

      await filter(page, 'Bonus Action')
      await expect(row(page, 'Spiritual Weapon')).toHaveCount(1)
      await expect(row(page, 'Hellish Rebuke')).toHaveCount(0)
      await expect(row(page, 'Unarmed Strike')).toHaveCount(0)

      await filter(page, 'Action')
      await expect(table).toBeVisible()
      await expect(row(page, 'Unarmed Strike')).toHaveCount(1)
      await expect(row(page, 'Hellish Rebuke')).toHaveCount(0)
      await expect(row(page, 'Spiritual Weapon')).toHaveCount(0)

      await filter(page, 'Other')
      await expect(table).toHaveCount(0)
    })
  })
}

test('F-SA e: a Hit Die roll below 1 shows total 1 in the toast and the history', async ({ page }) => {
  // CON 3 (−4): a d6 never totals above 2, and Math.random 0 rolls a 1.
  await open(page, seeded('fsa-e', [['Wizard', null, 3]], { abilityScores: { method: 'roll', scores: { ...SCORES, constitution: 3 } }, currentHp: 1 }))
  await page.evaluate(() => {
    Math.random = () => 0
  })
  await page.getByRole('button', { name: 'Short Rest', exact: true }).click()
  await page.getByRole('dialog', { name: 'Short Rest' }).getByRole('button', { name: 'Roll Wizard hit die' }).click()
  const toast = page.locator('.roll-toast')
  await expect(toast.locator('.roll-toast__total')).toHaveText('1')
  await expect(toast).toContainText('(minimum 1)')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Rolls', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Roll history' })).toContainText('1 − 4 = -3 → 1 (minimum 1)')
})
