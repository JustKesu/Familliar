import { expect, test, type Locator, type Page } from '@playwright/test'
import { chooseLevelFeat, fillUpToBackground, nextButton, takeFighterLevel4Mastery, wizardNav } from './wizard.ts'

/* MN-1: faults found on a 360 px phone, the narrowest common width; the other phone specs run at 390. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'
const refs = (names: string[]) => names.map((name) => ({ name, source: XPHB }))

function base(id: string, className: string, level: number, subclass: string, extra: Record<string, unknown>) {
  return {
    schemaVersion: 72,
    id,
    name: id,
    classes: [{ className, classSource: XPHB, subclass, level }],
    levelOrder: Array.from({ length: level }, () => ({ className, classSource: XPHB })),
    createdAtLevel: 1,
    species: { name: 'Dwarf', source: XPHB },
    background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
    abilityBonus: { strength: 2, dexterity: 1 },
    abilityScores: { method: 'standardArray', scores: { strength: 13, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 12, charisma: 10 } },
    languages: [
      { name: 'Common', source: XPHB, grantedBy: 'automatic' },
      { name: 'Dwarvish', source: XPHB, grantedBy: 'creation' },
      { name: 'Elvish', source: XPHB, grantedBy: 'creation' },
    ],
    hitPointLevels: Array.from({ length: level - 1 }, (_, index) => ({ level: index + 2, kind: 'average', dieResult: 5 })),
    classSkills: ['arcana', 'history'],
    ...extra,
  }
}

const evoker = (level: number) =>
  base('narrow-evoker', 'Wizard', level, 'Evoker', {
    subclassSpellChoices: [
      { subclassName: 'Evoker', subclassSource: XPHB, className: 'Wizard', classSource: XPHB, picks: ['Shatter', 'Thunderwave'].map((name, slotIndex) => ({ grantedAtLevel: 3, slotIndex, name, source: XPHB })) },
    ],
    spellChoices: [{ className: 'Wizard', classSource: XPHB, spells: refs(['Fire Bolt', 'Light', 'Mage Hand', 'Shield', 'Sleep', 'Detect Magic']) }],
    spellbooks: [
      {
        className: 'Wizard',
        classSource: XPHB,
        spells: [
          ...refs(['Shield', 'Sleep', 'Detect Magic', 'Mage Armor', 'Burning Hands', 'Feather Fall', 'Misty Step', 'Web']).map((ref) => ({ ...ref, origin: { kind: 'level', level: 1 } })),
          { name: 'Comprehend Languages', source: XPHB, origin: { kind: 'copied' } },
        ],
      },
    ],
    inventory: [{ name: "Calligrapher's Supplies", source: XPHB, quantity: 1 }, { name: 'Quarterstaff', source: XPHB, quantity: 1 }],
  })

const druid = base('narrow-druid', 'Druid', 3, 'Circle of the Moon', {
  classSkills: ['nature', 'perception'],
  wildShapeForms: [{ className: 'Druid', classSource: XPHB, forms: ['Badger', 'Cat', 'Riding Horse', 'Wolf'].map((name) => ({ name, source: 'XMM' })) }],
})

async function open(page: Page, character: { id: string }, suffix = ''): Promise<void> {
  await page.addInitScript(({ key, payload }) => localStorage.setItem(key, payload), { key: STORAGE_KEY, payload: JSON.stringify([character]) })
  await page.goto(`/#/character/${character.id}${suffix}`)
}

const view = (page: Page, name: string) => page.getByRole('tablist', { name: 'Sheet views' }).getByRole('tab', { name }).click()
const overflowOf = (locator: Locator) => locator.evaluate((el) => el.scrollWidth - el.clientWidth)
const box = async (locator: Locator) => (await locator.boundingBox())!

async function expectPageFits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
}

test.use({ viewport: { width: 360, height: 640 } })

test('MN-1 a: three-digit hit points leave TEMP inside its card; Manage Spells fits with nine slot levels', async ({ page }) => {
  await open(page, evoker(17))
  const card = page.locator('.sheet__mobile-header .sheet__hit-points')
  await expect(card.locator('.sheet__hit-points-value')).toContainText(/\/\s*\d{3}/)
  expect(await overflowOf(card)).toBeLessThanOrEqual(0)

  await view(page, 'Spells')
  await page.getByRole('button', { name: 'Manage Spells', exact: true }).click()
  const drawer = page.getByRole('dialog', { name: 'Manage Spells' })
  await expect(drawer.locator('.drawer-section__summary').first()).toContainText('9th 1')
  expect(await overflowOf(drawer.locator('.drawer__body'))).toBeLessThanOrEqual(0)

  // A copied spell has two buttons; they go under its name instead of squeezing it.
  const row = drawer.locator('.manage-spells__line', { has: page.getByRole('button', { name: 'Remove Comprehend Languages from spellbook' }) })
  expect((await box(row.locator('.manage-spells__name-cell'))).width).toBeGreaterThan(180)
  const [remove, prepare] = [await box(row.getByRole('button', { name: /^Remove/ })), await box(row.getByRole('button', { name: /^(Prepare|Unprepare)/ }))]
  expect(remove.y + remove.height <= prepare.y || remove.x + remove.width <= prepare.x).toBe(true)
})

test('MN-1 b: Inventory gives the name most of the row, so words do not break', async ({ page }) => {
  await open(page, evoker(3))
  await view(page, 'Inventory')
  const name = page.locator('.inventory-tab__name', { hasText: 'Quarterstaff' })
  expect((await box(name)).height).toBeLessThan(30)
  await expectPageFits(page)
})

test('MN-1 c: "Uses your HP" does not run into Transform', async ({ page }) => {
  await open(page, druid)
  await view(page, 'More')
  await page.getByRole('group', { name: 'More sections' }).getByRole('button', { name: 'Extras' }).click()
  const button = page.getByRole('button', { name: 'Transform into Riding Horse' })
  await expect(button).toBeVisible()
  const textRight = await button.evaluate((el) => {
    const range = document.createRange()
    range.selectNode(el.previousSibling!)
    return range.getBoundingClientRect().right
  })
  expect(textRight).toBeLessThanOrEqual((await box(button)).x - 4)
})

test('MN-1 d: a Savant spell list as wide as its longest spell does not widen the wizard', async ({ page }) => {
  await open(page, evoker(3), '/edit')
  const savant = page.getByRole('combobox', { name: 'Level 3, choice 1:' })
  await expect(nextButton(page)).toBeVisible()
  for (let step = 0; step < 8 && !(await savant.isVisible()); step++) {
    await expectPageFits(page)
    // Scholar (Wizard 2) is not in the seed.
    const arcana = page.getByRole('checkbox', { name: 'Arcana (from Wizard)' })
    if (await page.getByRole('heading', { name: 'Expertise', exact: true }).isVisible()) await arcana.check()
    await nextButton(page).click()
  }
  await expect(savant).toBeVisible()
  await expectPageFits(page)
})

test('MN-1 e: long option labels wrap on the Background step', async ({ page }) => {
  await fillUpToBackground(page, { name: 'Narrow', level: 1, species: 'Dwarf|XPHB' })
  const bonus = page.locator('.background-picker__ability-bonus')
  await expect(bonus).toContainText('+1 to each of Intelligence, Wisdom, Charisma')
  expect(await overflowOf(bonus)).toBeLessThanOrEqual(0)
  await expect(page.getByRole('group', { name: 'Origin feat: Magic Initiate; Cleric' }).locator('label').first()).toHaveCSS('white-space', 'normal')
  await expectPageFits(page)
})

test('MN-1 f: the character menu and the roll result close are big enough to tap', async ({ page }) => {
  await open(page, evoker(3), '')
  await page.locator('.sheet__skills li').filter({ hasText: 'Athletics' }).locator('.roll-value').click()
  const close = page.getByRole('button', { name: 'Close roll result' })
  const closeBox = await box(close)
  expect(Math.min(closeBox.width, closeBox.height)).toBeGreaterThanOrEqual(40)
  await close.click()
  await expect(page.locator('.roll-toast')).toHaveCount(0)

  await page.goto('/#/')
  const more = page.getByRole('button', { name: 'More actions for narrow-evoker' })
  const moreBox = await box(more)
  expect(Math.min(moreBox.width, moreBox.height)).toBeGreaterThanOrEqual(40)
  await more.click()
  await expect(page.getByRole('button', { name: 'Rename' })).toBeVisible()
})

const fighter = {
  ...base('narrow-fighter', 'Fighter', 3, 'Champion', { classSkills: ['perception', 'survival'], fightingStyles: [{ className: 'Fighter', classSource: XPHB, name: 'Defense', source: XPHB }] }),
  masteries: [{ name: 'Longsword' }, { name: 'Greatsword' }, { name: 'Handaxe' }],
}

test('MN-1 g: a level up with a feat fits on every step, its rule table keeps the die on one line, and it saves', async ({ page }) => {
  await open(page, fighter)
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('button', { name: 'Level up to 4' }).click()
  await page.getByRole('dialog', { name: 'Level up which class?' }).locator('.level-up-class__option').click()
  await takeFighterLevel4Mastery(page)
  await expectPageFits(page)
  await nextButton(page).click()

  await chooseLevelFeat(page, 4, 'Living Shadow')
  const die = page.getByRole('columnheader', { name: '1d8' })
  await expect(die).toBeVisible()
  expect((await box(die)).height).toBeLessThan(40)
  await page.getByRole('combobox', { name: 'Spellcasting ability' }).selectOption({ label: 'Wisdom' })
  await expectPageFits(page)
  await nextButton(page).click()

  await page.getByRole('radio', { name: /^Average/ }).check()
  await expectPageFits(page)
  await nextButton(page).click()
  await expectPageFits(page)
  await wizardNav(page).getByRole('button', { name: 'Save level 4' }).click()
  await expect(page.locator('.sheet__mobile-header')).toContainText('Fighter 4 (Champion)')
})
