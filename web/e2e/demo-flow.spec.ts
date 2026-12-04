import { expect, test } from '@playwright/test'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Demo mode end to end: Style -> Plan -> Shoot -> Edit on the clips in ./samples, under 90 s.
 * Uses demo mode, so no Grok calls are made (0 API spend).
 * Pick clips with SAMPLE_CLIPS="a.mov,b.mov" (names inside samples/clips); default = every real
 * phone clip under 1 GB, falling back to the generated placeholders.
 */
const CLIPS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../samples/clips')
const MAX_BYTES = 1_000_000_000

function sampleClips(): string[] {
  if (!existsSync(CLIPS_DIR)) throw new Error('No ./samples/clips. Run ./scripts/make_samples.sh')
  const all = readdirSync(CLIPS_DIR).filter((f) => /\.(mp4|mov|m4v)$/i.test(f))
  if (process.env.SAMPLE_CLIPS) return process.env.SAMPLE_CLIPS.split(',').map((f) => join(CLIPS_DIR, f.trim()))
  const real = all.filter((f) => !/^0\d_/.test(f) && statSync(join(CLIPS_DIR, f)).size < MAX_BYTES)
  return (real.length ? real : all).slice(0, 5).map((f) => join(CLIPS_DIR, f))
}

test('demo mode: full Style -> Plan -> Shoot -> Edit flow in under 90 s', async ({ page, request }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`) })

  await request.post('/api/reset')                         // start from a clean profile/plan
  const clips = sampleClips()
  const t0 = Date.now()
  const lap = (label: string) => console.log(`${label.padEnd(8)} ${((Date.now() - t0) / 1000).toFixed(1)}s`)

  // 1 · Style: demo mode preloads the saved brand profile
  await page.goto('/studio?demo=1')
  await expect(page.getByText('locked in')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: /Next: plan the shoot/ }).click()
  lap('style')

  // 2 · Plan: text interview (voice needs a key), then the shot list
  const answer = page.getByPlaceholder('Type your answer')
  const answers = ['Budget food crawl in Maginhawa', 'chill']
  for (const [i, a] of answers.entries()) {
    await answer.fill(a)
    await answer.press('Enter')
    await expect(page.locator('[data-turn=user]')).toHaveCount(i + 1)
    await expect(page.locator('[data-turn=assistant]')).toHaveCount(i + 2)   // Direk replied
  }
  await page.getByRole('button', { name: /make my shot list/i }).click()
  await expect(page.getByText(/Shot list ·/)).toBeVisible({ timeout: 30_000 })
  await page.getByRole('checkbox').first().check()
  await page.getByRole('button', { name: /Next: shoot/ }).click()
  lap('plan')

  // 3 · Shoot: upload from "this laptop" (same endpoint the phone uses); wait for every clip
  await expect(page.getByText(/scan this with your phone/i)).toBeVisible()
  await page.locator('input[type=file]').setInputFiles(clips)
  const editBtn = page.getByRole('button', { name: new RegExp(`Edit ${clips.length} clips`) })
  await expect(editBtn).toBeEnabled({ timeout: 60_000 })
  await editBtn.click()
  lap('shoot')

  // 4 · Edit: render with the live log, then the reel + "Why this edit"
  await page.getByRole('button', { name: /Roll the edit/ }).click()
  await expect(page.locator('[data-handoff=director-producer]')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('[data-handoff=producer-editor]')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/Hook found at/)).toBeVisible({ timeout: 30_000 })
  lap('hook')
  await expect(page.getByText(/Reel ready/)).toBeVisible({ timeout: 80_000 })
  await expect(page.getByRole('heading', { name: 'Why this edit' })).toBeVisible()
  await expect(page.locator('video[src*="/files/"]')).toBeVisible()
  lap('edit')
  const total = (Date.now() - t0) / 1000
  expect(total, 'full demo flow should finish in under 90 s').toBeLessThan(90)
  await expect(page.getByText('WRAPPED')).toBeVisible()
  const shot = process.env.SHOT_PREFIX || 'e2e'
  await page.screenshot({ path: `../screenshots/${shot}-studio-edit-desktop.png`, fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: `../screenshots/${shot}-studio-edit-mobile.png`, fullPage: true })
  await page.setViewportSize({ width: 1440, height: 900 })

  // Extras on the finished reel: downloads exist, cover, new hook
  const video = await page.locator('video[src*="/files/"]').getAttribute('src')
  expect((await request.get(video!)).ok()).toBeTruthy()
  await page.getByRole('button', { name: 'Generate cover' }).click()
  await expect(page.getByAltText('Generated cover')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'New hook' }).click()
  await expect(page.getByText(/Reel ready/)).toBeVisible({ timeout: 80_000 })

  expect(errors, errors.join('\n')).toEqual([])
})
