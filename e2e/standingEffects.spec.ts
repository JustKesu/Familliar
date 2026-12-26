import { expect, test, type Page } from '@playwright/test'

/* D477: always-on effects written only in rules text. Seeded at schema 61. */
const STORAGE_KEY = 'familliar:characters'
const XPHB = 'XPHB'

function seeded(id: string, className: string, subclass: string, level: number, species: { name: string; source: string }, feats: object[] = []) {
  return {
    schemaVersion: 61,
    id,
    name: id,
    classes: [{ className, classSource: XPHB, subclass, level }],
    levelOrder: Array.from({ length: level }, () => ({ className, classSource: XPHB })),
    createdAtLevel: level,
    // STR 10 (+0), DEX 14 (+2), INT 16 (+3).
    abilityScores: { method: 'roll', scores: { strength: 10, dexterity: 14, constitution: 12, intelligence: 16, wisdom: 10, charisma: 10 } },
    species,
    speciesSize: 'M',
    background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
    featAsiChoices: feats,
    maxHpOverride: 20,
    currentHp: 20,
  }
}

async function open(page: Page, subject: { id: string }): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([subject]) },
  )
  await page.goto(`/#/character/${subject.id}`)
}

async function breakdown(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click()
  return page.getByRole('dialog')
}

const feat = (className: string, level: number, name: string, source: string, extra: object = {}) => ({ kind: 'feat', className, classSource: XPHB, level, name, source, ...extra })

test('a: a Warforged Champion with Tavern Brawler: Armour Class, Advantage on Initiative, 1d4 fists and the critical range', async ({ page }) => {
  await open(page, seeded('standing-a', 'Fighter', 'Champion', 4, { name: 'Warforged', source: 'EFA' }, [feat('Fighter', 4, 'Tavern Brawler', XPHB, { abilityIncreases: { constitution: 1 } })]))
  const armour = await breakdown(page, 'Armour Class breakdown')
  await expect(armour.locator('.drawer__value')).toHaveText('13')
  await expect(armour).toContainText('Integrated Protection (Warforged): +1')
  await page.keyboard.press('Escape')
  await expect(await breakdown(page, 'Initiative breakdown')).toContainText('Remarkable Athlete: Advantage on Initiative rolls')
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Actions' }).click()
  const row = page.getByRole('tabpanel', { name: 'Actions' }).locator('.sheet__action-row', { hasText: 'Unarmed Strike' }).first()
  await expect(row).toContainText('1d4')
  await expect(row).toContainText('Critical Hit on 19–20')
})

test('b: a Thief at 390 px shows the climb speed without widening the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, seeded('standing-b', 'Rogue', 'Thief', 3, { name: 'Human', source: XPHB }))
  const speed = await breakdown(page, 'Speed breakdown')
  await expect(speed.locator('.drawer__value')).toHaveText('30 ft., climb 30 ft.')
  await expect(speed).toContainText('Second-Story Work')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test("c: Potent Dragonmark lists the mark's spells and counts its extra slot", async ({ page }) => {
  await open(
    page,
    seeded('standing-c', 'Wizard', 'Evoker', 8, { name: 'Human', source: XPHB }, [
      feat('Wizard', 4, 'Mark of Storm', 'EFA', { chosenAbility: 'intelligence' }),
      feat('Wizard', 8, 'Potent Dragonmark', 'EFA', { chosenAbility: 'intelligence' }),
    ]),
  )
  await page.getByRole('tab', { name: 'Spells' }).click()
  const spells = page.getByRole('tabpanel', { name: 'Spells' })
  await expect(spells.locator('.sheet__spell-name', { hasText: /^Levitate$/ })).toHaveCount(1)
  await page.getByRole('tab', { name: 'Features' }).click()
  const features = page.getByRole('tabpanel', { name: 'Features' })
  await expect(features.getByRole('group', { name: /^Potent Dragonmark uses$/ }).first()).toBeVisible()
})

test('d: a Ranger 6 climbs and swims at the raised walking speed (Roving, D480)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, seeded('standing-d', 'Ranger', 'Hunter', 6, { name: 'Human', source: XPHB }))
  const speed = await breakdown(page, 'Speed breakdown')
  await expect(speed.locator('.drawer__value')).toHaveText('40 ft., swim 40 ft., climb 40 ft.')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
