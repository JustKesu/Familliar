import { expect, test, type Page } from '@playwright/test'
import { chooseButton, expectStep, fillUpToBackground, next, nextButton, select, stepBar, wizardNav } from './wizard.ts'

/* D461: the wizard fixes of docs/REPORT-BUGS-wizard.md, one scenario per behaviour the player sees. Seeds at schema 61. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'
const refs = (names: string[]) => names.map((name) => ({ name, source: XPHB }))

function seeded(id: string, held: [className: string, subclass: string | null, level: number][], extra: Record<string, unknown> = {}) {
  const levelOrder = held.flatMap(([className, , level]) => Array.from({ length: level }, () => ({ className, classSource: XPHB })))
  return {
    schemaVersion: 61,
    id,
    name: id,
    classes: held.map(([className, subclass, level]) => ({ className, classSource: XPHB, subclass, level })),
    levelOrder,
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
    hitPointLevels: levelOrder.slice(1).map((entry, index) => ({ level: index + 2, kind: 'average', dieResult: { Fighter: 6, Sorcerer: 4 }[entry.className] ?? 5 })),
    ...extra,
  }
}

async function openEdit(page: Page, character: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
  await page.locator('.sheet__edit-character').click()
  await expectStep(page, 'Class and level')
}

const goToStep = (page: Page, name: RegExp): Promise<void> => stepBar(page).getByRole('button', { name }).click()

async function openOptionList(page: Page, name: RegExp): Promise<void> {
  await expect(page.getByRole('button', { name }).first()).toBeVisible()
  const toggle = page.getByRole('button', { name, expanded: false })
  if ((await toggle.count()) > 0) await toggle.first().click()
}

const storedOptions = (page: Page): Promise<{ featureType: string; choices: { name: string; level?: number }[] }[]> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0].optionalFeatureChoices, STORAGE_KEY)

test('FW a: a new Rune Knight lowered from 7 to 3 loses Hill Rune, which then names Fighter 7; a class skill the background also grants can be taken off', async ({ page }) => {
  await fillUpToBackground(page, {
    name: 'Runa',
    level: 7,
    species: 'Elf|XPHB',
    subclass: 'Rune Knight',
    onClassStep: async (p) => {
      for (const rune of ['Hill Rune', 'Cloud Rune', 'Fire Rune']) await chooseButton(p, rune, 'TCE').click()
    },
    onSpeciesStep: async (p) => {
      await p.getByRole('combobox', { name: 'Elven Lineage', exact: true }).selectOption('Wood Elf')
      await p.getByRole('checkbox', { name: 'Insight', exact: true }).check()
      await p.getByRole('combobox', { name: 'Spellcasting ability', exact: true }).selectOption('Wisdom')
    },
    background: { radio: 'Soldier (XPHB)', plusTwo: 'strength', plusOne: 'constitution' },
  })
  await goToStep(page, /Class and level/)
  // Insight comes from the species chosen later, so the Class step now shows it as taken.
  const insight = page.getByRole('checkbox', { name: /^Insight/ })
  await expect(insight).toBeDisabled()
  const athletics = page.getByRole('checkbox', { name: /^Athletics/ })
  await expect(athletics).toBeChecked()
  await athletics.uncheck()
  await expect(athletics).toBeDisabled()

  await select(page, 'Level').selectOption('3')
  await openOptionList(page, /Runes/i)
  const hill = chooseButton(page, 'Hill Rune', 'TCE')
  await expect(hill).toHaveAttribute('aria-pressed', 'false')
  await expect(hill).toBeDisabled()
  await expect(page.getByText(/Requires .*7/).first()).toBeVisible()
  await expect(chooseButton(page, 'Cloud Rune', 'TCE')).toHaveAttribute('aria-pressed', 'true')
})

test('FW b: a rolled set survives a look at Point Buy and a trip to another step', async ({ page }) => {
  await fillUpToBackground(page, { name: 'Rolla', level: 1, species: 'Dwarf|XPHB' })
  await next(page)
  await page.getByRole('checkbox', { name: 'Dwarvish (XPHB)' }).check()
  await page.getByRole('checkbox', { name: 'Elvish (XPHB)' }).check()
  await next(page)
  await expectStep(page, 'Ability scores')
  await page.getByRole('button', { name: 'Manual / Rolled' }).click()
  await page.getByRole('button', { name: 'Roll', exact: true }).click()
  await page.getByLabel('Assign result 1').selectOption('strength')
  const totals = page.locator('.ability-roll__total')
  const rolled = await totals.allInnerTexts()
  const strength = await page.getByRole('spinbutton', { name: 'Strength' }).inputValue()

  await page.getByRole('button', { name: 'Point Buy' }).click()
  await expect(nextButton(page)).toBeEnabled()
  await page.getByRole('button', { name: 'Manual / Rolled' }).click()
  await expect(nextButton(page)).toBeDisabled()
  expect(await totals.allInnerTexts()).toEqual(rolled)

  await wizardNav(page).getByRole('button', { name: 'Back' }).click()
  await expectStep(page, 'Proficiencies')
  await next(page)
  expect(await totals.allInnerTexts()).toEqual(rolled)
  await expect(page.getByRole('spinbutton', { name: 'Strength' })).toHaveValue(strength)
})

test('FW c: Champion 7 edited to Battle Master records the levels its maneuvers came at, and Remove level takes the two of level 7', async ({ page }) => {
  await openEdit(
    page,
    seeded('fw-c', [['Fighter', 'Champion', 7]], {
      classSkills: ['perception', 'history'],
      masteries: [{ name: 'Longsword' }, { name: 'Greatsword' }, { name: 'Handaxe' }, { name: 'Battleaxe', level: 4 }],
      fightingStyles: [{ className: 'Fighter', classSource: XPHB, name: 'Defense', source: XPHB }],
      featAsiChoices: [4, 6].map((level) => ({ level, kind: 'asi', increases: { strength: 1, constitution: 1 } })),
    }),
  )
  await openOptionList(page, /^Subclass/)
  await chooseButton(page, 'Battle Master').click()
  const maneuvers = page.locator('.optional-feature-picker')
  await expect(maneuvers.getByRole('button', { name: /^Choose / }).first()).toBeVisible()
  for (let index = 0; index < 5; index++) await maneuvers.getByRole('button', { name: /^Choose /, pressed: false, disabled: false }).first().click()
  await goToStep(page, /Proficiencies/)
  for (const control of await page.getByRole('combobox', { name: /Battle Master/ }).all()) await control.selectOption({ index: 1 })
  await goToStep(page, /Review and save/)
  await wizardNav(page).getByRole('button', { name: 'Save changes' }).click()
  await expect(page).toHaveURL(/#\/character\/fw-c$/)
  expect((await storedOptions(page)).find((entry) => entry.featureType === 'MV:B')!.choices.map((choice) => choice.level)).toEqual([3, 3, 3, 7, 7])

  await page.getByRole('button', { name: 'Remove level 7', exact: true }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Remove level 7?' })
  await dialog.getByRole('button', { name: 'Remove level', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect((await storedOptions(page)).find((entry) => entry.featureType === 'MV:B')!.choices).toHaveLength(3)
})

test('FW d: a Druid 2 holding a Brown Bear — the form is named as not allowed and Next waits until it is replaced', async ({ page }) => {
  await openEdit(
    page,
    seeded('fw-d', [['Druid', null, 2]], {
      classSkills: ['nature', 'survival'],
      classFeatureChoices: [{ className: 'Druid', classSource: XPHB, featureName: 'Primal Order', grantedAtLevel: 1, optionName: 'Warden' }],
      wildShapeForms: [{ className: 'Druid', classSource: XPHB, forms: ['Rat', 'Spider', 'Wolf', 'Brown Bear'].map((name) => ({ name, source: 'XMM' })) }],
      spellChoices: [{ className: 'Druid', classSource: XPHB, spells: refs(['Druidcraft', 'Guidance', 'Entangle', 'Goodberry', 'Healing Word', 'Thunderwave', 'Cure Wounds']) }],
    }),
  )
  await openOptionList(page, /Wild Shape forms/)
  await expect(page.getByText('Brown Bear — no longer allowed')).toBeVisible()
  await expect(nextButton(page)).toBeDisabled()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await chooseButton(page, 'Brown Bear', 'XMM').click()
  await expect(page.getByText('Brown Bear — no longer allowed')).toHaveCount(0)
  await chooseButton(page, 'Badger', 'XMM').click()
  await expect(nextButton(page)).toBeEnabled()
  await page.setViewportSize({ width: 1280, height: 720 })
  // The Warden's armor and weapons, which Review used to leave out.
  await goToStep(page, /Review and save/)
  const proficiencies = page.getByRole('region', { name: 'Proficiencies' })
  await expect(proficiencies).toContainText(/Medium armor/i)
  await expect(proficiencies).toContainText(/Martial weapons/i)
})

test('FW e: Fighter 1 / Warlock 3 — Edit asks for the Genie kind while Fighter is active, and Review lists the Warlock spells', async ({ page }) => {
  await openEdit(
    page,
    seeded(
      'fw-e',
      [
        ['Fighter', null, 1],
        ['Warlock', 'The Genie', 3],
      ],
      {
        classSkills: ['perception', 'history'],
        masteries: [{ name: 'Longsword' }, { name: 'Greatsword' }, { name: 'Handaxe' }],
        fightingStyles: [{ className: 'Fighter', classSource: XPHB, name: 'Defense', source: XPHB }],
        optionalFeatureChoices: [{ featureType: 'EI', choices: refs(['Armor of Shadows', 'Pact of the Blade', 'Fiendish Vigor']) }],
        spellChoices: [{ className: 'Warlock', classSource: XPHB, spells: refs(['Eldritch Blast', 'Minor Illusion', 'Hex', 'Armor of Agathys', 'Misty Step', 'Invisibility']) }],
      },
    ),
  )
  await expect(page.getByRole('group', { name: 'Class to edit' }).getByRole('button', { name: /^Fighter 1/ })).toHaveAttribute('aria-pressed', 'true')
  await goToStep(page, /Proficiencies/)
  await expect(page.getByRole('group', { name: /^Genie Kind/ })).toBeVisible()
  await expect(nextButton(page)).toBeDisabled()
  await page.getByRole('radio', { name: 'Efreeti', exact: true }).check()
  await expect(nextButton(page)).toBeEnabled()
  await goToStep(page, /Review and save/)
  await expect(page.locator('.review__class', { hasText: 'Warlock' }).first()).toBeVisible()
  await expect(page.locator('.wizard__panel')).toContainText('Armor of Agathys')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test('FW f: backgrounds and species that fail to load once are loaded again, and the wizard goes on', async ({ page }) => {
  let failing = true
  for (const file of ['backgrounds', 'species']) await page.route(`**/data/${file}.json*`, (route) => (failing ? route.abort() : route.continue()))
  await fillUpToBackground(page, {
    name: 'Reta',
    level: 1,
    species: 'Elf|XPHB',
    onClassStep: async () => {
      failing = false
    },
    onSpeciesStep: async (p) => {
      // An Elf without a lineage used to pass when the first load had failed.
      await expect(nextButton(p)).toBeDisabled()
      await p.getByRole('combobox', { name: 'Elven Lineage', exact: true }).selectOption('Wood Elf')
      await p.getByRole('checkbox', { name: 'Insight', exact: true }).check()
      await p.getByRole('combobox', { name: 'Spellcasting ability', exact: true }).selectOption('Wisdom')
    },
  })
  await expect(nextButton(page)).toBeEnabled()
})

test('FW g: a Warlock with Tough from Lessons of the First Ones keeps the current hit points through an Edit that changes nothing', async ({ page }) => {
  await openEdit(
    page,
    seeded('fw-g', [['Warlock', null, 2]], {
      classSkills: ['arcana', 'deception'],
      optionalFeatureChoices: [{ featureType: 'EI', choices: refs(['Lessons of the First Ones', 'Armor of Shadows', 'Pact of the Blade']) }],
      grantedFeats: [{ origin: 'invocation', id: 'lot1', name: 'Tough', source: XPHB }],
      spellChoices: [{ className: 'Warlock', classSource: XPHB, spells: refs(['Eldritch Blast', 'Minor Illusion', 'Hex', 'Armor of Agathys', 'Charm Person']) }],
      currentHp: 15,
    }),
  )
  await goToStep(page, /Review and save/)
  const maximum = await page.getByRole('region', { name: 'Hit points' }).locator('.review__text').first().innerText()
  await wizardNav(page).getByRole('button', { name: 'Save changes' }).click()
  await expect(page).toHaveURL(/#\/character\/fw-g$/)
  await expect(page.locator('.sheet__hit-points-value').first()).toContainText(maximum)
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0].currentHp, STORAGE_KEY)).toBe(15)
})
