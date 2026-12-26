import { expect, test, type Page } from '@playwright/test'
import { chooseButton, expectStep, next, nextButton } from './wizard.ts'

/* Fixes from docs/REPORT-BUGS-levelup.md; the number in each title is the finding's. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

function seeded(id: string, className: string, level: number, extra: Record<string, unknown> = {}, classSource = XPHB, subclass: string | null = null) {
  return {
    schemaVersion: 76,
    id,
    name: id,
    classes: [{ className, classSource, subclass, level }],
    levelOrder: Array.from({ length: level }, () => ({ className, classSource })),
    createdAtLevel: 1,
    abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 } },
    species: { name: 'Dwarf', source: XPHB },
    background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
    abilityBonus: { strength: 2, constitution: 1 },
    languages: [
      { name: 'Common', source: XPHB, grantedBy: 'automatic' },
      { name: 'Dwarvish', source: XPHB, grantedBy: 'creation' },
      { name: 'Elvish', source: XPHB, grantedBy: 'creation' },
    ],
    hitPointLevels: Array.from({ length: level - 1 }, (_, index) => ({ level: index + 2, kind: 'average', dieResult: 5 })),
    currentHp: 10,
    ...extra,
  }
}

async function open(page: Page, hash: string, characters: object[]): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify(characters) },
  )
  await page.goto(`/${hash}`)
}

const fighter = (id: string) =>
  seeded(id, 'Fighter', 1, {
    classSkills: ['acrobatics', 'perception'],
    masteries: [{ name: 'Longsword' }, { name: 'Greatsword' }, { name: 'Handaxe' }],
    fightingStyles: [{ className: 'Fighter', classSource: XPHB, name: 'Defense', source: XPHB }],
  })

test('9: a hash-only move from one character to another opens the other one, not the first draft', async ({ page }) => {
  await open(page, '#/character/Anna/edit', [fighter('Anna'), fighter('Boris')])
  await expect(page.getByLabel('Character name')).toHaveValue('Anna')
  await page.evaluate(() => {
    location.hash = '#/character/Boris/edit'
  })
  await expect(page.getByLabel('Character name')).toHaveValue('Boris')
  await page.evaluate(() => {
    location.hash = '#/new'
  })
  await expect(page.getByLabel('Character name')).toHaveValue('')
})

test('15: Artificer 3 who already holds the Battle Smith tool is asked for the replacement', async ({ page }) => {
  await open(page, '#/character/Arti/level-up', [
    seeded('Arti', 'Artificer', 2, { classSkills: ['arcana', 'history'], toolChoices: [{ grantedBy: 'artificer', name: "Smith's Tools" }] }, 'EFA'),
  ])
  await expectStep(page, 'Class and level')
  await chooseButton(page, 'Battle Smith').first().click()
  await next(page)
  await expectStep(page, 'Proficiencies')
  await expect(page.getByLabel(/^Battle Smith tool/)).toHaveCount(1)
  await expect(nextButton(page)).toBeDisabled()
})

test('16: Remove level ends concentration on a spell the lost subclass granted, and says so', async ({ page }) => {
  await open(page, '#/character/Klara', [
    seeded('Klara', 'Cleric', 3, { play: { concentratingOn: { name: 'Bless', source: XPHB } } }, XPHB, 'Life Domain'),
  ])
  await page.getByRole('button', { name: 'Remove level 3' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Remove level 3?' })
  await expect(dialog).toContainText('Concentration: Bless')
  await dialog.getByRole('button', { name: 'Remove level', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Remove level 2' })).toBeVisible()
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0], STORAGE_KEY)
  expect(stored.play?.concentratingOn).toBeUndefined()
})

test('17: a cut-off "%" in the address opens the character list', async ({ page }) => {
  await open(page, '#/character/%', [fighter('Anna')])
  await expect(page.getByText('Anna').first()).toBeVisible()
})
