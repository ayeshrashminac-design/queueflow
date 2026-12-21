import { expect, test } from '@playwright/test'

test('the customer, counter, and public display follow a shared demo queue', async ({ page, context }) => {
  test.setTimeout(60_000)
  const counter = await context.newPage()
  const display = await context.newPage()
  await counter.goto('/staff/queue')
  await counter.getByRole('combobox', { name: 'Facility' }).selectOption({ label: 'Central Hospital' })
  await expect(counter.getByText('A-049', { exact: true })).toBeVisible({ timeout: 30_000 })
  await display.goto('/display/hospital/opd-registration')
  await expect(display.getByText('A-049', { exact: true })).toBeVisible()
  await page.goto('/join/hospital/opd-registration')
  await page.getByRole('button', { name: 'Get My Token' }).click()
  await expect(page.getByRole('heading', { name: 'Your digital ticket' })).toBeVisible()
  const label = await page.locator('.digital-ticket strong').innerText()
  await expect(counter.getByText(label, { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Track My Queue' }).click()
  await page.reload()
  await expect(page.getByText(label, { exact: true })).toBeVisible()
  await counter.getByRole('button', { name: 'Start Service' }).click()
  await expect(display.getByText('In service', { exact: true })).toBeVisible()
  await counter.getByRole('button', { name: 'Complete Service' }).click()
  await counter.getByRole('button', { name: 'Call Next' }).click()
  await expect(display.getByText('A-050', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel My Token' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel My Token' }).click()
  await expect(page.getByText('Cancelled', { exact: true }).first()).toBeVisible()
  await expect(counter.getByText(label, { exact: true })).toHaveCount(0)
})

test('administration generates a QR poster and the PWA exposes its icons', async ({ page }) => {
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Daily queue report' })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'QR codes' }).click()
  await expect(page.getByRole('heading', { name: 'Service QR code' })).toBeVisible()
  await expect(page.getByLabel('Service URL')).toHaveValue(/\/join\/hospital\/opd-registration$/)
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download QR' }).click()
  expect((await downloaded).suggestedFilename()).toBe('queueflow-opd-registration.png')
  const manifest = await (await page.request.get('/manifest.webmanifest')).json()
  expect(manifest).toMatchObject({ name: 'QueueFlow', display: 'standalone' })
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).ok()).toBe(true)
})

test('the customer view blocks queue operations offline and recovers when connected', async ({ page, context }) => {
  await page.goto('/join/bank/customer-service')
  await page.getByRole('button', { name: 'Get My Token' }).click()
  await page.getByRole('link', { name: 'Track My Queue' }).click()
  const cancel = page.getByRole('button', { name: 'Cancel My Token' })
  await expect(cancel).toBeEnabled()
  await context.setOffline(true)
  await expect(cancel).toBeDisabled()
  await expect(page.getByText('You’re offline. Reconnect for current queue information and actions.')).toBeVisible()
  await context.setOffline(false)
  await expect(cancel).toBeEnabled()
})
test('customer routes fit small screens and switch language', async ({ page }) => {
  for (const width of [320, 360, 390, 430, 768, 1366, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/customer')
    await expect(page.getByRole('heading', { name: 'Spend less time in line.' })).toBeVisible()
    expect(await page.locator('body').evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.getByRole('button', { name: 'Switch language' }).click()
  await expect(page.getByRole('heading', { name: 'පෝලිමේ ගත කරන කාලය අඩු කරගන්න.' })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 800 })
  expect(await page.locator('body').evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'si')
})
test('research computes and saves a replayable run', async ({ page }) => {
  await page.goto('/research')
  await page.getByRole('button', { name: 'Run Simulation' }).click()
  await expect(page.getByText('Simulation clock')).toBeVisible()
  await page.getByRole('button', { name: 'View results' }).click()
  await expect(page.getByRole('heading', { name: 'Estimator comparison' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export JSON' })).toBeEnabled()
  await page.getByRole('button', { name: 'Usability evaluation' }).click()
  await expect(page.getByText('Evaluation pending.')).toBeVisible()
})


test('staff, admin, research and public display fit supported viewport sizes', async ({ page }) => {
  test.setTimeout(90_000)
  for (const route of ['/staff', '/staff/queue', '/admin', '/research', '/display/hospital/opd-registration']) {
    await page.goto(route)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 })
    for (const [width, height] of [[390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080], [3840, 2160]]) {
      await page.setViewportSize({ width, height })
      expect(await page.locator('body').evaluate(el => el.scrollWidth), `${route} at ${width}px`).toBeLessThanOrEqual(width)
    }
  }
})
