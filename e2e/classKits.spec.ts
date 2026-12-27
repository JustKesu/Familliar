import { expect, test, type Locator, type Page } from '@playwright/test'

/* D503 to D505: free casts, pools, subclass attacks and growing dice that were missing. Seeds at schema 61, Dexterity and Wisdom 14, Charisma 15. */
const STORAGE_KEY = 'familliar:characters'

type Held = { className: string; subclass: string | null; level: number }

function seeded(id: string, held: Held[], extra: Record<string, unknown> = {}) {
  const classes = held.map((entry) => ({ classSource: 'XPHB', ...entry }))
  const levelOrder = held.flatMap(({ className, level }) => Array.from({ length: level }, () => ({ className, classSource: 'XPHB' })))
  return {
    schemaVersion: 61,
    id,
    name: id,
    classes,
    levelOrder,
    createdAtLevel: levelOrder.length,
    abilityScores: { method: 'roll', scores: { strength: 16, dexterity: 14, constitution: 13, intelligence: 10, wisdom: 14, charisma: 15 } },
    species: { name: 'Human', source: 'XPHB' },
    speciesSize: 'M',
    background: { name: 'Acolyte', source: 'XPHB', skillProficiencies: ['insight', 'religion'], toolProficiency: "Calligrapher's Supplies" },
    ...extra,
  }
}

async function openTab(page: Page, character: { id: string }, tab: string): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto(`/#/character/${character.id}`)
  await page.getByRole('tab', { name: tab }).click()
}

const panel = (page: Page, name = 'Actions'): Locator => page.getByRole('tabpanel', { name })
const attack = (page: Page, name: string): Locator => panel(page).locator('tr.sheet__action-row').filter({ has: page.getByRole('button', { name: `${name} breakdown`, exact: true }) })
const feature = (page: Page, name: string, tab = 'Actions'): Locator => panel(page, tab).locator('.sheet__group-row').filter({ has: page.locator('.sheet__group-row-name').getByText(name, { exact: true }) })
const overflow = (page: Page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth
    const rows = [...document.querySelectorAll('#sheet-panel-actions .sheet__action-row, #sheet-panel-actions .sheet__action-row *')]
    return [document.documentElement.scrollWidth > width ? 'page' : null, ...rows.filter((node) => node.getBoundingClientRect().right > width + 1).map((node) => node.className)].filter(Boolean)
  })

for (const width of [1366, 390, 360]) {
  test(`a: a multiclass Soulknife has the Psychic Blade and Sneak Attack by Rogue level at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const rogue = seeded('kit-a', [{ className: 'Rogue', subclass: 'Soulknife', level: 5 }, { className: 'Barbarian', subclass: null, level: 2 }], {
      inventory: [
        { name: 'Shortsword', source: 'XPHB', quantity: 1, equipped: 'held' },
        { name: 'Club', source: 'XPHB', quantity: 1, equipped: 'held' },
      ],
    })
    await openTab(page, rogue, 'Actions')
    await expect(attack(page, 'Psychic Blade')).toContainText('1d6 + 3')
    await expect(attack(page, 'Psychic Blade')).toContainText('Mastery: Vex')
    await expect(attack(page, 'Psychic Blade').getByRole('combobox')).toHaveCount(0)
    await expect(attack(page, 'Shortsword')).toContainText('Sneak Attack: +3d6 extra damage (once per turn, not included)')
    await expect(attack(page, 'Shortsword')).toContainText('Rage: +2 damage')
    await expect(attack(page, 'Club')).not.toContainText('Sneak Attack')
    await expect(feature(page, 'Sneak Attack')).toContainText('3d6')
    await expect(feature(page, 'Psionic Power')).toContainText('1d8 Psionic Energy Die')
    expect(await overflow(page)).toEqual([])
    await feature(page, 'Sneak Attack').getByRole('button', { name: 'Roll Sneak Attack damage' }).click()

    // On a phone the tab sits under More.
    if (width < 768) return
    await page.getByRole('tab', { name: 'Features' }).click()
    await expect(feature(page, 'Sneak Attack', 'Features & Traits')).toContainText('3d6')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })
}

test('b: Fey Wanderer 11 casts Summon Fey once without a slot, back on a Long Rest', async ({ page }) => {
  await openTab(page, seeded('kit-b', [{ className: 'Ranger', subclass: 'Fey Wanderer', level: 11 }]), 'Spells')
  const use = panel(page, 'Spells').getByRole('button', { name: 'Use Summon Fey', exact: true })
  await use.first().click()
  await expect(use.first()).toBeDisabled()
  await page.getByRole('button', { name: /^long rest$/i }).click()
  await expect(use.first()).toBeEnabled()
})

test('c: Star Map casts Guiding Bolt from the boxes of the feature, and the Archer is an attack', async ({ page }) => {
  await openTab(page, seeded('kit-c', [{ className: 'Druid', subclass: 'Circle of the Stars', level: 10 }]), 'Actions')
  await expect(attack(page, 'Archer (Starry Form)')).toContainText('2d8 + 2')
  const boxes = feature(page, 'Star Map').locator('.sheet__use-box')
  await expect(boxes).toHaveCount(2)
  await page.getByRole('tab', { name: 'Spells' }).click()
  await panel(page, 'Spells').getByRole('button', { name: 'Use Guiding Bolt', exact: true }).first().click()
  await page.getByRole('tab', { name: 'Actions' }).click()
  await expect(feature(page, 'Star Map').locator('.sheet__use-box--used')).toHaveCount(1)
})

test('d: dice pools count by the level in their own class', async ({ page }) => {
  await openTab(page, seeded('kit-d', [{ className: 'Barbarian', subclass: 'Path of the Zealot', level: 6 }, { className: 'Warlock', subclass: 'Celestial Patron', level: 3 }]), 'Actions')
  await expect(feature(page, 'Warrior of the Gods').locator('.sheet__use-box')).toHaveCount(5)
  await expect(feature(page, 'Warrior of the Gods')).toContainText('1d12')
  await expect(feature(page, 'Healing Light').locator('.sheet__use-box')).toHaveCount(4)
  await expect(attack(page, 'Unarmed Strike')).toContainText('Divine Fury: +1d6 + 3 necrotic or radiant')
})

for (const width of [1366, 390]) {
  test(`e: the forms of the Beast are attacks at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openTab(page, seeded('kit-e', [{ className: 'Barbarian', subclass: 'Path of the Beast', level: 9 }]), 'Actions')
    for (const [name, damage] of [['Bite', '1d8 + 3'], ['Claws', '1d6 + 3'], ['Tail', '1d8 + 3']]) await expect(attack(page, `${name} (Form of the Beast)`)).toContainText(damage)
    await expect(attack(page, 'Claws (Form of the Beast)')).toContainText('Only while your Rage is active')
    await expect(feature(page, 'Rage')).toContainText('+3 damage')
    expect(await overflow(page)).toEqual([])
  })
}

for (const width of [1366, 390]) {
  test(`f: College of Whispers and Soulknife each keep their own Psychic Blades at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openTab(page, seeded('kit-f', [{ className: 'Bard', subclass: 'College of Whispers', level: 5 }, { className: 'Rogue', subclass: 'Soulknife', level: 3 }]), 'Actions')
    await expect(feature(page, 'Psychic Blades')).toHaveCount(2)
    await expect(feature(page, 'Psychic Blades').filter({ hasText: 'Whispers' })).toContainText('3d6')
    await expect(feature(page, 'Psychic Blades').filter({ hasText: 'Soulknife' })).toHaveCount(1)
    expect(await overflow(page)).toEqual([])
  })
}

test('D503: a spell the subclass only casts for free can still be prepared in Manage Spells', async ({ page }) => {
  const spells = ['Guidance', 'Druidcraft', 'Scrying', 'Cure Wounds'].map((name) => ({ name, source: 'XPHB' }))
  const druid = seeded('kit-dreams', [{ className: 'Druid', subclass: 'Circle of Dreams', level: 14 }], { spellChoices: [{ className: 'Druid', classSource: 'XPHB', spells }] })
  await openTab(page, druid, 'Spells')
  const rows = panel(page, 'Spells').locator('.sheet__spell-row--cast', { has: page.locator('.sheet__spell-name', { hasText: /^Scrying$/ }) })
  await expect(rows.first()).toBeVisible()
  await page.getByRole('button', { name: 'Manage Spells', exact: true }).click()
  const manage = page.getByRole('dialog', { name: 'Manage Spells' })
  await expect(manage.locator('.manage-spells__counter').last()).toHaveText(/^Prepared: 2\//)
  const add = manage.getByRole('region', { name: 'Add Spells' }).locator('.manage-spells__row', { has: page.locator('.manage-spells__name', { hasText: /^Scrying$/ }) }).getByRole('button').first()
  await add.click()
  await expect(manage.locator('.manage-spells__counter').last()).toHaveText(/^Prepared: 1\//)
  await expect(rows).toHaveCount(0)
  await add.click()
  await expect(rows.first()).toBeVisible()
})
