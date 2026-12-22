import { chromium } from 'playwright'

async function main() {
  const base = process.env.BASE_URL || 'http://localhost:3072'
  const browser = await chromium.launch()
  const page = await browser.newPage()
  page.on('console', (m) => console.log('console:', m.type(), m.text().slice(0, 300)))
  page.on('pageerror', (e) => console.log('pageerror:', String(e).slice(0, 500)))

  await page.goto(base, { waitUntil: 'networkidle' })
  await page.evaluate(async () => {
    await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'demo@twiggy.test', password: 'demo1234' }),
    })
  })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(2000)
  console.log('body:', (await page.innerText('body')).slice(0, 300).replace(/\n/g, ' | '))
  await browser.close()
}

main()
