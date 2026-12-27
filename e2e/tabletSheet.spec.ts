import { expect, test, type Page } from '@playwright/test'
import { chooseButton, expectStep, next, select } from './wizard.ts'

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

/* The look check of 27. 12. 2026: a long name, a three-digit HP and six conditions. */
const crowded = {
  ...wizard,
  name: 'Bartholomew Featherstonehaugh the Magnificent',
  maxHpOverride: 142,
  currentHp: 142,
  play: { conditions: ['Blinded', 'Charmed', 'Deafened', 'Frightened', 'Grappled', 'Poisoned'] },
}

async function openCrowded(page: Page, width: number, height: number, hash = ''): Promise<void> {
  await page.setViewportSize({ width, height })
  await page.addInitScript((payload) => localStorage.setItem('familliar:characters', payload), JSON.stringify([crowded]))
  await page.goto(`/#/character/${crowded.id}${hash}`)
}

for (const width of [1280, 1366]) {
  test(`at ${width} px the HP card stays on the line of the numbers and the Spells table needs no sideways scroll`, async ({ page }) => {
    await openCrowded(page, width, 700)
    await expect(page.locator('.sheet__hit-points-value')).toHaveText('142 / 142')
    const card = (await page.locator('.sheet__hit-points').boundingBox())!
    expect(card.y).toBe((await page.locator('.ability-card').first().boundingBox())!.y)
    const temp = (await page.locator('.sheet__temporary-hit-points').boundingBox())!
    expect(temp.x + temp.width).toBeLessThanOrEqual(card.x + card.width)
    await page.getByRole('tab', { name: 'Spells', exact: true }).click()
    const table = page.locator('.sheet__spell-table')
    await expect(table).toContainText('Fire Bolt')
    expect(await table.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  })
}

test('at 768 px the name and the conditions run under no button', async ({ page }) => {
  await openCrowded(page, 768, 1024)
  const name = (await page.getByRole('heading', { level: 1 }).boundingBox())!
  const mode = (await page.locator('.sheet__header-row .roll-mode').boundingBox())!
  expect(mode.y).toBeGreaterThanOrEqual(name.y + name.height)
  const add = (await page.getByRole('button', { name: /Add condition/ }).boundingBox())!
  for (const chip of await page.locator('.sheet__chip').all()) {
    const box = (await chip.boundingBox())!
    expect(box.x + box.width <= add.x || box.y + box.height <= add.y || box.y >= add.y + add.height).toBe(true)
  }
})

test('at 768 px a wizard step shows no empty card and its heading stays clear of the step bar', async ({ page }) => {
  await openCrowded(page, 768, 600, '/edit')
  const steps = page.getByRole('navigation', { name: 'Wizard steps' })
  await steps.getByRole('button', { name: /Proficiencies/ }).click()
  await expect(page.getByRole('heading', { name: 'Languages' })).toBeVisible()
  expect(await page.locator('.wizard__card').evaluateAll((cards) => cards.filter((card) => card.childNodes.length === 0 && card.getBoundingClientRect().height > 0).length)).toBe(0)
  for (const y of [60, 100, 140]) {
    await steps.getByRole('button', { name: /Proficiencies/ }).click()
    await expect(page.locator('.wizard__title')).toHaveText('Proficiencies')
    await page.evaluate((top) => window.scrollTo(0, top), y)
    await steps.getByRole('button', { name: /Class and level/ }).click()
    await expect(page.locator('.wizard__title')).toHaveText('Class and level')
    const bar = (await page.locator('.wizard__bar').boundingBox())!
    expect((await page.locator('.wizard__title').boundingBox())!.y, String(y)).toBeGreaterThanOrEqual(bar.y + bar.height)
  }
})

test('at 768 px a name in a fight breaks between words, not inside them', async ({ page }) => {
  const monster = { id: 'g', monster: { name: 'Adult Red Dragon', source: 'XMM' }, oneInitiative: false, members: [{ id: 'm', name: 'Vermithraxxus the Everburning Tyrant' }] }
  const combat = { round: 1, turn: 0, order: [{ kind: 'member', groupId: 'g', memberId: 'm', initiative: 10, bonus: 0 }], hp: {}, conditions: {}, adv: {}, saveResults: {} }
  const encounter = { id: 'enc', name: 'Lair', createdAt: '2026-12-27T10:00:00.000Z', updatedAt: '2026-12-27T10:00:00.000Z', party: { size: 4, level: 12 }, players: [], partySheets: [], groups: [monster], npcs: [], combat, notes: '' }
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.addInitScript((payload) => localStorage.setItem('familliar:encounters', payload), JSON.stringify({ schemaVersion: 9, encounters: [encounter] }))
  await page.goto('/#/dm/encounter/enc/run')
  const name = page.locator('.combat__name').filter({ hasText: 'Vermithraxxus' })
  await expect(name).toBeVisible()
  const lines = await name.evaluate((element) => {
    const text = [...element.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.includes('Vermi'))!
    const range = document.createRange()
    const start = text.textContent!.indexOf('Vermi')
    range.setStart(text, start)
    range.setEnd(text, start + 'Vermithraxxus'.length)
    return range.getClientRects().length
  })
  expect(lines).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(768)
})

test('at 768 px the text and tables of an open spell are read without scrolling sideways', async ({ page }) => {
  const reader = { ...wizard, classes: [{ ...wizard.classes[0]!, level: 9 }], levelOrder: Array.from({ length: 9 }, () => wizard.levelOrder[0]!), spellChoices: [{ className: 'Wizard', classSource: XPHB, spells: spells(['Fire Bolt', 'Confusion', 'Creation']) }] }
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.addInitScript((payload) => localStorage.setItem('familliar:characters', payload), JSON.stringify([reader]))
  await page.goto(`/#/character/${reader.id}`)
  await page.getByRole('tab', { name: 'Spells', exact: true }).click()
  const table = page.locator('.sheet__spell-table')
  await table.locator('.sheet__group-row-toggle').filter({ hasText: 'Creation' }).click()
  const text = table.locator('.sheet__spell-row-text')
  await expect(text.getByRole('row', { name: 'Gems 10 minutes' })).toBeVisible()
  for (const scrolled of [0, 1000]) {
    await table.evaluate((element, left) => (element.scrollLeft = left), scrolled)
    const box = (await text.boundingBox())!
    const panel = (await table.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(panel.x)
    expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width)
  }
})

test('a level 20 caster at 768 px: the heading stays clear of a step bar of several lines, labels do not touch their selects', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 600 })
  await page.goto('/#/new')
  await page.getByLabel('Character name').fill('Bartholomew Featherstonehaugh')
  const field = page.getByLabel('Character name')
  expect(await field.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  await select(page, 'Class').selectOption('Sorcerer|XPHB')
  await select(page, 'Level').selectOption('20')
  await page.getByRole('checkbox', { name: 'Arcana', exact: true }).check()
  await page.getByRole('checkbox', { name: 'Deception', exact: true }).check()
  await chooseButton(page, 'Wild Magic Sorcery').click()
  await next(page)
  await expectStep(page, 'Species')
  await select(page, 'Species').selectOption('Aarakocra|MPMM')
  const ability = page.locator('.species-spellcasting-ability-picker__field > select')
  await expect(ability).toHaveCSS('margin-left', '6px')
  await page.evaluate(() => window.scrollTo(0, 150))
  await page.getByRole('navigation', { name: 'Wizard steps' }).getByRole('button', { name: /Class and level/ }).click()
  await expect(page.locator('.wizard__title')).toHaveText('Class and level')
  const bar = (await page.locator('.wizard__bar').boundingBox())!
  expect(bar.height).toBeGreaterThan(110)
  expect((await page.locator('.wizard__title').boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height)
})
