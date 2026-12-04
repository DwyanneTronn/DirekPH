// Screenshot pages at desktop (1440) and mobile (390) widths.
// Usage: node e2e/shots.mjs <task> /path [/path ...]   -> ../screenshots/<task>-<page>-<size>.png
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const [task, ...paths] = process.argv.slice(2)
const base = process.env.BASE_URL || 'http://localhost:8000'
mkdirSync('../screenshots', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
for (const [size, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  for (const p of paths) {
    await page.goto(base + p, { waitUntil: 'networkidle' })
    // scroll through so scroll-triggered sections render, then back to top
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)) }
      window.scrollTo(0, 0)
    })
    await page.waitForTimeout(1800)          // let entrance animations settle
    const name = p === '/' ? 'landing' : p.replace(/^\//, '').replace(/[/?=&#]+/g, '-')
    await page.screenshot({ path: `../screenshots/${task}-${name}-${size}.png`, fullPage: true })
  }
  await page.close()
}
await browser.close()
console.log('screenshots done')
