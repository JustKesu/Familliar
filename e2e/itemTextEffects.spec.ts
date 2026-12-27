import { expect, test, type Page } from '@playwright/test'

/* D482. DEX 13 (+1), WIS 12 (+1), STR 8 (-1); Human Fighter 2, PB +2. */
const STORAGE_KEY = 'familliar:characters'
const attuned = (name: string, source = 'XDMG', extra: Record<string, unknown> = {}) => ({ name, source, quantity: 1, attuned: true, ...extra })

async function open(page: Page, inventory: Record<string, unknown>[], extra: Record<string, unknown> = {}): Promise<void> {
  const character = {
    schemaVersion: 66,
    id: 'items',
    name: 'items',
    classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 2 }],
    createdAtLevel: 1,
    abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 13, constitution: 10, intelligence: 14, wisdom: 12, charisma: 16 } },
    species: { name: 'Human', source: 'XPHB' },
    speciesSize: 'M',
    spellChoices: [],
    inventory,
    ...extra,
  }
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto('/#/character/items')
}

async function breakdown(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click()
  return page.getByRole('dialog')
}

test('a: the Robe of the Archmagi sets the base Armour Class and a conditional +5 is named, not added', async ({ page }) => {
  await open(page, [attuned('Robe of the Archmagi'), attuned('Quarterstaff of the Acrobat')])
  const armour = await breakdown(page, 'Armour Class breakdown')
  await expect(armour.locator('.drawer__value')).toHaveText('16')
  await expect(armour).toContainText('Robe of the Archmagi base')
  await expect(armour).toContainText('considered (+5) — not applied: only as a Reaction')
})

test('b: at 390 px Initiative counts a bonus to ability checks and Speed lists the item movement', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, [attuned('Stone of Good Luck'), attuned('Cloak of Arachnida'), { name: 'Ring of Swimming', source: 'XDMG', quantity: 1 }])
  const initiative = await breakdown(page, 'Initiative breakdown')
  await expect(initiative).toContainText('+2')
  await expect(initiative).toContainText('Stone of Good Luck: +1')
  await page.keyboard.press('Escape')
  await expect((await breakdown(page, 'Speed breakdown')).locator('.drawer__value')).toHaveText('30 ft., swim 40 ft., climb 30 ft.')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test('c: Wraps of Unarmed Power, a held Wooden Staff, save advantage and a language reach the sheet', async ({ page }) => {
  await open(page, [
    { name: '+2 Wraps of Unarmed Power', source: 'XDMG', quantity: 1 },
    { name: 'Wooden Staff', source: 'XPHB', quantity: 1, equipped: 'held' },
    attuned('Mantle of Spell Resistance'),
    attuned('Belt of Dwarvenkind'),
  ])
  await expect(page.getByText('Advantage on saving throws against spells (Mantle of Spell Resistance)')).toBeVisible()
  await expect(page.getByText(/Dwarvish/).first()).toBeVisible()
  await page.getByRole('tab', { name: 'Actions' }).click()
  const actions = page.getByRole('tabpanel', { name: 'Actions' })
  const unarmed = actions.locator('.sheet__action-row', { hasText: 'Unarmed Strike' }).first()
  await expect(unarmed).toContainText('+3')
  await expect(unarmed).toContainText('Force damage or the normal type')
  await expect(actions.locator('.sheet__action-row', { hasText: 'Wooden Staff' }).first()).toContainText('1d6')
})

test('c2: at 390 px worn Dragon Scale Mail helps against dragon breath, a shield that is not held does not (D518)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, [attuned('Red Dragon Scale Mail', 'XDMG', { equipped: 'worn' }), attuned('Spellguard Shield')])
  await expect(page.getByText('Advantage on saving throws against the breath weapons of Dragons (Red Dragon Scale Mail)')).toBeVisible()
  await expect(page.getByText(/\(Spellguard Shield\)/)).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
})

for (const width of [1280, 390]) {
  test(`c3: at ${width} px a skill names the Advantage of an item and the Disadvantage of worn armour (D521)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, [
      { name: 'Winter Camouflage', source: 'FRHoF', quantity: 1 },
      { name: 'Chain Mail', source: 'XPHB', quantity: 1, equipped: 'worn' },
      attuned('Belt of Dwarvenkind'),
    ])
    await page.getByRole('button', { name: 'Skills details' }).click()
    const skills = page.getByRole('dialog')
    await expect(skills).toContainText('Winter Camouflage: Advantage on Dexterity (Stealth) checks in an appropriate environment')
    await expect(skills).toContainText('Chain Mail: Disadvantage on Dexterity (Stealth) checks')
    await expect(skills).toContainText('Belt of Dwarvenkind: Advantage on Charisma (Persuasion) checks to interact with dwarves and duergar')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    if (process.env.SHOTS) {
      await skills.getByText(/Chain Mail: Disadvantage/).scrollIntoViewIfNeeded()
      await page.screenshot({ path: `/tmp/z/skills-${width}.png` })
    }
  })
}

for (const width of [1280, 390]) {
  test(`c4: at ${width} px weapon and spell attacks name the Advantage of a Ring of Elemental Command (D523)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const wand = { name: 'Bolt Wand', kind: 'other', spells: [{ name: 'Fire Bolt', source: 'XPHB', uses: { kind: 'atWill' }, caster: { kind: 'fixed', attackBonus: 5 } }] }
    await open(page, [
      attuned('Ring of Elemental Command (Fire)'),
      { name: 'Longsword', source: 'XPHB', quantity: 1, equipped: 'held' },
      { name: 'Bolt Wand', source: 'custom', quantity: 1, custom: wand },
    ])
    const note = 'Advantage against Elementals (Ring of Elemental Command)'
    await page.getByRole('tab', { name: 'Actions' }).click()
    const actions = page.getByRole('tabpanel', { name: 'Actions' })
    for (const name of ['Longsword', 'Unarmed Strike', 'Fire Bolt']) await expect(actions.locator('.sheet__action-row', { hasText: name }).first()).toContainText(note)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    if (process.env.SHOTS) await actions.screenshot({ path: `/tmp/z/attack-${width}.png` })
    await page.getByRole('tab', { name: 'Spells' }).click()
    const row = page.getByRole('tabpanel', { name: 'Spells' }).locator('.sheet__spell-row', { hasText: 'Fire Bolt' }).first()
    await row.getByRole('button').first().click()
    await expect(page.getByRole('tabpanel', { name: 'Spells' })).toContainText(note)
    if (process.env.SHOTS) await page.screenshot({ path: `/tmp/z/spells-${width}.png` })
  })
}

for (const width of [1280, 390]) {
  test(`c5: at ${width} px Armour Class names the items that give attackers Disadvantage (D526)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await open(page, [attuned('Cloak of Displacement'), attuned('Ring of Elemental Command (Fire)'), attuned('Spellguard Shield')])
    const armour = await breakdown(page, 'Armour Class breakdown')
    await expect(armour).toContainText('Disadvantage on attack rolls against you (Cloak of Displacement), except at Speed 0')
    await expect(armour).toContainText('Disadvantage on attack rolls by Elementals against you (Ring of Elemental Command).')
    await expect(armour).not.toContainText('Spellguard Shield')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    if (process.env.SHOTS) await page.screenshot({ path: `/tmp/z/ac-${width}.png` })
  })
}

test('d: at 390 px a death save adds the Cloak of Protection (D484)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    Math.random = () => 0.42 // d20 = 9
  })
  await open(page, [attuned('Cloak of Protection')], { currentHp: 0, maxHpOverride: 12 })
  const roll = page.getByRole('button', { name: 'Roll death save' })
  await expect(roll).toHaveText('d20+1')
  await roll.click()
  await expect(page.getByText('Rolled 9 + 1 = 10 — a success.').first()).toBeVisible()
  await page.getByRole('button', { name: 'Hit points details' }).click()
  await expect(page.getByRole('dialog')).toContainText('Added to the roll: Cloak of Protection +1')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

for (const [label, className, subclass, level, roll, text] of [
  ['Monk 14 adds the Proficiency Bonus', 'Monk', null, 14, 'd20+5', 'Rolled 5 + 5 = 10 — a success.'],
  ['Champion 18 is back up on an 18', 'Fighter', 'Champion', 18, 'd20 ADV', 'Rolled 18 and 18, kept 18, which counts as a 20 — back up on 1 hit point.'],
] as const) {
  test(`e: death save, ${label} (D492)`, async ({ page }) => {
    await page.addInitScript((value) => {
      Math.random = () => value
    }, className === 'Monk' ? 0.22 : 0.87)
    await open(page, [], { classes: [{ className, classSource: 'XPHB', subclass, level }], currentHp: 0, maxHpOverride: 90 })
    const button = page.getByRole('button', { name: 'Roll death save' })
    await expect(button).toHaveText(roll)
    await button.click()
    await expect(page.getByText(text).first()).toBeVisible()
  })
}

test('f: at 390 px a character with Durable rolls two dice for a death save and keeps the higher (D492)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, [attuned('Cloak of Protection')], { grantedFeats: [{ name: 'Durable', source: 'XPHB', origin: 'manual' }], currentHp: 0, maxHpOverride: 12 })
  const roll = page.getByRole('button', { name: 'Roll death save' })
  await expect(roll).toHaveText('d20+1 ADV')
  // d20 = 5, then 15
  await page.evaluate(() => {
    const rolls = [0.22, 0.72]
    Math.random = () => rolls.shift() ?? 0.5
  })
  await roll.click()
  await expect(page.getByText('Rolled 5 and 15, kept 15 + 1 = 16 — a success.').first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  // The button must not push the Temp value out of the narrow HP card.
  const hidden = await page.getByRole('group', { name: 'Death saving throws' }).evaluate((element) => {
    const card = (element as unknown as { parentElement: { scrollWidth: number; clientWidth: number } }).parentElement
    return card.scrollWidth - card.clientWidth
  })
  expect(hidden).toBeLessThanOrEqual(1)
  if (process.env.SHOTS) await page.screenshot({ path: '/tmp/z/death.png' })
})
