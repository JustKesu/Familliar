import { expect, test, type Locator, type Page } from '@playwright/test'
import { chooseLevelFeat, fillUpToBackground, finishFromBackground, levelCard, nextButton, openLevelCard, stepBar } from './wizard.ts'

/* D495: Weapon Master names one weapon the character is proficient with. Seeded at schema 81, before the field existed. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

const subject = (id: string, className: string, extra: Record<string, unknown> = {}) => ({
  schemaVersion: 81,
  id,
  name: id,
  classes: [{ className, classSource: XPHB, subclass: null, level: 4 }],
  levelOrder: Array.from({ length: 4 }, () => ({ className, classSource: XPHB })),
  createdAtLevel: 4,
  abilityScores: { method: 'roll', scores: { strength: 14, dexterity: 14, constitution: 14, intelligence: 10, wisdom: 14, charisma: 10 } },
  species: { name: 'Human', source: XPHB },
  speciesSize: 'M',
  background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
  featAsiChoices: [{ level: 4, kind: 'feat', name: 'Weapon Master', source: XPHB, chosenAbility: 'dexterity' }],
  inventory: [
    { name: 'Dagger', source: XPHB, quantity: 1, equipped: 'held' },
    { name: 'Spear', source: XPHB, quantity: 1, equipped: 'held' },
  ],
  ...extra,
})

async function open(page: Page, character: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
}

/** A phone keeps this tab under More. */
async function openFeatures(page: Page): Promise<void> {
  if (page.viewportSize()!.width < 600) await page.getByRole('tab', { name: 'More' }).click()
  await page.getByRole(page.viewportSize()!.width < 600 ? 'button' : 'tab', { name: 'Features & Traits' }).click()
}

async function openManage(page: Page): Promise<Locator> {
  await openFeatures(page)
  await page.getByRole('button', { name: 'Manage Feats', exact: true }).click()
  return page.getByRole('dialog', { name: 'Manage Feats' })
}

const weaponRow = (page: Page, name: string): Locator => page.getByRole('tabpanel', { name: 'Actions' }).locator('.sheet__action-row', { hasText: name })

for (const width of [1366, 390]) {
  test(`a: the weapon chosen in Manage Feats gets its mastery on the Actions tab and survives a reload at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, subject('wm-a', 'Monk'))
    await page.getByRole('tab', { name: 'Actions' }).click()
    await expect(weaponRow(page, 'Dagger')).toBeVisible()
    await expect(page.getByText('Mastery: Nick')).toHaveCount(0)

    const panel = await openManage(page)
    const select = panel.getByRole('combobox', { name: 'Weapon mastery' })
    await expect(select).toHaveValue('')
    await expect(select.locator('option', { hasText: 'Dagger' })).toHaveText('Dagger — Nick')
    // A Monk has Simple weapons and Light Martial ones only.
    await expect(select.locator('option', { hasText: 'Greatsword' })).toHaveCount(0)
    await select.selectOption('Dagger')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    await page.reload()
    await openFeatures(page)
    await expect(page.getByRole('tabpanel', { name: 'Features & Traits' }).getByText('Weapon mastery: Dagger')).toHaveCount(1)
    await page.getByRole('tab', { name: 'Actions' }).click()
    await expect(page.getByText('Mastery: Nick')).toHaveCount(1)
    await expect(page.getByText('Mastery: Sap')).toHaveCount(0)
  })
}

test('b: a weapon the class already mastered is not offered again', async ({ page }) => {
  await open(page, subject('wm-b', 'Fighter', { masteries: [{ name: 'Dagger' }, { name: 'Greatsword' }, { name: 'Longbow' }, { name: 'Flail' }] }))
  const select = (await openManage(page)).getByRole('combobox', { name: 'Weapon mastery' })
  await expect(select.locator('option', { hasText: 'Greatsword' })).toHaveText('Greatsword — Graze (already mastered)')
  await expect(select.locator('option', { hasText: 'Greatsword' })).toHaveJSProperty('disabled', true)
  await select.selectOption('Spear')
  await expect(select).toHaveValue('Spear')
})

test('c: the wizard asks for the weapon and lets it wait', async ({ page }) => {
  const options = { name: 'Weapon Wizard', level: 4, species: 'Orc|XPHB' }
  await page.goto('/')
  await fillUpToBackground(page, options)
  await finishFromBackground(page, options)
  await page.getByRole('button', { name: 'Edit Character' }).click()
  await stepBar(page).getByRole('button', { name: /ASI \/ Feat/ }).click()
  await openLevelCard(page, 4)
  await chooseLevelFeat(page, 4, 'Weapon Master')
  await levelCard(page, 4).getByRole('combobox', { name: 'Level 4 ability', exact: true }).selectOption('strength')
  await expect(nextButton(page)).toBeEnabled()
  const select = levelCard(page, 4).getByRole('combobox', { name: 'Weapon mastery' })
  await expect(select.locator('option', { hasText: 'already mastered' })).toHaveCount(4)
  await select.selectOption('Whip')
  await expect(select).toHaveValue('Whip')
  await expect(nextButton(page)).toBeEnabled()
})
