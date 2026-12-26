import { expect, test, type Page } from '@playwright/test'

/* Bonuses that exist only in feature text, and D469 (0 hit points). Seeded at schema 61. */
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
    // DEX 14 (+2), INT 10 (+0), WIS 16 (+3), CHA 14 (+2).
    abilityScores: { method: 'roll', scores: { strength: 10, dexterity: 14, constitution: 12, intelligence: 10, wisdom: 16, charisma: 14 } },
    species: { name: 'Human', source: XPHB },
    speciesSize: 'M',
    background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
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

const cleric = (id: string, extra: Record<string, unknown> = {}) =>
  seeded(id, 'Cleric', null, 7, {
    classSkills: ['insight', 'medicine'],
    classFeatureChoices: [
      { className: 'Cleric', classSource: XPHB, featureName: 'Divine Order', grantedAtLevel: 1, optionName: 'Thaumaturge' },
      { className: 'Cleric', classSource: XPHB, featureName: 'Blessed Strikes', grantedAtLevel: 7, optionName: 'Potent Spellcasting' },
    ],
    spellChoices: [{ className: 'Cleric', classSource: XPHB, spells: ['Sacred Flame', 'Bless'].map((name) => ({ name, source: XPHB })) }],
    maxHpOverride: 20,
    currentHp: 10,
    ...extra,
  })

test('a: Cleric 7 adds Wisdom to Religion (Thaumaturge) and to Sacred Flame (Potent Spellcasting)', async ({ page }) => {
  await open(page, cleric('hunt-a'))
  await expect(page.getByRole('button', { name: /^Roll Religion/ })).toHaveText('+3')
  await expect(page.getByRole('button', { name: /^Roll Nature/ })).toHaveText('+0')
  await page.getByRole('tab', { name: 'Spells' }).click()
  const row = page.getByRole('tabpanel', { name: 'Spells' }).locator('.sheet__spell-row', { has: page.locator('.sheet__spell-name', { hasText: /^Sacred Flame$/ }) })
  await expect(row.locator('.sheet__spell-effect')).toContainText('2d8 + 3')
  await page.getByRole('tab', { name: 'Actions' }).click()
  await expect(page.getByRole('tabpanel', { name: 'Actions' }).locator('.sheet__action-row', { hasText: 'Sacred Flame' }).first()).toContainText('2d8 + 3')
})

test('b: dropping to 0 hit points ends Concentration; leftover damage equal to the maximum is death', async ({ page }) => {
  await open(page, cleric('hunt-b', { play: { concentratingOn: { name: 'Bless', source: XPHB } } }))
  const hp = page.getByRole('group', { name: 'Damage and healing' })
  const drop = page.getByRole('button', { name: 'Drop concentration' })
  await expect(drop).toBeVisible()
  await hp.getByRole('spinbutton', { name: 'Amount' }).fill('29')
  await hp.getByRole('button', { name: 'Damage' }).click()
  await expect(drop).toHaveCount(0)
  const deathSaves = page.getByRole('group', { name: 'Death saving throws' })
  await expect(deathSaves.getByRole('button', { name: 'Roll death save' })).toBeVisible()
  await hp.getByRole('spinbutton', { name: 'Amount' }).fill('10')
  await hp.getByRole('button', { name: 'Heal' }).click()
  await hp.getByRole('spinbutton', { name: 'Amount' }).fill('30')
  await hp.getByRole('button', { name: 'Damage' }).click()
  await expect(deathSaves).toContainText('Dead')
})

test('c: Champion 7 with Blind Fighting as the extra style has Blindsight and lists the style in Manage Feats', async ({ page }) => {
  await open(
    page,
    seeded('hunt-c', 'Fighter', 'Champion', 7, {
      classSkills: ['perception', 'survival'],
      fightingStyles: [{ name: 'Defense', source: XPHB, className: 'Fighter', classSource: XPHB }],
      optionalFeatureChoices: [{ featureType: 'FS:C', choices: [{ name: 'Blind Fighting', source: XPHB, level: 7 }] }],
    }),
  )
  await expect(page.locator('.sheet__senses-card')).toContainText('Blindsight: 10 ft.')
  await page.getByRole('tab', { name: 'Features' }).click()
  await page.getByRole('button', { name: 'Manage Feats' }).click()
  await expect(page.getByRole('region', { name: 'My Feats' })).toContainText('Blind Fighting')
})

test('d: a Long Rest ends temporary hit points', async ({ page }) => {
  await open(page, cleric('hunt-d', { play: { temporaryHitPoints: 7 } }))
  await expect(page.locator('.sheet__temporary-hit-points')).toHaveText('7')
  await page.getByRole('button', { name: 'Long Rest', exact: true }).click()
  await expect(page.locator('.sheet__temporary-hit-points')).toHaveText('—')
})
