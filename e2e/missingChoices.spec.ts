import { expect, test, type Page } from '@playwright/test'
import { expectStep, next, nextButton, wizardNav } from './wizard.ts'

/* D463: Mystic Arcanum, the Champion's second Fighting Style and Blessed Strikes. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

function seeded(id: string, className: string, level: number, subclass: string | null, extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 77,
    id,
    name: id,
    classes: [{ className, classSource: XPHB, subclass, level }],
    levelOrder: Array.from({ length: level }, () => ({ className, classSource: XPHB })),
    createdAtLevel: 1,
    abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 } },
    species: { name: 'Dwarf', source: XPHB },
    background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
    abilityBonus: { strength: 2, constitution: 1 },
    languages: [{ name: 'Common', source: XPHB, grantedBy: 'automatic' }],
    hitPointLevels: Array.from({ length: level - 1 }, (_, index) => ({ level: index + 2, kind: 'average', dieResult: 5 })),
    currentHp: 10,
    ...extra,
  }
}

async function open(page: Page, hash: string, character: object): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/${hash}`)
}

const stored = (page: Page): Promise<Record<string, any>> => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0], STORAGE_KEY)

/** Walks from the Class step to Save; steps a level opens but does not need a pick on are passed. */
async function finishLevelUp(page: Page, level: number): Promise<void> {
  const save = wizardNav(page).getByRole('button', { name: `Save level ${level}` })
  const average = page.getByRole('radiogroup', { name: `Level ${level} hit points method`, exact: true }).getByRole('radio', { name: /^Average/ })
  for (let step = 0; step < 8 && !(await save.isVisible()); step++) {
    if (await average.isVisible()) await average.check()
    await next(page)
  }
  await save.click()
  await expect(page).not.toHaveURL(/level-up/)
}

const arcanum = (spellLevel: number, grantedAtLevel: number, optionName: string) => ({
  className: 'Warlock',
  classSource: XPHB,
  featureName: `Mystic Arcanum (level ${spellLevel} spell)`,
  grantedAtLevel,
  optionName,
  optionSource: XPHB,
})
const row = (page: Page, name: string) => page.getByRole('button', { name: `Choose ${name}`, exact: true })

test('Cleric 7 chooses one Blessed Strikes option; the sheet shows only that one', async ({ page }) => {
  await open(
    page,
    '#/character/Klara/level-up',
    seeded('Klara', 'Cleric', 6, 'Life Domain', {
      classSkills: ['history', 'insight'],
      classFeatureChoices: [{ className: 'Cleric', classSource: XPHB, featureName: 'Divine Order', grantedAtLevel: 1, optionName: 'Protector' }],
    }),
  )
  await expectStep(page, 'Class and level')
  await expect(page.getByRole('heading', { name: 'Blessed Strikes (level 7)' })).toBeVisible()
  await expect(nextButton(page)).toBeDisabled()
  await row(page, 'Potent Spellcasting').click()
  await expect(nextButton(page)).toBeEnabled()
})

test('a Cleric 7 made before the choice existed sees that Blessed Strikes is not chosen, and neither option as granted', async ({ page }) => {
  await open(page, '#/character/Klara', seeded('Klara', 'Cleric', 7, 'Life Domain'))
  await page.getByRole('tab', { name: 'Features & Traits' }).click()
  const features = page.getByRole('tabpanel')
  await expect(features.getByText('Blessed Strikes', { exact: true }).first()).toBeVisible()
  await expect(features.getByText('Not chosen yet').first()).toBeVisible()
  await expect(features.getByText('Divine Strike', { exact: true })).toHaveCount(0)
})

test('Champion 7 chooses a second Fighting Style, not the one the Fighter has', async ({ page }) => {
  await open(
    page,
    '#/character/Boris/level-up',
    seeded('Boris', 'Fighter', 6, 'Champion', {
      classSkills: ['acrobatics', 'perception'],
      masteries: ['Longsword', 'Greatsword', 'Handaxe', 'Battleaxe'].map((name) => ({ name })),
      fightingStyles: [{ className: 'Fighter', classSource: XPHB, name: 'Archery', source: XPHB }],
    }),
  )
  await expectStep(page, 'Class and level')
  await expect(nextButton(page)).toBeDisabled()
  await expect(page.getByText('Already have it from Fighter.')).toBeVisible()
  await row(page, 'Defense').click()
  await finishLevelUp(page, 7)
  expect((await stored(page)).optionalFeatureChoices).toEqual([{ featureType: 'FS:C', choices: [{ name: 'Defense', source: XPHB, level: 7 }] }])

  await page.getByRole('button', { name: 'Remove level 7' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('Defense')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove level', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Remove level 6' })).toBeVisible()
  expect((await stored(page)).optionalFeatureChoices ?? []).toEqual([])
})

const warlock = (level: number, choices: object[]) =>
  seeded('Vera', 'Warlock', level, 'Fiend Patron', { classSkills: ['arcana', 'deception'], classFeatureChoices: choices })

test('Warlock 11 owes a level 6 arcanum on the Class step', async ({ page }) => {
  await open(page, '#/character/Vera/level-up', warlock(10, []))
  await expectStep(page, 'Class and level')
  await expect(nextButton(page)).toBeDisabled()
  await expect(page.getByText('Choose a level 6 spell.')).toBeVisible()
  await row(page, 'Circle of Death').click()
  await expect(nextButton(page)).toBeEnabled()
})

test('Warlock 14 may replace one arcanum, and only one', async ({ page }) => {
  await open(page, '#/character/Vera/level-up', warlock(13, [arcanum(6, 11, 'Circle of Death'), arcanum(7, 13, 'Plane Shift')]))
  await expectStep(page, 'Class and level')
  await page.getByRole('button', { name: 'Replace Circle of Death' }).click()
  await expect(nextButton(page)).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Replace Plane Shift' })).toHaveCount(0)
  await row(page, 'True Seeing').click()
  await expect(nextButton(page)).toBeEnabled()
  await page.getByRole('button', { name: 'Keep Circle of Death' }).click()
  await expect(page.getByRole('button', { name: 'Replace Plane Shift' })).toBeVisible()
})

for (const width of [1280, 390]) {
  test(`the arcanum is on the Spells tab with its own use per Long Rest and no slot cast, and under its feature (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, '#/character/Vera', warlock(11, [arcanum(6, 11, 'Circle of Death')]))
    await page.getByRole('tab', { name: 'Spells' }).click()
    const spells = page.getByRole('tabpanel', { name: 'Spells' })
    await expect(spells.getByRole('button', { name: 'Use Circle of Death', exact: true })).toBeVisible()
    await expect(spells.getByRole('group', { name: 'Circle of Death free cast uses' })).toContainText('Long Rest')
    await expect(spells.getByRole('button', { name: 'Cast Circle of Death' })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    if (width === 390) await page.getByRole('tab', { name: 'More' }).click()
    else await page.getByRole('tab', { name: 'Features & Traits' }).click()
    await expect(page.getByRole('tabpanel').getByText('Circle of Death').first()).toBeVisible()
  })
}

test('the Class step with the arcanum lists fits 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '#/character/Vera/level-up', warlock(12, [arcanum(6, 11, 'Circle of Death')]))
  await expectStep(page, 'Class and level')
  await expect(page.getByText('Choose a level 7 spell.')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
