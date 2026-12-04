// Each /pitch slide at desktop and mobile: ../screenshots/7-pitch-<n>-<size>.png
import { chromium } from '@playwright/test'
const base = process.env.BASE_URL || 'http://localhost:8000'
const browser = await chromium.launch({ channel: 'chrome' })
for (const [size, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.goto(base + '/pitch', { waitUntil: 'networkidle' })
  for (let n = 0; n < 6; n++) {
    await page.locator(`section[data-i="${n}"]`).scrollIntoViewIfNeeded()
    await page.waitForTimeout(900)
    await page.screenshot({ path: `../screenshots/7-pitch-${n + 1}-${size}.png` })
  }
  await page.close()
}
await browser.close()
console.log('pitch screenshots done')
