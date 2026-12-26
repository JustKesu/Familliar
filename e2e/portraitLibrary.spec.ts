import { expect, test, type Page } from '@playwright/test'
import { createFighter } from './wizard.ts'

/* The portrait library: a picture is picked, cropped and stored like an uploaded one (D264, D267). */

const library = (page: Page) => page.getByRole('dialog', { name: 'Portrait library' })
const crop = (page: Page) => page.getByRole('dialog', { name: 'Crop portrait' })
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('familliar:characters') ?? '[]')[0]?.portrait as string | undefined)

test('a portrait from the library in the wizard, then another one on the sheet at 390 px', async ({ page }) => {
  await createFighter(page, {
    name: 'Lia',
    level: 1,
    species: 'Dwarf|XPHB',
    onClassStep: async (p) => {
      await p.getByRole('button', { name: 'Choose portrait from library' }).click()
      await library(p).getByLabel('Portrait group').selectOption('Dwarves')
      await library(p).getByRole('button', { name: 'Runemaster' }).click()
      await expect(library(p)).toHaveCount(0)
      await crop(p).getByRole('button', { name: 'Apply' }).click()
      await expect(p.getByRole('button', { name: 'Portrait (optional)', exact: true }).locator('img')).toHaveCount(1)
    },
  })
  const first = await stored(page)
  expect(first).toMatch(/^data:image\/jpeg;base64,/)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Portrait of Lia' }).click()
  await page.getByRole('button', { name: 'Choose from library' }).click()
  await library(page).getByLabel('Search portraits').fill('red mage')
  const items = library(page).getByRole('list', { name: 'Portraits' }).getByRole('button')
  await expect(items).toHaveCount(2)
  await expect.poll(() => items.first().locator('img').evaluate((img) => (img as unknown as { naturalWidth: number }).naturalWidth)).toBeGreaterThan(0)
  const picture = await items.first().locator('img').boundingBox()
  expect(Math.abs(picture!.width - picture!.height)).toBeLessThan(1)
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390)

  await page.keyboard.press('Escape')
  await expect(library(page)).toHaveCount(0)
  expect(await stored(page)).toBe(first)

  await page.getByRole('button', { name: 'Portrait of Lia' }).click()
  await page.getByRole('button', { name: 'Choose from library' }).click()
  await library(page).getByRole('button', { name: 'Lich', exact: true }).click()
  await crop(page).getByRole('button', { name: 'Apply' }).click()
  await expect(crop(page)).toHaveCount(0)
  await expect.poll(() => stored(page)).not.toBe(first)
})
