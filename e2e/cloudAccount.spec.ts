import { expect, test } from '@playwright/test'

/* D472. Without a Firebase project (src/cloud/firebaseConfig.ts is null) online saving must leave no trace; delete this once the project exists. */
for (const width of [1280, 390]) {
  test(`no sign-in and no online service while there is no Firebase project (${width}px)`, async ({ page }) => {
    const outside: string[] = []
    page.on('request', (request) => {
      if (new URL(request.url()).hostname !== 'localhost') outside.push(request.url())
    })
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/#/')
    await expect(page.getByRole('button', { name: 'DM', exact: true })).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('button', { name: /sign in|online|saving/i })).toHaveCount(0)
    expect(outside).toEqual([])
    expect(await page.evaluate(() => localStorage.getItem('familliar:sync'))).toBeNull()
  })
}
