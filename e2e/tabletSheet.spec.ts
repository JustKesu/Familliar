import { expect, test, type Page } from '@playwright/test'

/* Between the phone layout (D428) and a wide desktop, a wide tab must not push the sheet past the window. */
const XPHB = 'XPHB'
const spells = (names: string[]) => names.map((name) => ({ name, source: XPHB }))

// A caster: the Spells table is the widest thing a tab holds.
const wizard = {
  schemaVersion: 72,
  id: 'tablet-wizard',
  name: 'Tablet Wizard',
  classes: [{ className: 'Wizard', classSource: XPHB, subclass: null, level: 1 }],
  levelOrder: [{ className: 'Wizard', classSource: XPHB }],
  createdAtLevel: 1,
  species: { name: 'Dwarf', source: XPHB },
  background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
  abilityBonus: { strength: 2, dexterity: 1 },
  abilityScores: { method: 'standardArray', scores: { strength: 13, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 12, charisma: 10 } },
  classSkills: ['arcana', 'history'],
  // d6 + CON +1 + Dwarven Toughness 1.
  currentHp: 8,
  spellChoices: [{ className: 'Wizard', classSource: XPHB, spells: spells(['Fire Bolt', 'Light', 'Mage Hand', 'Shield', 'Sleep', 'Detect Magic']) }],
  spellbooks: [
    {
      className: 'Wizard',
      classSource: XPHB,
      spells: spells(['Shield', 'Sleep', 'Detect Magic', 'Mage Armor', 'Burning Hands', 'Feather Fall']).map((spell) => ({ ...spell, origin: { kind: 'level', level: 1 } })),
    },
  ],
}

async function openSheet(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 1180 })
  await page.addInitScript((payload) => localStorage.setItem('familliar:characters', payload), JSON.stringify([wizard]))
  await page.goto(`/#/character/${wizard.id}`)
  await expect(page.getByRole('heading', { name: 'Tablet Wizard', level: 1 })).toBeVisible()
}

const TABS = ['Actions', 'Spells', 'Inventory', 'Features & Traits', 'Notes', 'Extras']

for (const width of [761, 800, 1024, 1180]) {
  test(`every tab of the sheet fits a ${width} px window`, async ({ page }) => {
    await openSheet(page, width)
    for (const name of TABS) {
      await page.getByRole('tab', { name, exact: true }).click()
      if (name === 'Spells') await expect(page.locator('.sheet__spell-table')).toContainText('Fire Bolt')
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBe(width)
      for (const selector of ['.sheet__persistent-header', '.sheet__right-panel']) {
        const box = await page.locator(selector).boundingBox()
        expect(box!.x, `${name} ${selector}`).toBeGreaterThanOrEqual(0)
        expect(box!.x + box!.width, `${name} ${selector}`).toBeLessThanOrEqual(width)
      }
    }
  })
}

test('at 800 px the left side is one column with Skills below, and the tabs get the larger part', async ({ page }) => {
  await openSheet(page, 800)
  const saves = (await page.locator('.sheet__left-a').boundingBox())!
  const skills = (await page.locator('.sheet__left-b').boundingBox())!
  expect(skills.y).toBeGreaterThanOrEqual(saves.y + saves.height)
  expect((await page.locator('.sheet__right-panel').boundingBox())!.width).toBeGreaterThan(saves.width)
  const survival = page.locator('.sheet__skills li').filter({ hasText: 'Survival' })
  await survival.scrollIntoViewIfNeeded()
  await expect(survival).toBeInViewport()
})

test('at 1366 px the left side keeps its two columns', async ({ page }) => {
  await openSheet(page, 1366)
  const saves = (await page.locator('.sheet__left-a').boundingBox())!
  const skills = (await page.locator('.sheet__left-b').boundingBox())!
  expect(skills.y).toBe(saves.y)
  expect(skills.x).toBeGreaterThan(saves.x + saves.width)
})
