import { expect, test } from '@playwright/test'
import { chooseButton, expectStep, next, select } from './wizard.ts'

/* Edit goes through the class, species and background steps with the later choices already made, so those steps must know their skills. */
const XPHB = 'XPHB'
const samurai4 = {
  schemaVersion: 84,
  id: 'held-skills',
  name: 'Tomoe',
  classes: [{ className: 'Fighter', classSource: XPHB, subclass: 'Samurai', level: 4 }],
  levelOrder: Array.from({ length: 4 }, () => ({ className: 'Fighter', classSource: XPHB })),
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
  hitPointLevels: Array.from({ length: 3 }, (_, index) => ({ level: index + 2, kind: 'average', dieResult: 6 })),
  classSkills: ['perception', 'survival'],
  masteries: ['Longsword', 'Greatsword', 'Handaxe', 'Battleaxe'].map((name) => ({ name })),
  fightingStyles: [{ name: 'Defense', source: XPHB, className: 'Fighter', classSource: XPHB }],
  subclassSkills: [{ grantedBy: 'samurai', name: 'persuasion' }],
  featAsiChoices: [{ level: 4, kind: 'feat', name: 'Skilled', source: XPHB, proficiencies: { skills: ['history', 'stealth', 'acrobatics'] } }],
}

for (const width of [1366, 390]) {
  test(`Edit does not offer a skill the subclass or a feat already gives at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript((payload) => localStorage.setItem('familliar:characters', payload), JSON.stringify([samurai4]))
    await page.goto('/#/character/held-skills/edit')
    await expectStep(page, 'Class and level')
    await page.getByRole('checkbox', { name: 'Survival', exact: true }).uncheck()
    await expect(page.getByRole('checkbox', { name: 'Persuasion (already granted by Samurai)' })).toBeDisabled()
    await expect(page.getByRole('checkbox', { name: 'History (already granted by Skilled)' })).toBeDisabled()
    await page.getByRole('checkbox', { name: 'Insight', exact: true }).check()
    await next(page)
    await expectStep(page, 'Species')
    await select(page, 'Species').selectOption('Kenku|MPMM')
    await expect(page.getByRole('checkbox', { name: 'Persuasion (already granted by Samurai)' })).toBeDisabled()
    await expect(page.getByRole('checkbox', { name: 'Stealth (already granted by Skilled)' })).toBeDisabled()
    await expect(page.getByRole('checkbox', { name: 'Arcana', exact: true })).toBeEnabled()
  })
}

test('Edit opens the lists that a class change emptied', async ({ page }) => {
  await page.addInitScript((payload) => localStorage.setItem('familliar:characters', payload), JSON.stringify([samurai4]))
  await page.goto('/#/character/held-skills/edit')
  await expectStep(page, 'Class and level')
  await expect(chooseButton(page, 'Champion')).toBeHidden()
  await select(page, 'Class').selectOption('Rogue|XPHB')
  await expect(chooseButton(page, 'Assassin')).toBeVisible()
  await expect(chooseButton(page, 'Dagger')).toBeVisible()
})

test('Edit opens the Wild Shape forms that a subclass change emptied', async ({ page }) => {
  const druid = {
    ...samurai4,
    classes: [{ className: 'Druid', classSource: XPHB, subclass: 'Circle of the Land', level: 4 }],
    levelOrder: Array.from({ length: 4 }, () => ({ className: 'Druid', classSource: XPHB })),
    masteries: [],
    fightingStyles: [],
    subclassSkills: [],
    wildShapeForms: [{ className: 'Druid', classSource: XPHB, forms: ['Rat', 'Riding Horse', 'Spider', 'Wolf', 'Cat', 'Boar'].map((name) => ({ name, source: 'XMM' })) }],
  }
  await page.addInitScript((payload) => localStorage.setItem('familliar:characters', payload), JSON.stringify([druid]))
  await page.goto('/#/character/held-skills/edit')
  const forms = page.getByRole('button', { name: /^Wild Shape forms/ })
  await expect(forms).toHaveAttribute('aria-expanded', 'false')
  await page.getByRole('button', { name: /^Subclass/ }).click()
  await chooseButton(page, 'Circle of the Sea').click()
  await expect(forms).toHaveAttribute('aria-expanded', 'true')
})
