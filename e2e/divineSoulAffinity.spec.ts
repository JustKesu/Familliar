import { expect, test, type Locator, type Page } from '@playwright/test'
import { chooseButton, expectStep, next, nextButton, select, takeStartingEquipment, wizardNav } from './wizard.ts'

/* D460: Divine Soul's affinity picks the one spell Divine Magic grants. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'
const refs = (names: string[]) => names.map((name) => ({ name, source: XPHB }))

const affinityGroup = (page: Page): Locator => page.getByRole('group', { name: /^Affinity \(Divine Soul\)/ })
const panel = (page: Page): Locator => page.getByRole('tabpanel', { name: 'Spells' })
// The 1st Level section only: a spell repeats as an upcast row in the higher ones.
const spellRow = (page: Page, name: string): Locator =>
  panel(page).getByRole('region', { name: '1st Level', exact: true }).locator('.sheet__spell-row', { has: page.locator('.sheet__spell-name', { hasText: new RegExp(`^${name}$`) }) })

async function storedAll(page: Page): Promise<Record<string, unknown>[]> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]'), STORAGE_KEY)
}

// Leaves the affinity spells unpicked, so a row for one can only come from the affinity.
async function fillSpells(page: Page): Promise<void> {
  const addSpells = page.getByRole('region', { name: 'Add Spells' })
  for (const [label, button] of [
    ['Cantrips', /^Add /],
    ['Prepared', /^Prepare (?!Bane|Bless|Cure Wounds|Inflict Wounds|Protection from Evil)/],
  ] as const) {
    const counter = page.locator('.manage-spells__counter', { hasText: new RegExp(`^${label}:`) })
    if ((await counter.count()) === 0) continue
    for (;;) {
      const [, have, max] = (await counter.innerText()).match(/(\d+)\/(\d+)/)!.map(Number)
      if (have! >= max!) break
      await addSpells.getByRole('button', { name: button, disabled: false }).first().click()
      await expect(counter).toHaveText(new RegExp(`^${label}: ${have! + 1}/`))
    }
  }
}

async function openSheet(page: Page, character: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
  await page.getByRole('tab', { name: 'Spells' }).click()
}

const AFFINITY_SPELL_NAMES = ['Cure Wounds', 'Inflict Wounds', 'Bless', 'Bane', 'Protection from Evil and Good']

async function expectAffinitySpells(page: Page, expected: string[]): Promise<void> {
  for (const name of AFFINITY_SPELL_NAMES) await expect(spellRow(page, name)).toHaveCount(expected.includes(name) ? 1 : 0)
}

function sorcerer(id: string, schemaVersion: number, level: number, subclass: string | null, extra: Record<string, unknown> = {}) {
  return {
    schemaVersion,
    id,
    name: id,
    classes: [{ className: 'Sorcerer', classSource: XPHB, subclass, level }],
    levelOrder: Array.from({ length: level }, () => ({ className: 'Sorcerer', classSource: XPHB })),
    createdAtLevel: level,
    abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 14, constitution: 13, intelligence: 10, wisdom: 12, charisma: 15 } },
    species: { name: 'Human', source: XPHB },
    speciesSize: 'M',
    background: { name: 'Acolyte', source: XPHB, skillProficiencies: ['insight', 'religion'], toolProficiency: "Calligrapher's Supplies" },
    classSkills: ['arcana', 'deception'],
    hitPointLevels: Array.from({ length: level - 1 }, (_, index) => ({ level: index + 2, kind: 'average', dieResult: 4 })),
    spellChoices: [{ className: 'Sorcerer', classSource: XPHB, spells: refs(['Fire Bolt', 'Light', 'Mage Hand', 'Prestidigitation', 'Shield', 'Sleep', 'Burning Hands', 'Magic Missile']) }],
    optionalFeatureChoices: [{ featureType: 'MM', choices: refs(['Careful Spell', 'Distant Spell']) }],
    ...extra,
  }
}

/** Walks the level up from the sheet to Save, choosing Divine Soul and `affinity` where asked. */
async function levelUp(page: Page, button: string, saveLevel: number, affinity: RegExp): Promise<void> {
  await page.locator('.sheet__level-up').click()
  await page.getByRole('dialog', { name: 'Level up which class?' }).getByRole('button', { name: button, exact: true }).click()
  await expect(page).toHaveURL(/\/level-up/)
  const current = page.locator('[aria-current="step"]')
  let asked = false
  for (let i = 0; i < 12; i++) {
    const step = (await current.textContent()) ?? ''
    if (/Review and save/.test(step)) break
    if (/Class/.test(step)) await chooseButton(page, 'Divine Soul', 'XGE').click()
    if (/Proficiencies/.test(step)) {
      asked = true
      await expect(nextButton(page)).toBeDisabled()
      await affinityGroup(page).getByRole('radio', { name: affinity }).check()
    }
    if (/Ability score/i.test(step)) await chooseButton(page, 'Alert').click()
    if (/Spells/.test(step)) await fillSpells(page)
    if (/Hit points/.test(step)) await page.getByRole('radiogroup', { name: `Level ${saveLevel} hit points method`, exact: true }).getByRole('radio', { name: /^Average/ }).check()
    await next(page)
    await expect(current).not.toHaveText(step)
  }
  expect(asked).toBe(true)
  await wizardNav(page).getByRole('button', { name: `Save level ${saveLevel}` }).click()
  await expect(page).not.toHaveURL(/\/level-up/)
  await page.getByRole('tab', { name: 'Spells' }).click()
}

test('D460 a: a new Sorcerer 3 Divine Soul must pick an affinity; Law gives Bless only, Edit to Evil gives Inflict Wounds only', async ({ page }) => {
  await page.goto('/#/new')
  await expectStep(page, 'Class and level')
  await page.getByLabel('Character name').fill('Divine Sorcerer')
  await select(page, 'Class').selectOption('Sorcerer|XPHB')
  await select(page, 'Level').selectOption('3')
  await page.getByRole('checkbox', { name: 'Arcana', exact: true }).check()
  await page.getByRole('checkbox', { name: 'Deception', exact: true }).check()
  await chooseButton(page, 'Divine Soul', 'XGE').click()
  await next(page)
  await expectStep(page, 'Species')
  await select(page, 'Species').selectOption('Dwarf|XPHB')
  await next(page)
  await expectStep(page, 'Background')
  await page.getByRole('radio', { name: 'Acolyte (XPHB)' }).check()
  await select(page, '+2').selectOption('charisma')
  await select(page, '+1').selectOption('wisdom')
  await next(page)
  await expectStep(page, 'Proficiencies')
  await page.getByRole('checkbox', { name: 'Dwarvish (XPHB)' }).check()
  await page.getByRole('checkbox', { name: 'Elvish (XPHB)' }).check()
  await expect(nextButton(page)).toBeDisabled()
  await expect(affinityGroup(page).getByRole('radio')).toHaveCount(5)
  await affinityGroup(page).getByRole('radio', { name: 'Law (Bless)' }).check()
  await expect(nextButton(page)).toBeEnabled()
  await next(page)
  await expectStep(page, 'Ability scores')
  for (const [ability, score] of [['Strength', '8'], ['Dexterity', '14'], ['Constitution', '13'], ['Intelligence', '10'], ['Wisdom', '12'], ['Charisma', '15']] as const) {
    await select(page, ability).selectOption({ label: score })
  }
  await next(page)
  await expectStep(page, 'Spells')
  await fillSpells(page)
  await next(page)
  await expectStep(page, 'Metamagic')
  const toggle = page.getByRole('button', { name: /^Metamagic/, expanded: false })
  if ((await toggle.count()) > 0) await toggle.click()
  for (const name of ['Careful Spell', 'Distant Spell']) await chooseButton(page, name).click()
  await next(page)
  await expectStep(page, 'Hit points')
  await page.getByRole('button', { name: /Use the average/ }).click()
  await next(page)
  await expectStep(page, 'Starting equipment')
  await takeStartingEquipment(page)
  await next(page)
  await expectStep(page, 'Review and save')
  await wizardNav(page).getByRole('button', { name: 'Create character' }).click()
  await expect(page).toHaveURL(/#\/character\/[^/]+$/)
  expect((await storedAll(page))[0]!['divineSoulAffinity']).toBe('Law')
  await page.getByRole('tab', { name: 'Spells' }).click()
  await expectAffinitySpells(page, ['Bless'])

  await page.getByRole('button', { name: 'Edit character' }).click()
  await expectStep(page, 'Class and level')
  for (let steps = 0; steps < 6 && !(await page.locator('[aria-current="step"]').textContent())?.includes('Proficiencies'); steps++) await next(page)
  await expect(affinityGroup(page).getByRole('radio', { name: 'Law (Bless)' })).toBeChecked()
  await affinityGroup(page).getByRole('radio', { name: 'Evil (Inflict Wounds)' }).check()
  const save = wizardNav(page).getByRole('button', { name: 'Save changes' })
  for (let steps = 0; steps < 8 && !(await save.isVisible()); steps++) await next(page)
  await save.click()
  await expect(page).toHaveURL(/#\/character\/[^/]+$/)
  expect((await storedAll(page))[0]!['divineSoulAffinity']).toBe('Evil')
  await page.getByRole('tab', { name: 'Spells' }).click()
  await expectAffinitySpells(page, ['Inflict Wounds'])
})

test('D460 b: Sorcerer 2 → 3 taking Divine Soul asks for the affinity; Chaos gives Bane only', async ({ page }) => {
  await openSheet(page, sorcerer('d460-b', 76, 2, null))
  await levelUp(page, 'Sorcerer 2 → 3', 3, /^Chaos/)
  expect((await storedAll(page))[0]!['divineSoulAffinity']).toBe('Chaos')
  await expectAffinitySpells(page, ['Bane'])
})

test('D460 c: a schema-75 Divine Soul loads with no affinity spell and the note; the next level up asks', async ({ page }) => {
  await openSheet(page, sorcerer('d460-c', 75, 4, 'Divine Soul', { featAsiChoices: [] }))
  await expect(panel(page)).toContainText('Divine Soul affinity not chosen yet')
  await expect(spellRow(page, 'Shield')).toHaveCount(1)
  await expectAffinitySpells(page, [])
  await levelUp(page, 'Sorcerer 4 → 5', 5, /^Neutrality/)
  await expectAffinitySpells(page, ['Protection from Evil and Good'])
  await expect(panel(page)).not.toContainText('Divine Soul affinity not chosen yet')
})

test('D460 d: Remove level 3 lists and drops the affinity with the subclass', async ({ page }) => {
  await openSheet(page, sorcerer('d460-d', 76, 3, 'Divine Soul', { createdAtLevel: 1, divineSoulAffinity: 'Good' }))
  await expectAffinitySpells(page, ['Cure Wounds'])
  await page.getByRole('button', { name: 'Remove level 3', exact: true }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Remove level 3?' })
  await expect(dialog.locator('li', { hasText: 'Divine Soul affinity: Good' })).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Remove level', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect((await storedAll(page))[0]!['divineSoulAffinity']).toBeUndefined()
})

test('D460 e: at 390x844 the affinity choice fits the width', async ({ page }) => {
  await openSheet(page, sorcerer('d460-e', 76, 3, 'Divine Soul'))
  await page.locator('.sheet__level-up').click()
  await page.getByRole('dialog', { name: 'Level up which class?' }).getByRole('button', { name: 'Sorcerer 3 → 4', exact: true }).click()
  await expect(page).toHaveURL(/\/level-up/)
  // The wizard's own code may still be on its way (D497), and the loop below only looks at what is already there.
  await expect(nextButton(page)).toBeVisible()
  for (let steps = 0; steps < 3 && (await affinityGroup(page).count()) === 0; steps++) await next(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(affinityGroup(page)).toBeVisible()
  const box = (await affinityGroup(page).boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  expect(await affinityGroup(page).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

const swapSelect = (page: Page): Locator => page.getByRole('combobox', { name: /^Affinity spell/ })

test('D465 a: Manage Spells swaps Bless for a Cleric spell of a castable level, and back', async ({ page }) => {
  await openSheet(page, sorcerer('d465-a', 78, 5, 'Divine Soul', { divineSoulAffinity: 'Law' }))
  await expectAffinitySpells(page, ['Bless'])
  await page.getByRole('button', { name: 'Manage Spells' }).click()
  await expect(swapSelect(page).locator('option', { hasText: /^Spirit Guardians$/ })).toHaveCount(1)
  // Not offered: a Sorcerer-only spell, a Cleric cantrip, a level above the slots of Sorcerer 5.
  for (const name of ['Fireball', 'Sacred Flame', 'Guardian of Faith']) await expect(swapSelect(page).locator('option', { hasText: name })).toHaveCount(0)
  await swapSelect(page).selectOption({ label: 'Healing Word' })
  await expect.poll(async () => (await storedAll(page))[0]!['divineSoulSpell']).toEqual({ name: 'Healing Word', source: XPHB, grantedAtLevel: 5 })
  await page.keyboard.press('Escape')
  await expect(spellRow(page, 'Healing Word')).toHaveCount(1)
  await expectAffinitySpells(page, [])

  await page.reload()
  await page.getByRole('tab', { name: 'Spells' }).click()
  await expect(spellRow(page, 'Healing Word')).toHaveCount(1)
  await page.getByRole('button', { name: 'Manage Spells' }).click()
  await swapSelect(page).selectOption({ label: 'Bless' })
  await page.keyboard.press('Escape')
  await expectAffinitySpells(page, ['Bless'])
  expect((await storedAll(page))[0]!['divineSoulSpell']).toBeUndefined()
})

test('D465 b: the swap goes with its level; Sorcerer 3 has none to offer', async ({ page }) => {
  await openSheet(page, sorcerer('d465-b', 78, 4, 'Divine Soul', { createdAtLevel: 1, divineSoulAffinity: 'Law', divineSoulSpell: { name: 'Aid', source: XPHB, grantedAtLevel: 4 } }))
  await expectAffinitySpells(page, [])
  await page.getByRole('button', { name: 'Remove level 4', exact: true }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Remove level 4?' })
  await expect(dialog.locator('li', { hasText: 'Divine Soul affinity spell: Aid' })).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Remove level', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expectAffinitySpells(page, ['Bless'])
  await page.getByRole('button', { name: 'Manage Spells' }).click()
  await expect(page.getByRole('region', { name: 'Prepared Spells' })).toBeVisible()
  await expect(swapSelect(page)).toHaveCount(0)
})

test('D465 c: the level up Spells step offers the swap and saves it; at 390x844 it fits', async ({ page }) => {
  await openSheet(page, sorcerer('d465-c', 78, 4, 'Divine Soul', { divineSoulAffinity: 'Law', featAsiChoices: [] }))
  await page.locator('.sheet__level-up').click()
  await page.getByRole('dialog', { name: 'Level up which class?' }).getByRole('button', { name: 'Sorcerer 4 → 5', exact: true }).click()
  await expect(page).toHaveURL(/\/level-up/)
  const current = page.locator('[aria-current="step"]')
  for (let i = 0; i < 12; i++) {
    const step = (await current.textContent()) ?? ''
    if (/Review and save/.test(step)) break
    if (/Spells/.test(step)) {
      await page.setViewportSize({ width: 390, height: 844 })
      const box = (await swapSelect(page).boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(390)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await page.setViewportSize({ width: 1280, height: 720 })
      await swapSelect(page).selectOption({ label: 'Spirit Guardians' })
      await fillSpells(page)
    }
    if (/Hit points/.test(step)) await page.getByRole('radiogroup', { name: 'Level 5 hit points method', exact: true }).getByRole('radio', { name: /^Average/ }).check()
    await next(page)
    await expect(current).not.toHaveText(step)
  }
  await wizardNav(page).getByRole('button', { name: 'Save level 5' }).click()
  await expect(page).not.toHaveURL(/\/level-up/)
  expect((await storedAll(page))[0]!['divineSoulSpell']).toEqual({ name: 'Spirit Guardians', source: XPHB, grantedAtLevel: 5 })
  await page.getByRole('tab', { name: 'Spells' }).click()
  await expect(panel(page).getByRole('region', { name: '3rd Level', exact: true }).locator('.sheet__spell-name', { hasText: /^Spirit Guardians$/ })).toHaveCount(1)
  await expectAffinitySpells(page, [])
})
