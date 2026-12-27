import { expect, test, type Page } from '@playwright/test'

/* D488: what a higher slot changes in prose only, weapon cantrips and range features. Seeded at schema 78. */
const STORAGE_KEY = 'familliar:characters'

const seeded = (className: string, subclass: string, level: number, spells: [string, string][], extra: object = {}) => ({
  schemaVersion: 78,
  id: 'slots',
  name: 'slots',
  classes: [{ className, classSource: 'XPHB', subclass, level }],
  abilityScores: { method: 'standardArray', scores: { strength: 10, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 8, charisma: 15 } },
  species: { name: 'Human', source: 'XPHB' },
  spellChoices: [{ className, classSource: 'XPHB', spells: spells.map(([name, source]) => ({ name, source })) }],
  ...extra,
})

async function openSpells(page: Page, character: object): Promise<void> {
  await page.addInitScript(
    ({ key, payload }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, payload)
    },
    { key: STORAGE_KEY, payload: JSON.stringify([character]) },
  )
  await page.goto('/#/character/slots')
  await page.getByRole('tab', { name: 'Spells' }).click()
}

const row = (page: Page, level: string, name: string) => page.getByRole('region', { name: `${level} Level` }).locator('.sheet__spell-row').filter({ hasText: name })
const concentratingOn = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0].play?.concentratingOn?.name ?? null, STORAGE_KEY)

for (const width of [1280, 390]) {
  test(`a higher slot changes duration, Concentration and hits at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openSpells(page, seeded('Sorcerer', 'Draconic Sorcery', 9, [['Major Image', 'XPHB'], ['Haste', 'XPHB'], ['Magic Missile', 'XPHB']]))
    await expect(row(page, '3rd', 'Major Image')).toContainText('Concentration')
    await expect(row(page, '4th', 'Major Image')).not.toContainText('Concentration')

    await row(page, '3rd', 'Haste').getByRole('button', { name: 'Cast Haste' }).click()
    await expect.poll(() => concentratingOn(page)).toBe('Haste')
    await row(page, '4th', 'Major Image').getByRole('button', { name: 'Cast Major Image' }).click()
    await expect(page.getByRole('region', { name: '4th Level' }).getByRole('button', { name: 'Cast Major Image' })).toBeVisible()
    await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0].play.spentSpellSlots.ordinary['4'], STORAGE_KEY)).toBe(1)
    expect(await concentratingOn(page)).toBe('Haste')

    if (width < 700) for (const level of ['4th', '1st']) await row(page, level, level === '4th' ? 'Major Image' : 'Magic Missile').locator('.sheet__group-row-toggle').click()
    await expect(row(page, '4th', 'Major Image')).toContainText('Until dispelled')
    await expect(row(page, '1st', 'Magic Missile')).toContainText('3 darts')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

test('Booming Blade shows no spell attack; Spell Sniper lengthens Fire Bolt on both tabs', async ({ page }) => {
  await openSpells(page, seeded('Sorcerer', 'Draconic Sorcery', 5, [['Booming Blade', 'TCE'], ['Fire Bolt', 'XPHB']], { grantedFeats: [{ origin: 'manual', id: '0', name: 'Spell Sniper', source: 'XPHB' }] }))
  const cantrip = (name: string) => page.locator('.sheet__spell-row').filter({ hasText: name })
  await expect(cantrip('Fire Bolt').getByRole('button', { name: /Fire Bolt spell attack/ })).toBeVisible()
  await expect(cantrip('Fire Bolt')).toContainText('180 feet')
  await expect(cantrip('Fire Bolt')).toContainText('range +60 ft. (Spell Sniper)')
  await expect(cantrip('Booming Blade')).toContainText("uses your weapon's attack roll")
  await expect(cantrip('Booming Blade').getByRole('button', { name: /spell attack/ })).toHaveCount(0)

  await page.getByRole('tab', { name: 'Actions' }).click()
  const actions = page.getByRole('tabpanel', { name: 'Actions' })
  await expect(actions).toContainText('180 feet')
  await expect(actions).toContainText("uses your weapon's attack roll")
  await expect(actions.getByRole('button', { name: /Booming Blade spell attack/ })).toHaveCount(0)
})

for (const width of [1280, 390]) {
  test(`True Strike has its own line for each proficient weapon in hand at ${width} px (D520)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const inventory = [
      { name: 'Light Crossbow', source: 'XPHB', quantity: 1, equipped: 'held' },
      { name: 'Greatsword', source: 'XPHB', quantity: 1, equipped: 'held' },
    ]
    await openSpells(page, seeded('Sorcerer', 'Draconic Sorcery', 5, [['True Strike', 'XPHB']], {
      inventory,
      abilityScores: { method: 'standardArray', scores: { strength: 10, dexterity: 8, constitution: 13, intelligence: 12, wisdom: 14, charisma: 15 } },
    }))
    await page.getByRole('tab', { name: 'Actions' }).click()
    const line = page.locator('.sheet__action-row').filter({ hasText: 'True Strike' })
    await expect(line).toHaveCount(1)
    await expect(line).toContainText('True Strike (Light Crossbow)')
    // Charisma +2 and proficiency +3; the plain Light Crossbow has Dexterity -1.
    await expect(line.getByRole('button', { name: 'Roll True Strike (Light Crossbow) to hit' })).toHaveText('+5')
    await expect(line).toContainText('1d8 + 2')
    await expect(line).toContainText('1d6 Radiant')
    await line.getByRole('button', { name: 'True Strike (Light Crossbow) breakdown' }).click()
    await expect(page.getByRole('dialog')).toContainText('charisma modifier (True Strike)')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

test('True Strike without a weapon in hand says what it needs (D520)', async ({ page }) => {
  await openSpells(page, seeded('Sorcerer', 'Draconic Sorcery', 5, [['True Strike', 'XPHB']]))
  await expect(page.locator('.sheet__spell-row').filter({ hasText: 'True Strike' })).toContainText('one attack with the weapon you hold')
  await page.getByRole('tab', { name: 'Actions' }).click()
  await expect(page.locator('.sheet__action-row').filter({ hasText: 'True Strike' })).toContainText('one attack with the weapon you hold')
})

for (const width of [1280, 390]) {
  test(`Shillelagh has its own line for a Quarterstaff in hand at ${width} px (D522)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openSpells(page, seeded('Druid', 'Circle of the Moon', 5, [['Shillelagh', 'XPHB']], {
      inventory: [
        { name: 'Quarterstaff', source: 'XPHB', quantity: 1, equipped: 'held' },
        { name: 'Dagger', source: 'XPHB', quantity: 1, equipped: 'held' },
      ],
      abilityScores: { method: 'standardArray', scores: { strength: 10, dexterity: 8, constitution: 13, intelligence: 12, wisdom: 15, charisma: 14 } },
    }))
    await page.getByRole('tab', { name: 'Actions' }).click()
    const line = page.locator('tr.sheet__action-row').filter({ hasText: 'Shillelagh' })
    await expect(line).toHaveCount(1)
    await expect(line).toContainText('Shillelagh (Quarterstaff)')
    // Wisdom +2 and proficiency +3; the plain Quarterstaff has Strength 0 and 1d6.
    await expect(line.getByRole('button', { name: 'Roll Shillelagh (Quarterstaff) to hit' })).toHaveText('+5')
    await expect(line).toContainText('1d10 + 2')
    await expect(line).toContainText('Force damage instead of the normal type')
    await line.getByRole('button', { name: 'Shillelagh (Quarterstaff) breakdown' }).click()
    await expect(page.getByRole('dialog')).toContainText('wisdom modifier (Shillelagh)')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

for (const width of [1280, 390]) {
  test(`weapon lines name the prepared spells that would strengthen them at ${width} px (D524)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openSpells(page, seeded('Paladin', 'Oath of Devotion', 9, [['Divine Favor', 'XPHB'], ['Magic Weapon', 'XPHB'], ["Crusader's Mantle", 'XPHB'], ['Cure Wounds', 'XPHB']], {
      inventory: [{ name: 'Longsword', source: 'XPHB', quantity: 1, equipped: 'held' }],
    }))
    await page.getByRole('tab', { name: 'Actions' }).click()
    const line = (name: string) => page.locator('tr.sheet__action-row').filter({ hasText: name }).first()
    await expect(line('Longsword')).toContainText("If cast (not included): Divine Favor +1d4 radiant; Magic Weapon +1 to hit and damage")
    await expect(line('Unarmed Strike')).toContainText("(not included): Crusader's Mantle +1d4 radiant")
    await expect(line('Unarmed Strike')).not.toContainText('Divine Favor')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

for (const width of [1280, 390]) {
  test(`spell attacks name the prepared spells that would strengthen them at ${width} px (D525)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openSpells(page, seeded('Warlock', 'The Fathomless', 5, [['Eldritch Blast', 'XPHB'], ['Mind Sliver', 'XPHB'], ['Hex', 'XPHB'], ['Spirit Shroud', 'TCE'], ['Witch Bolt', 'XPHB']]))
    await page.getByRole('tab', { name: 'Actions' }).click()
    const line = (name: string) => page.locator('tr.sheet__action-row').filter({ hasText: name }).first()
    await expect(line('Eldritch Blast')).toContainText('2 beams')
    await expect(line('Eldritch Blast')).toContainText('If cast (not included): Hex +1d6 necrotic against the cursed target; Spirit Shroud +1d8')
    await expect(line('Tentacle of the Deeps')).toContainText('Hex +1d6 necrotic')
    // Mind Sliver asks for a save; Witch Bolt needs the Concentration that Hex would hold.
    await expect(line('Mind Sliver')).toBeVisible()
    await expect(line('Mind Sliver')).not.toContainText('If cast')
    await expect(line('Witch Bolt')).toBeVisible()
    await expect(line('Witch Bolt')).not.toContainText('If cast')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

for (const width of [768, 1101, 1366, 360]) {
  test(`the notes of an attack have room at ${width} px (D530)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openSpells(page, seeded('Paladin', 'Oath of Devotion', 9, [['Divine Favor', 'XPHB'], ['Magic Weapon', 'XPHB'], ["Crusader's Mantle", 'XPHB'], ['Bless', 'XPHB']], {
      inventory: [
        { name: 'Longsword', source: 'XPHB', quantity: 1, equipped: 'held' },
        { name: 'Ring of Elemental Command (Fire)', source: 'XDMG', quantity: 1, attuned: true },
      ],
    }))
    await page.getByRole('tab', { name: 'Actions' }).click()
    const notes = page.locator('tr.sheet__action-row').filter({ hasText: 'Longsword' }).first().locator('.sheet__action-notes')
    // The ring holds all the time, so it stands before the spells; a Paladin 9 has no slot 6.
    await expect(notes).toContainText(/Ring of Elemental Command\) · If cast \(not included\): .*Magic Weapon \+1 to hit and damage \(\+2 from slot 3\)/)
    expect((await notes.boundingBox())!.width).toBeGreaterThan(200)
    const scrolls = await page.locator('.sheet__actions-table').evaluate((table) => table.scrollWidth - table.clientWidth)
    expect(scrolls).toBeLessThanOrEqual(0)
  })
}
