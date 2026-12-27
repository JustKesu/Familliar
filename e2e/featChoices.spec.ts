import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectStep, nextButton, stepBar } from './wizard.ts'

/* D500-D502: species casts, feat prerequisites and the choices of four feats. Seeded at schema 82, before the choices existed. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

const subject = (id: string, className: string, feats: Record<string, unknown>[], extra: Record<string, unknown> = {}) => ({
  schemaVersion: 82,
  id,
  name: id,
  classes: [{ className, classSource: XPHB, subclass: null, level: 8 }],
  levelOrder: Array.from({ length: 8 }, () => ({ className, classSource: XPHB })),
  createdAtLevel: 8,
  abilityScores: { method: 'roll', scores: { strength: 14, dexterity: 14, constitution: 14, intelligence: 14, wisdom: 14, charisma: 14 } },
  species: { name: 'Orc', source: XPHB },
  speciesSize: 'M',
  background: { name: 'Sage', source: XPHB, skillProficiencies: ['arcana', 'history'], toolProficiency: "Calligrapher's Supplies" },
  grantedFeats: feats.map((feat, n) => ({ id: `f${n}`, origin: 'manual', source: XPHB, ...feat })),
  ...extra,
})

async function open(page: Page, character: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
}

/** A phone keeps this tab under More. */
async function openFeatures(page: Page): Promise<Locator> {
  const phone = page.viewportSize()!.width < 600
  if (phone) await page.getByRole('tab', { name: 'More' }).click()
  await page.getByRole(phone ? 'button' : 'tab', { name: 'Features & Traits' }).click()
  return page.getByRole('tabpanel', { name: 'Features & Traits' })
}

async function openManage(page: Page): Promise<Locator> {
  await openFeatures(page)
  await page.getByRole('button', { name: 'Manage Feats', exact: true }).click()
  return page.getByRole('dialog', { name: 'Manage Feats' })
}

const option = (select: Locator, text: string): Locator => select.locator('option', { hasText: text })

for (const width of [1366, 390]) {
  test(`a: the four feats ask for their choices and show them after a reload at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(
      page,
      subject('fc-a', 'Wizard', [
        { name: 'Elemental Adept', chosenAbility: 'intelligence' },
        { name: 'Metamagic Adept', source: 'TCE' },
        { name: 'Eldritch Adept', source: 'TCE' },
        { name: 'Fighting Initiate', source: 'TCE' },
      ]),
    )
    const manage = await openManage(page)
    await manage.getByRole('combobox', { name: 'Damage type' }).selectOption('Cold')
    await manage.getByRole('combobox', { name: 'Metamagic 1' }).selectOption({ label: 'Subtle Spell' })
    const second = manage.getByRole('combobox', { name: 'Metamagic 2' })
    await expect(option(second, 'Subtle Spell')).toHaveJSProperty('disabled', true)
    await second.selectOption({ label: 'Careful Spell' })
    const invocation = manage.getByRole('combobox', { name: 'Invocation' })
    await expect(option(invocation, 'Agonizing Blast')).toHaveText('Agonizing Blast (only for a Warlock)')
    await expect(option(invocation, 'Agonizing Blast')).toHaveJSProperty('disabled', true)
    await invocation.selectOption({ label: 'Armor of Shadows' })
    await manage.getByRole('combobox', { name: 'Fighting Style' }).selectOption({ label: 'Blind Fighting' })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    await page.reload()
    const features = await openFeatures(page)
    await expect(features.getByText('Damage type: Cold')).toHaveCount(1)
    for (const name of ['Subtle Spell', 'Careful Spell', 'Armor of Shadows', 'Blind Fighting']) await expect(features.getByText(name, { exact: true }).first()).toBeVisible()
    await page.getByRole('tab', { name: 'Spells' }).click()
    await expect(page.getByRole('tabpanel', { name: 'Spells' }).getByText('Mage Armor', { exact: true }).first()).toBeVisible()
  })
}

test('b: Lightly Armored opens Moderately Armored, Keen Mind doubles a held skill, Resilient leaves out the class saves', async ({ page }) => {
  await open(page, subject('fc-b', 'Wizard', [{ name: 'Lightly Armored', chosenAbility: 'dexterity' }, { name: 'Keen Mind', chosenAbility: 'intelligence' }, { name: 'Resilient' }]))
  const manage = await openManage(page)
  await expect(manage.getByRole('button', { name: 'Add Moderately Armored', exact: true })).toBeVisible()
  await expect(manage.getByRole('button', { name: 'Add Heavily Armored', exact: true })).toHaveCount(0)

  const skill = manage.getByRole('combobox', { name: 'Keen Mind skill' })
  await expect(option(skill, 'Arcana')).toHaveText('Arcana (from background, gives Expertise)')
  await skill.selectOption('arcana')
  await expect(skill).toHaveValue('arcana')

  const resilient = manage.getByRole('listitem').filter({ hasText: 'Resilient' }).getByRole('combobox', { name: 'Ability' })
  await expect(option(resilient, 'Wisdom')).toHaveText('Wisdom (already proficient in this save)')
  await expect(option(resilient, 'Constitution')).toHaveJSProperty('disabled', false)

  await page.reload()
  // Intelligence 14 with Keen Mind is 15 (+2), and Expertise at level 8 adds +6.
  await expect(page.locator('.sheet__skills li', { hasText: 'Arcana' })).toContainText('+8')
})

test('c: a Firbolg casts Detect Magic once for free', async ({ page }) => {
  await open(page, subject('fc-c', 'Fighter', [], { species: { name: 'Firbolg', source: 'MPMM' } }))
  await page.getByRole('tab', { name: 'Spells' }).click()
  const use = page.getByRole('tabpanel', { name: 'Spells' }).getByRole('button', { name: 'Use Detect Magic', exact: true })
  await use.click()
  await expect(use).toBeDisabled()
})

test('d: a character saved with Eldritch Adept before its choices existed still gets through Edit Character', async ({ page }) => {
  const paladin = { className: 'Paladin', classSource: XPHB }
  const refs = (names: string[]) => names.map((name) => ({ name, source: XPHB }))
  const saved = {
    ...subject('fc-d', 'Paladin', []),
    schemaVersion: 80,
    classes: [{ ...paladin, subclass: 'Oath of Glory', level: 5 }],
    levelOrder: Array.from({ length: 5 }, () => paladin),
    createdAtLevel: 5,
    background: { name: 'Sage', source: XPHB, skillProficiencies: ['arcana', 'history'], toolProficiency: "Calligrapher's Supplies", originFeatOverride: { name: 'Tough', source: XPHB } },
    abilityBonus: { constitution: 2, wisdom: 1 },
    languages: refs(['Common', 'Elvish', 'Dwarvish']).map((language, n) => ({ ...language, grantedBy: n === 0 ? 'automatic' : 'creation' })),
    classSkills: ['athletics', 'insight'],
    masteries: [{ name: 'Javelin' }, { name: 'Longsword' }],
    fightingStyles: [{ ...paladin, name: 'Defense', source: XPHB }],
    spellChoices: [{ ...paladin, spells: refs(['Cure Wounds', 'Bless', 'Aid', 'Gentle Repose', 'Command', 'Lesser Restoration']) }],
    hitPointLevels: [2, 3, 4, 5].map((level) => ({ level, dieResult: 6, kind: 'average' })),
    grantedFeats: [],
    featAsiChoices: [{ level: 4, kind: 'feat', name: 'Eldritch Adept', source: 'TCE' }],
  }
  await open(page, saved)
  await expect(page.locator('.sheet__skills')).toBeVisible()
  await page.goto('/#/character/fc-d/edit')
  await stepBar(page).getByRole('button', { name: /ASI \/ Feat/i }).click()
  await expectStep(page, 'ASI / Feat')
  await nextButton(page).click()
  await expectStep(page, 'Hit points')
})
