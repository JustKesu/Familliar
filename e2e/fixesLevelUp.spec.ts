import { expect, test, type Page } from '@playwright/test'
import { chooseButton, chooseLevelAsi, expectStep, levelCard, next, nextButton, wizardNav } from './wizard.ts'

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

const FIGHTER_PICKS = {
  classSkills: ['acrobatics', 'perception'],
  masteries: ['Longsword', 'Greatsword', 'Handaxe', 'Battleaxe'].map((name) => ({ name })),
  fightingStyles: [{ className: 'Fighter', classSource: XPHB, name: 'Defense', source: XPHB }],
}
const refs = (names: string[]) => names.map((name) => ({ name, source: XPHB }))

async function hitPointsAndSave(page: Page, level: number): Promise<Record<string, any>> {
  await expectStep(page, 'Hit points')
  await page.getByRole('radiogroup', { name: `Level ${level} hit points method`, exact: true }).getByRole('radio', { name: /^Average/ }).check()
  await next(page)
  await wizardNav(page).getByRole('button', { name: `Save level ${level}` }).click()
  await expect(page).not.toHaveURL(/level-up/)
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]')[0], STORAGE_KEY)
}

test('2: a Ritual Caster from an earlier level that now owes a spell does not hold the ASI step, and says where to add it', async ({ page }) => {
  await open(page, '#/character/Rita/level-up', [
    seeded(
      'Rita',
      'Fighter',
      5,
      {
        ...FIGHTER_PICKS,
        abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 12, intelligence: 13, wisdom: 10, charisma: 8 } },
        featAsiChoices: [
          { level: 4, kind: 'feat', name: 'Ritual Caster', source: XPHB, chosenAbility: 'intelligence', filterChoiceSpells: { cantrips: [], spells: refs(['Alarm', 'Identify']) } },
        ],
      },
      XPHB,
      'Champion',
    ),
  ])
  await expectStep(page, 'Class and level')
  await next(page)
  await expect(levelCard(page, 4)).toContainText('Not complete: choose spells in Edit Character.')
  await expect(nextButton(page)).toBeDisabled()
  await chooseLevelAsi(page, 6, 'Strength')
  await expect(nextButton(page)).toBeEnabled()
  await next(page)
  const saved = await hitPointsAndSave(page, 6)
  expect(saved.featAsiChoices).toHaveLength(2)
})

test('7: a stale Expertise replaced during the level up saves, and the replacement keeps the old pick\'s level', async ({ page }) => {
  await open(page, '#/character/Rob/level-up', [
    seeded(
      'Rob',
      'Rogue',
      5,
      {
        classSkills: ['stealth', 'acrobatics', 'perception', 'deception'],
        masteries: [{ name: 'Dagger' }, { name: 'Shortsword' }],
        expertiseSkills: [{ name: 'arcana' }, { name: 'stealth' }],
        featAsiChoices: [{ level: 4, kind: 'asi', increases: { dexterity: 2 } }],
      },
      XPHB,
      'Thief',
    ),
  ])
  await expectStep(page, 'Expertise')
  await page.getByRole('checkbox', { name: /^Arcana/ }).click()
  for (const skill of ['Acrobatics', 'Perception', 'Deception']) await page.getByRole('checkbox', { name: new RegExp(`^${skill}`) }).check()
  await next(page)
  const saved = await hitPointsAndSave(page, 6)
  expect(saved.expertiseSkills).toEqual([{ name: 'stealth' }, { name: 'acrobatics' }, { name: 'perception', level: 6 }, { name: 'deception', level: 6 }])
})

test('12: spells left by a removed Eldritch Knight are announced, and a Champion does not inherit them', async ({ page }) => {
  await open(page, '#/character/Egon', [
    seeded('Egon', 'Fighter', 2, {
      ...FIGHTER_PICKS,
      masteries: FIGHTER_PICKS.masteries.slice(0, 3),
      spellChoices: [{ className: 'Fighter', classSource: XPHB, spells: refs(['Fire Bolt', 'Light', 'Shield']) }],
    }),
  ])
  await page.getByRole('tab', { name: 'Spells', exact: true }).click()
  await expect(page.getByText('Spells from a subclass this Fighter no longer has: 3 kept, 0 allowed.')).toBeVisible()
  await page.locator('.sheet__level-up').click()
  await page.getByRole('dialog', { name: 'Level up which class?' }).getByRole('button', { name: 'Fighter 2 → 3', exact: true }).click()
  await chooseButton(page, 'Champion').first().click()
  await next(page)
  const saved = await hitPointsAndSave(page, 3)
  expect(saved.spellChoices ?? []).toEqual([])
})

test('13: a second class does not offer a Fighting Style the character already has', async ({ page }) => {
  const paladin = { className: 'Paladin', classSource: XPHB, subclass: null, level: 1 }
  const base = seeded('Pavel', 'Fighter', 1, { ...FIGHTER_PICKS, masteries: FIGHTER_PICKS.masteries.map((pick, index) => (index === 3 ? { ...pick, level: 2 } : pick)) })
  await open(page, '#/character/Pavel/level-up/Paladin/XPHB', [
    {
      ...base,
      classes: [...base.classes, paladin],
      levelOrder: [...base.levelOrder, { className: 'Paladin', classSource: XPHB }],
      abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 12, constitution: 13, intelligence: 8, wisdom: 10, charisma: 14 } },
      hitPointLevels: [{ level: 2, kind: 'average', dieResult: 6 }],
    },
  ])
  await expectStep(page, 'Class and level')
  await expect(chooseButton(page, 'Defense')).toBeDisabled()
  await expect(page.getByText('Already have it from Fighter.')).toBeVisible()
  await expect(chooseButton(page, 'Dueling')).toBeEnabled()
})

test('14 and 18: entering Rogue asks no starting class skills of an old save, and its skill slot leaves out a skill a feat gives', async ({ page }) => {
  await open(page, '#/character/Stan/level-up/Rogue/XPHB', [
    seeded('Stan', 'Fighter', 1, {
      ...FIGHTER_PICKS,
      classSkills: undefined,
      masteries: FIGHTER_PICKS.masteries.slice(0, 3),
      grantedFeats: [{ origin: 'manual', id: 'm1', name: 'Skilled', source: XPHB, proficiencies: { skills: ['stealth', 'insight', 'arcana'] } }],
    }),
  ])
  await expectStep(page, 'Class and level')
  await expect(chooseButton(page, 'Dagger')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Stealth', exact: true })).toHaveCount(0)
  await chooseButton(page, 'Dagger').first().click()
  await chooseButton(page, 'Shortsword').first().click()
  for (let i = 0; i < 3 && !(await page.locator('[aria-current="step"]').textContent())?.includes('Proficiencies'); i++) {
    const boxes = page.getByRole('checkbox', { name: /^(Athletics|Stealth|Intimidation)/ })
    for (const index of [0, 1]) if ((await boxes.count()) > index) await boxes.nth(index).check()
    await next(page)
  }
  const slot = page.getByLabel(/^Rogue multiclass skill/)
  await expect(slot.locator('option', { hasText: 'Sleight of Hand' })).toHaveCount(1)
  await expect(slot.locator('option', { hasText: 'Stealth' })).toHaveCount(0)
})
