import { expect, test } from '@playwright/test'

const widths = [320, 360, 390, 768, 1024, 1440]
const paths = ['/customer', '/facilities', '/join/hospital/opd-registration',
  '/staff', '/admin', '/display/hospital/opd-registration', '/research', '/sign-in']

test('every page fits phone, tablet and desktop widths without sideways scrolling', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('/customer')
  await expect(page.getByRole('heading', { name: 'Spend less time in line.' })).toBeVisible({ timeout: 30_000 })
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 700 ? 700 : 900 })
    for (const path of paths) {
      await page.goto(path)
      await page.waitForTimeout(400)
      const overflow = await page.evaluate(() =>
        document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(1)
    }
  }
})
