import { expect, test } from '@playwright/test'

/* D497: each screen's code comes on its own, so the first open on a phone does not wait for all of them. */

test.use({ viewport: { width: 390, height: 844 } })

test('D497 a: the list shows before the other screens are downloaded, and they then work without a connection', async ({ page, context }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/assets/CharacterWizard-*.js', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'New character' })).toBeVisible()
  release()
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  await page.getByRole('button', { name: 'New character' }).click()
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeVisible()
})

test('D497 b: a screen that cannot be downloaded says so and offers a reload', async ({ page }) => {
  await page.route('**/assets/CharacterWizard-*.js', (route) => route.abort())
  await page.goto('/#/new')
  await expect(page.getByRole('alert')).toContainText('This screen could not be downloaded.')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.unroute('**/assets/CharacterWizard-*.js')
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeVisible()
})

test('D497 c: a data file is asked for by the version of its content, which lets the browser keep it', async ({ page }) => {
  const request = page.waitForRequest(/\/data\/monsters\.json/)
  await page.goto('/#/dm/bestiary')
  expect((await request).url()).toMatch(/\?v=[0-9a-f]{10}$/)
  await expect(page.locator('.bestiary__row').first()).toBeVisible()
})
