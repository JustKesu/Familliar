import { expect, test, type Locator, type Page } from '@playwright/test'

/* D458: XGE/TCE features whose rest is untagged have use boxes. Seeds at schema 61. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

function seeded(id: string, className: string, subclass: string | null, level: number, extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 61,
    id,
    name: id,
    classes: [{ className, classSource: XPHB, subclass, level }],
    levelOrder: Array.from({ length: level }, () => ({ className, classSource: XPHB })),
    createdAtLevel: 1,
    abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 } },
    species: { name: 'Human', source: XPHB },
    speciesSize: 'M',
    background: { name: 'Acolyte', source: XPHB, skillProficiencies: ['insight', 'religion'], toolProficiency: "Calligrapher's Supplies" },
    classSkills: ['athletics', 'perception'],
    hitPointLevels: Array.from({ length: level - 1 }, (_, index) => ({ level: index + 2, kind: 'average', dieResult: 6 })),
    ...extra,
  }
}

const options = (featureType: string, ...names: string[]) => [{ featureType, choices: names.map((name) => ({ name, source: featureType === 'RN' ? 'TCE' : 'XGE' })) }]

async function openActions(page: Page, character: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
  await page.getByRole('tab', { name: 'Actions' }).click()
}

const counter = (page: Page, name: string, tab = 'Actions'): Locator => page.getByRole('tabpanel', { name: tab }).getByRole('group', { name: `${name} uses`, exact: true }).first()
const used = (page: Page, name: string): Locator => counter(page, name).locator('.sheet__use-box--used')

async function shortRest(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Short Rest', exact: true }).click()
  const drawer = page.getByRole('dialog', { name: 'Short Rest' })
  await drawer.getByRole('button', { name: 'Finish Short Rest' }).click()
  await expect(drawer).toHaveCount(0)
}

test('D458 a: Samurai 3 has 3 Fighting Spirit boxes in Bonus Action, back on a Long Rest only', async ({ page }) => {
  await openActions(page, seeded('d458-a', 'Fighter', 'Samurai', 3))
  const bonus = page.getByRole('tabpanel', { name: 'Actions' }).getByRole('region', { name: 'Bonus Action', exact: true })
  await expect(bonus.getByRole('group', { name: 'Fighting Spirit uses', exact: true })).toHaveCount(1)
  await expect(counter(page, 'Fighting Spirit').getByRole('button')).toHaveCount(3)
  await counter(page, 'Fighting Spirit').getByRole('button').first().click()
  await expect(used(page, 'Fighting Spirit')).toHaveCount(1)
  await shortRest(page)
  await expect(used(page, 'Fighting Spirit')).toHaveCount(1)
  await page.getByRole('button', { name: 'Long Rest', exact: true }).click()
  await expect(used(page, 'Fighting Spirit')).toHaveCount(0)
})

test('D458 b: Arcane Archer 3 has 2 Arcane Shot boxes, back on a Short Rest', async ({ page }) => {
  await openActions(page, seeded('d458-b', 'Fighter', 'Arcane Archer', 3, { optionalFeatureChoices: options('AS', 'Banishing Arrow', 'Grasping Arrow') }))
  await expect(counter(page, 'Arcane Shot').getByRole('button')).toHaveCount(2)
  await counter(page, 'Arcane Shot').getByRole('button').first().click()
  await expect(used(page, 'Arcane Shot')).toHaveCount(1)
  await shortRest(page)
  await expect(used(page, 'Arcane Shot')).toHaveCount(0)
})

for (const [level, uses] of [[3, 1], [15, 2]] as const) {
  test(`D458 c: a rune has ${uses} box(es) at Rune Knight ${level}, on Actions and Features`, async ({ page }) => {
    await openActions(page, seeded(`d458-c${level}`, 'Fighter', 'Rune Knight', level, { optionalFeatureChoices: options('RN', 'Cloud Rune', 'Frost Rune') }))
    await expect(counter(page, 'Cloud Rune').getByRole('button')).toHaveCount(uses)
    await expect(counter(page, 'Frost Rune').getByRole('button')).toHaveCount(uses)
    await page.getByRole('tab', { name: 'Features' }).click()
    await expect(counter(page, 'Cloud Rune', 'Features').getByRole('button')).toHaveCount(uses)
  })
}

test('D458 d: the feat Second Chance and the invocation Tomb of Levistus have one box each', async ({ page }) => {
  await openActions(
    page,
    seeded('d458-d', 'Warlock', null, 5, {
      species: { name: 'Halfling', source: XPHB },
      speciesSize: 'S',
      optionalFeatureChoices: options('EI', 'Tomb of Levistus'),
      featAsiChoices: [{ level: 4, kind: 'feat', name: 'Second Chance', source: 'XGE', chosenAbility: 'charisma' }],
    }),
  )
  await expect(counter(page, 'Second Chance').getByRole('button')).toHaveCount(1)
  await expect(counter(page, 'Tomb of Levistus').getByRole('button')).toHaveCount(1)
})
