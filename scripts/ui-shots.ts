import { chromium } from 'playwright'

/**
 * Visual check of the app, locally.
 *
 * Signs in with the demo account, adds a dish through the API the way the UI
 * would, and captures the sign-in screen, the chat, the cart and the order
 * panel so the layout can be looked at rather than assumed.
 */
async function main() {
  const base = process.env.BASE_URL || 'http://localhost:3070'
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })

  await page.goto(base, { waitUntil: 'networkidle' })
  await page.screenshot({ path: '/downloads/ui-1-signin.png' })

  // Sign in through the same endpoint the form uses, then reload: deterministic,
  // and it exercises the real cookie path.
  const login = await page.evaluate(async () => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'demo@twiggy.test', password: 'demo1234' }),
    })
    return { status: res.status, body: (await res.text()).slice(0, 120) }
  })
  console.log('login:', JSON.stringify(login))
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: '/downloads/ui-2-home.png' })

  // Put something in the cart the way the UI does, then reload to see the panel.
  await page.evaluate(async () => {
    const menu = await fetch('/api/restaurants/R001/menu').then((r) => r.json())
    const dish = menu.dishes.find((d: any) => d.allowed_for_user)
    if (dish) {
      await fetch('/api/cart', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dish_id: dish.dish_id, qty: 2 }),
      })
    }
  })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: '/downloads/ui-3-cart.png' })

  // Open the connect panel, which is the MCP story a reviewer will look for.
  const summary = page.getByText('Connect your own assistant (MCP)')
  if (await summary.count()) {
    await summary.first().click()
    await page.waitForTimeout(600)
    await page.screenshot({ path: '/downloads/ui-4-connect.png' })
  }

  await browser.close()
  console.log('screenshots written to /downloads')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
