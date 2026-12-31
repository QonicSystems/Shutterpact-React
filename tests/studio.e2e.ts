import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
function errors(page: Page) {
  const failures: string[] = []
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().includes('/api/'))
      failures.push(r.status() + ' ' + r.url().split('?')[0])
  })
  return failures
}
test('public deep links, server rendering, responsive content and empty states', async ({
  page,
  request,
}) => {
  const failures = errors(page)
  expect(await (await request.get('/careers')).text()).toContain('Current openings')
  expect((await request.get('/missing')).status()).toBe(404)
  for (const path of [
    '/',
    '/services',
    '/careers',
    '/portfolio',
    '/team',
    '/privacy',
    '/terms',
    '/refund',
    '/book',
    '/book/confirmation',
    '/auth/login',
    '/auth/register',
  ]) {
    await page.goto(path)
    await expect(page.locator('main').first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const logo = page.locator('header .studio-logo')
    await expect(logo).toBeVisible()
    await expect(logo).toHaveAttribute('alt', 'ShutterPact')
    await expect.poll(() => logo.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0)
    await expect(page.getByText('This view couldn’t be opened')).toHaveCount(0)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect.soft(overflow, path).toBeLessThanOrEqual(1)
  }
  expect(failures).toEqual([])
})
test('registration, cart persistence, event, payment, signature, invoice and timeline', async ({
  page,
}) => {
  const failures = errors(page),
    email = randomUUID() + '@example.invalid'
  await page.goto('/auth/register')
  await page.locator('input[name=name]').fill('Test Customer')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(randomUUID())
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL('/')
  await page.goto('/services')
  await page.getByRole('button', { name: 'Add to cart' }).first().click()
  await page.goto('/cart')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.locator('[name=customerPhone]').fill('8000000000')
  await page.locator('[name=eventName]').fill('Wedding celebrations')
  await page.locator('[name=city]').fill('Mumbai')
  await page.locator('[name=venueAddress]').fill('Venue 1')
  await page.locator('[name=eventType]').selectOption('Wedding')
  await page.getByRole('button', { name: 'Choose date' }).click()
  await page.locator('.calendar-grid button:enabled').first().click()
  await page.getByRole('button', { name: 'Review & pay' }).click()
  await page.getByRole('button', { name: /Pay 30%/ }).click()
  await page.getByRole('button', { name: 'Cancel payment' }).click()
  await expect(page.getByText(/cancelled or declined/i)).toBeVisible()
  await page.getByRole('button', { name: /Pay 30%/ }).click()
  await page.getByRole('button', { name: 'Simulate success' }).click()
  await expect(page.locator('h1')).toContainText('Wedding celebrations')
  const canvas = page.locator('canvas.signature')
  await canvas.scrollIntoViewIfNeeded()
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + 25, box.y + 25)
  await page.mouse.down()
  await page.mouse.move(box.x + 110, box.y + 70, { steps: 6 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Sign & accept' }).click()
  await expect(page.getByText(/Signed by Test Customer/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/Signed by Test Customer/)).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'GST invoice' }).click()
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/i)
  await page.getByLabel('Message', { exact: true }).fill('When should we arrive?')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.getByText('When should we arrive?')).toBeVisible()
  await page.goto('/dashboard/payments')
  await expect(page.getByText('Wedding celebrations', { exact: false }).first()).toBeVisible()
  await page.goto('/cart')
  await expect(page.getByText('Your cart is empty.')).toBeVisible()
  expect(failures).toEqual([])
})
test('staff route guard and administration pages', async ({ page }, info) => {
  if (info.project.name === 'tablet') await page.setViewportSize({ width: 2560, height: 1440 })
  const failures = errors(page)
  await page.goto('/admin')
  await page.locator('[name=email]').fill(process.env.ADMIN_EMAIL!)
  await page.locator('[name=password]').fill(process.env.ADMIN_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.locator('main h1')).toHaveText('Overview')
  const links = await page
    .locator('nav[aria-label=Administration] a')
    .evaluateAll((els) => els.map((a) => a.getAttribute('href')!))
  expect(links.length).toBe(21)
  for (const href of links) {
    await page.goto(href)
    await expect(page.locator('.sp-admin h1')).toBeVisible()
    await expect(page.locator('main .sp-loading')).toHaveCount(0)
    await expect(page.locator('main .sp-error')).toHaveCount(0)
  }
  await page.locator('main input[type=password]').fill(process.env.DATA_CONSOLE_PASSWORD!)
  await page.getByRole('button', { name: 'Unlock' }).click()
  await page.getByLabel('Browse table').selectOption('services')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  expect(failures).toEqual([])
})
test('compare services, open detail, check a date and join the cart', async ({ page }) => {
  const failures = errors(page)
  await page.goto('/services')
  await page.getByLabel('Compare').nth(0).check()
  await page.getByLabel('Compare').nth(1).check()
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.locator('.sp-card h3 a').first().click()
  await page.locator('.calendar-grid button:enabled').first().click()
  await expect(page.getByText(/Available ·/)).toBeVisible()
  await page.getByRole('button', { name: 'Add to cart' }).first().click()
  await page.getByRole('link', { name: 'View cart' }).click()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible()
  expect(failures).toEqual([])
})
test('offline home excludes private endpoints from the public cache', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  const cacheNames = await page.evaluate(() => caches.keys())
  expect(cacheNames.some((name) => /^sp-public-[a-f0-9]{16}$/.test(name))).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Capturing')
  await expect
    .poll(() => page.locator('header .studio-logo').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)
  await context.setOffline(false)
  const urls = await page.evaluate(async () => {
    const keys = await caches.keys()
    return (
      await Promise.all(keys.map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))
    ).flat()
  })
  expect(urls.some((s) => s.includes('/api/') || s.includes('/dashboard'))).toBe(false)
})

test('installed app navigation, photo browsing, service search and profile sheet', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'App navigation' })
  await expect(nav).toBeVisible()
  await expect(page.locator('footer,.site-header')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Portfolio', exact: true })).toHaveCount(1)
  await expect(nav.getByRole('link', { name: 'Portfolio' })).toHaveAttribute('href', '/portfolio')
  await expect(page.locator('.categories').getByRole('link', { name: 'Wedding' })).toBeVisible()
  await expect(page.locator('.showcase figcaption a')).toHaveCount(0)
  await page.getByRole('button', { name: 'Next photograph' }).click()
  await expect(page.locator('.showcase-photo img:not(.departing)')).toHaveAttribute(
    'src',
    '/images/portraits/delhi.webp',
  )
  await expect(page.locator('.showcase figcaption a')).toHaveCount(0)
  const drone = page.locator('.categories').getByRole('link', { name: 'Drone' })
  await expect(drone.locator('svg.lucide-drone')).toBeVisible()
  await drone.click()
  await expect(page.locator('.group-cover h2')).toContainText('Drone')
  const search = page.getByRole('searchbox', { name: 'Find a service' })
  await search.fill('xyznone123')
  await expect(page.getByText(/No matching services/)).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(search).toHaveValue('')
  await page.getByRole('button', { name: 'Add to cart' }).first().click()
  await page.getByRole('link', { name: 'Cart, 1 items' }).click()
  await expect(page.locator('.cart-item')).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.locator('.catalog')).toBeVisible()
  await nav.getByRole('button', { name: 'Profile' }).click()
  const profile = page.getByRole('dialog', { name: 'Profile' })
  await profile.getByRole('link', { name: 'Team' }).click()
  await expect(profile).toHaveCount(0)
  await expect(page.locator('.portraits')).toBeVisible()
  await nav.getByRole('link', { name: 'Home' }).click()
  await expect(page.locator('main h1')).toHaveText('Explore')
  for (const [width, height] of [
    [320, 640],
    [667, 375],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
      .toBeLessThanOrEqual(1)
    await expect(nav).toBeInViewport()
  }
})

test('search retains its caret and updates live across sessions', async ({ page, request }, info) => {
  if (info.project.name !== 'desktop')
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  const login = await request.post('/api/auth/admin-login', {
    data: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
  })
  expect(login.ok()).toBeTruthy()
  const headers = { Authorization: 'Bearer ' + (await login.json()).accessToken }
  await page.goto('/services')
  const input = page.getByRole('searchbox', { name: 'Find a service' })
  await input.click()
  await expect(input).toBeFocused()
  await expect(input).toHaveCSS('outline-style', 'none')
  await expect(input).toHaveCSS('box-shadow', 'none')
  await expect(input).toHaveCSS('caret-color', 'rgb(115, 40, 103)')
  const bounds = await page.locator('.search').evaluate((el) => {
    const field = el.querySelector('input')!.getBoundingClientRect(),
      icon = el.querySelector('svg')!.getBoundingClientRect()
    return field.left > icon.right && field.right <= el.getBoundingClientRect().right + 1
  })
  expect(bounds).toBe(true)
  await input.fill('weddign cand')
  await expect(page.locator('.search-results h3').first()).toContainText('Candid Wedding Photography')
  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(input).toBeFocused()
  await input.fill('prewedding')
  await expect(page.locator('.search-results h3').first()).toContainText('Pre-Wedding Shoot')
  const code = randomUUID().replaceAll('-', '')
  const data = { name: 'Moonlight ' + code, category: 'PORTRAIT', price: 12000 }
  await input.fill(code)
  await expect(page.getByText(/No matching services/)).toBeVisible()
  const created = await request.post('/api/services', { headers, data })
  expect(created.ok()).toBeTruthy()
  const path = '/api/services/' + (await created.json()).id
  try {
    await expect(page.locator('.search-results h3')).toHaveText(data.name, { timeout: 4500 })
    await expect(input).toBeFocused()
    const renamed = { ...data, name: 'Twilight ' + code }
    expect((await request.put(path, { headers, data: renamed })).ok()).toBeTruthy()
    await expect(page.locator('.search-results h3')).toHaveText(renamed.name, { timeout: 4500 })
  } finally {
    expect((await request.delete(path, { headers })).ok()).toBeTruthy()
  }
  await expect(page.getByText(/No matching services/)).toBeVisible({ timeout: 4500 })
  await expect(input).toHaveValue(code)
  await page.goto('/auth/login')
  const email = page.locator('input[name=email]')
  await email.click()
  await expect(email).toHaveCSS('outline-style', 'none')
  await expect(email).toHaveCSS('caret-color', 'rgb(115, 40, 103)')
})

test('home photographs advance, pause, loop and respect reduced motion', async ({ page }, info) => {
  if (info.project.name !== 'desktop')
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  await page.clock.install()
  await page.goto('/')
  const photo = page.locator('.showcase-photo img:not(.departing)')
  const advance = () => page.clock.fastForward(5100)
  await expect(photo).toHaveAttribute('src', '/images/weddings/udaipur.webp')
  await page.getByRole('button', { name: 'Pause slideshow' }).waitFor()
  await expect(page.locator('.picks article').first()).toBeVisible()
  await advance()
  await expect(photo).toHaveAttribute('src', '/images/portraits/delhi.webp')
  await page.getByRole('button', { name: 'Pause slideshow' }).click()
  await page.mouse.move(1, 1)
  await advance()
  await expect(photo).toHaveAttribute('src', '/images/portraits/delhi.webp')
  await page.getByRole('button', { name: 'Play slideshow' }).click()
  await page.mouse.move(1, 1)
  for (const file of [
    'events/sangeet.webp',
    'weddings/kolkata.webp',
    'drone/jaipur.webp',
    'weddings/udaipur.webp',
  ]) {
    await advance()
    await expect(photo).toHaveAttribute('src', '/images/' + file)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByRole('button', { name: 'Play slideshow' })).toBeVisible()
  await advance()
  await expect(photo).toHaveAttribute('src', '/images/weddings/udaipur.webp')
  await page.getByRole('button', { name: 'Previous photograph' }).click()
  await expect(photo).toHaveAttribute('src', '/images/drone/jaipur.webp')
})
