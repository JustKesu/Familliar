import { expect, test } from '@playwright/test'

/* Always-on condition immunities from class features and epic boons show on Defenses and as a note in the Conditions drawer. */
const STORAGE_KEY = 'familliar:characters'

type Feat = { name: string; source: string }

const seeded = (className: string, classSource: string, subclass: string | null, level: number, feat?: Feat) => ({
  schemaVersion: 48,
  id: 'immune',
  name: 'immune',
  classes: [{ className, classSource, subclass, level }],
  abilityScores: { method: 'standardArray', scores: { strength: 10, dexterity: 15, constitution: 13, intelligence: 8, wisdom: 14, charisma: 12 } },
  species: { name: 'Human', source: 'XPHB' },
  spellChoices: [],
  ...(feat ? { featAsiChoices: [{ level: 19, kind: 'feat', ...feat }] } : {}),
})

const CASES: { title: string; character: ReturnType<typeof seeded>; card: string; condition: string; note: string }[] = [
  { title: 'Archfey Warlock 10', character: seeded('Warlock', 'XPHB', 'Archfey Patron', 10), card: 'Immune: Charmed', condition: 'Charmed', note: 'Beguiling Defenses' },
  { title: 'Alchemist 15', character: seeded('Artificer', 'EFA', 'Alchemist', 15), card: 'Immune: Poisoned', condition: 'Poisoned', note: 'Chemical Mastery' },
  { title: 'Banneret 18', character: seeded('Fighter', 'XPHB', 'Banneret', 18), card: 'Immune: Charmed, Frightened', condition: 'Frightened', note: 'Inspiring Commander' },
  { title: 'Hollow Warden 15', character: seeded('Ranger', 'XPHB', 'Hollow Warden', 15), card: 'Immune: Exhaustion', condition: 'Exhaustion', note: 'Ancient Might' },
  {
    title: 'Boon of Poison Mastery',
    character: seeded('Fighter', 'XPHB', null, 19, { name: 'Boon of Poison Mastery', source: 'FRHoF' }),
    card: 'Immune: Poison, Poisoned',
    condition: 'Poisoned',
    note: 'Boon of Poison Mastery',
  },
  { title: 'Boon of Terror', character: seeded('Fighter', 'XPHB', null, 19, { name: 'Boon of Terror', source: 'FRHoF' }), card: 'Immune: Frightened', condition: 'Frightened', note: 'Boon of Terror' },
]

async function open(page: import('@playwright/test').Page, character: object): Promise<void> {
  await page.addInitScript(({ key, payload }) => localStorage.setItem(key, payload), { key: STORAGE_KEY, payload: JSON.stringify([character]) })
  await page.goto('/#/character/immune')
}

for (const { title, character, card, condition, note } of CASES) {
  test(`${title}: ${card}`, async ({ page }) => {
    await open(page, character)
    await expect(page.locator('.sheet__defenses')).toContainText(card)
    await page.getByRole('button', { name: 'Defenses details' }).click()
    await expect(page.getByRole('dialog', { name: 'Defenses' })).toContainText(new RegExp(`${condition} — condition immunity \\(${note}`))
  })
}

test('Winter Walker 15: the Frozen Haunt cold immunity is only listed with its condition', async ({ page }) => {
  await open(page, seeded('Ranger', 'XPHB', 'Winter Walker', 15))
  await page.getByRole('button', { name: 'Defenses details' }).click()
  await expect(page.getByRole('dialog').locator('.sheet__damage-response-conditional')).toContainText('Cold — immunity (Frozen Haunt')
  await expect(page.locator('.sheet__defenses')).toContainText('Resistant: Cold')
  await expect(page.locator('.sheet__defenses')).not.toContainText('Immune')
})

const CONDITIONAL: { title: string; character: ReturnType<typeof seeded>; lines: string[] }[] = [
  { title: 'Paladin 10 of Devotion', character: seeded('Paladin', 'XPHB', 'Oath of Devotion', 10), lines: ['Frightened — condition immunity (Aura of Courage', 'Charmed — condition immunity (Aura of Devotion', 'only while in your Aura of Protection'] },
  { title: 'Berserker 6', character: seeded('Barbarian', 'XPHB', 'Path of the Berserker', 6), lines: ['Charmed — condition immunity (Mindless Rage', 'only while your Rage is active'] },
  { title: 'Undead Warlock 14', character: seeded('Warlock', 'XPHB', 'Undead Patron', 14), lines: ['Frightened — condition immunity (Form of Dread', 'Necrotic — immunity (Necrotic Husk', 'Slashing — resistance (Superior Dread'] },
  { title: 'Noble Genies Paladin 3', character: seeded('Paladin', 'XPHB', 'Oath of the Noble Genies', 3), lines: ["Grappled — condition immunity (Djinni's Escape", "Piercing — resistance (Djinni's Escape"] },
]

for (const { title, character, lines } of CONDITIONAL) {
  test(`${title}: conditional immunities are in the drawer with their condition, not on the card`, async ({ page }) => {
    await open(page, character)
    await page.getByRole('button', { name: 'Defenses details' }).click()
    const list = page.getByRole('dialog').locator('.sheet__damage-response-conditional')
    for (const line of lines) await expect(list).toContainText(line)
    await expect(page.locator('.sheet__defenses')).not.toContainText('Immune')
  })
}

test('at 390 px the conditional immunities fit the Defenses drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, seeded('Ranger', 'XPHB', 'Winter Walker', 15))
  await page.getByRole('button', { name: 'Defenses details' }).click()
  const list = page.getByRole('dialog').locator('.sheet__damage-response-conditional')
  await expect(list.getByText('Restrained')).toBeVisible()
  expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
})

test('at 390 px the longest immunity line is visible and does not overflow sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, seeded('Fighter', 'XPHB', 'Banneret', 18))
  await expect(page.locator('.sheet__defenses')).toBeVisible()
  await expect(page.locator('.sheet__defenses')).toContainText('Immune: Charmed, Frightened')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
})
