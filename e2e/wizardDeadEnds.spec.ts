import { expect, test, type Page } from '@playwright/test'
import { chooseButton, expectStep, featOption, featOrAsiSelect, levelCard, next, nextButton, openLevelCard, select, stepBar, wizardNav } from './wizard.ts'

/* Dead ends found by clicking random characters through the wizard: Next or the save stayed disabled with nothing left to choose. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

test('changing a species with a fixed skill to one without skills lets the wizard go on', async ({ page }) => {
  await page.goto('/#/new')
  await expectStep(page, 'Class and level')
  await page.getByLabel('Character name').fill('Changed mind')
  await select(page, 'Class').selectOption('Druid|XPHB')
  await chooseButton(page, 'Warden').click()
  await page.getByRole('checkbox', { name: 'Medicine', exact: true }).check()
  await page.getByRole('checkbox', { name: 'Arcana', exact: true }).check()
  await next(page)
  await expectStep(page, 'Species')
  await select(page, 'Species').selectOption('Bugbear|MPMM')
  await expect(page.getByText('Species grants: Stealth')).toBeVisible()
  await select(page, 'Species').selectOption('Halfling|XPHB')
  await expect(page.getByText('Species grants:')).toHaveCount(0)
  await expect(nextButton(page)).toBeEnabled()
  await next(page)
  await expectStep(page, 'Background')
})

const samurai7 = {
  schemaVersion: 84,
  id: 'dead-end',
  name: 'Tomoe',
  classes: [{ className: 'Fighter', classSource: XPHB, subclass: 'Samurai', level: 7 }],
  levelOrder: Array.from({ length: 7 }, () => ({ className: 'Fighter', classSource: XPHB })),
  createdAtLevel: 1,
  species: { name: 'Dwarf', source: XPHB },
  background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
  abilityBonus: { strength: 2, dexterity: 1 },
  abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 13, constitution: 14, intelligence: 10, wisdom: 12, charisma: 8 } },
  languages: [
    { name: 'Common', source: XPHB, grantedBy: 'automatic' },
    { name: 'Dwarvish', source: XPHB, grantedBy: 'creation' },
    { name: 'Elvish', source: XPHB, grantedBy: 'creation' },
  ],
  hitPointLevels: Array.from({ length: 6 }, (_, index) => ({ level: index + 2, kind: 'average', dieResult: 6 })),
  classSkills: ['perception', 'survival'],
  masteries: ['Longsword', 'Greatsword', 'Handaxe', 'Battleaxe'].map((name) => ({ name })),
  fightingStyles: [{ name: 'Defense', source: XPHB, className: 'Fighter', classSource: XPHB }],
  subclassSkills: [{ grantedBy: 'samurai', name: 'persuasion' }],
  featAsiChoices: [
    { level: 4, kind: 'asi', increases: { strength: 2 } },
    { level: 6, kind: 'asi', increases: { constitution: 2 } },
  ],
}

async function editToReview(page: Page): Promise<void> {
  for (let i = 0; i < 12; i++) {
    const current = page.locator('[aria-current="step"]')
    const step = (await current.textContent()) ?? ''
    if (/Review and save/.test(step)) return
    if (/ASI \/ Feat/.test(step)) {
      await openLevelCard(page, 4)
      await featOrAsiSelect(page, 4).selectOption((await featOption(page, 4, 'Resilient').getAttribute('value'))!)
      await levelCard(page, 4).getByRole('combobox', { name: 'Level 4 ability', exact: true }).selectOption('wisdom')
    }
    await next(page)
    await expect(current).not.toHaveText(step)
  }
  throw new Error('Edit did not reach Review')
}

for (const width of [1366, 390]) {
  test(`Review names the step a later choice reopened at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(({ key, payload }) => localStorage.setItem(key, payload), { key: STORAGE_KEY, payload: JSON.stringify([samurai7]) })
    await page.goto('/#/character/dead-end/edit')
    await expectStep(page, 'Class and level')
    await editToReview(page)
    // Resilient (Wisdom) means Elegant Courtier owes another save, and that choice sits on the Proficiencies step behind us.
    const save = wizardNav(page).getByRole('button', { name: 'Save changes', exact: true })
    const note = wizardNav(page).getByText('Unfinished: Proficiencies. Go back to finish it.')
    await expect(save).toBeDisabled()
    await expect(note).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    if (width < 760) await page.locator('.wizard__step-toggle').click()
    await stepBar(page).getByRole('button', { name: /Proficiencies$/ }).click()
    await page.getByRole('group', { name: /^Elegant Courtier/ }).getByRole('radio', { name: 'Charisma' }).check()
    if (width < 760) await page.locator('.wizard__step-toggle').click()
    await stepBar(page).getByRole('button', { name: /Review and save$/ }).click()
    await expect(note).toHaveCount(0)
    await expect(save).toBeEnabled()
  })
}

for (const width of [1366, 390]) {
  test(`a level up goes on when the subclass teaches only skills already held at ${width} px`, async ({ page }) => {
    const cleric2 = {
      ...samurai7,
      id: 'order',
      name: 'Aldric',
      classes: [{ className: 'Cleric', classSource: XPHB, subclass: null, level: 2 }],
      levelOrder: Array.from({ length: 2 }, () => ({ className: 'Cleric', classSource: XPHB })),
      background: { name: 'Two talkers', source: 'custom', skillProficiencies: ['intimidation', 'persuasion'], toolProficiency: 'Dice Set', originFeatOverride: { name: 'Alert', source: XPHB }, abilityChoices: ['constitution', 'wisdom', 'charisma'] },
      hitPointLevels: [{ level: 2, kind: 'average', dieResult: 5 }],
      classSkills: ['insight', 'medicine'],
      classFeatureChoices: [{ className: 'Cleric', classSource: XPHB, featureName: 'Divine Order', grantedAtLevel: 1, optionName: 'Thaumaturge' }],
      masteries: [],
      fightingStyles: [],
      subclassSkills: [],
      featAsiChoices: [],
    }
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(({ key, payload }) => localStorage.setItem(key, payload), { key: STORAGE_KEY, payload: JSON.stringify([cleric2]) })
    await page.goto('/#/character/order')
    if (width < 760) await page.getByRole('button', { name: 'More actions', exact: true }).click()
    await page.getByRole('button', { name: 'Level up to 3' }).click()
    await page.getByRole('dialog', { name: 'Level up which class?' }).locator('.level-up-class__option').click()
    await expectStep(page, 'Class and level')
    await chooseButton(page, 'Order Domain').click()
    await next(page)
    await expectStep(page, 'Proficiencies')
    await expect(page.getByText('Order Domain skill: you already have every skill it offers')).toBeVisible()
    await expect(nextButton(page)).toBeEnabled()
  })
}

test('a level up does not offer to trade the languages of an earlier level', async ({ page }) => {
  const ranger2 = {
    ...samurai7,
    id: 'ranger',
    name: 'Fern',
    classes: [{ className: 'Ranger', classSource: XPHB, subclass: null, level: 2 }],
    levelOrder: Array.from({ length: 2 }, () => ({ className: 'Ranger', classSource: XPHB })),
    languages: [...samurai7.languages, { name: 'Giant', source: XPHB, grantedBy: 'deftExplorer' }, { name: 'Orc', source: XPHB, grantedBy: 'deftExplorer' }],
    hitPointLevels: [{ level: 2, kind: 'average', dieResult: 6 }],
    classSkills: ['perception', 'survival', 'stealth'],
    expertiseSkills: [{ name: 'stealth', className: 'Ranger', classSource: XPHB }],
    masteries: ['Longsword', 'Longbow'].map((name) => ({ name })),
    fightingStyles: [{ name: 'Archery', source: XPHB, className: 'Ranger', classSource: XPHB }],
    subclassSkills: [],
    featAsiChoices: [],
  }
  await page.addInitScript(({ key, payload }) => localStorage.setItem(key, payload), { key: STORAGE_KEY, payload: JSON.stringify([ranger2]) })
  await page.goto('/#/character/ranger')
  await page.getByRole('button', { name: 'Level up to 3' }).click()
  await page.getByRole('dialog', { name: 'Level up which class?' }).locator('.level-up-class__option').click()
  await chooseButton(page, 'Fey Wanderer').click()
  await next(page)
  await expectStep(page, 'Proficiencies')
  await expect(page.getByRole('combobox', { name: /Fey Wanderer skill/ })).toBeVisible()
  await expect(page.getByRole('combobox', { name: /Deft Explorer/ })).toHaveCount(0)
  await page.getByRole('combobox', { name: /Fey Wanderer skill/ }).selectOption('skill:performance')
  await expect(nextButton(page)).toBeEnabled()
})
