import { expect, test } from '@playwright/test'

// PREVIEW team members on /team, in demo mode (canned answers, 0 API calls).
test('Social Manager drafts a 2-week calendar and exports CSV', async ({ page, request }) => {
  await page.goto('/team#social')
  const social = page.locator('#social')
  await expect(social.getByText('Preview').first()).toBeVisible()
  const draft = social.getByRole('button', { name: /Draft my 2-week calendar|Redraft/ })
  await draft.click()
  await expect(social.getByText(/posts · next 14 days/)).toBeVisible({ timeout: 30_000 })
  await expect(social.getByText(/doesn't post for you yet/)).toBeVisible()
  const csv = await request.get('/api/team/social.csv')
  expect(csv.ok()).toBeTruthy()
  const body = await csv.text()
  expect(body).toContain('date,time (Manila),platform,format,idea,caption,hashtags')
  expect(body.trim().split('\n').length).toBeGreaterThanOrEqual(9)   // header + 8-10 posts
})

test('Analyst shows labelled sample data and suggests 3 ideas', async ({ page }) => {
  await page.goto('/team#analyst')
  const analyst = page.locator('#analyst')
  await expect(analyst.getByText('Sample data', { exact: true })).toBeVisible()
  await expect(analyst.getByText(/invented to show how the Analyst works/)).toBeVisible()
  await expect(analyst.getByRole('heading', { name: "What's working" })).toBeVisible()
  await analyst.getByRole('button', { name: /Suggest my next 3 videos/ }).click()
  await expect(analyst.getByText(/^IDEA \d/)).toHaveCount(3, { timeout: 30_000 })
})

test('Account Manager turns a brand DM into reply, rate card and checklist', async ({ page }) => {
  await page.goto('/team#account')
  const am = page.locator('#account')
  await am.getByText('Use a sample DM').click()
  await am.getByRole('button', { name: /Draft reply \+ rate card/ }).click()
  await expect(am.getByText('Reply draft')).toBeVisible({ timeout: 30_000 })
  await expect(am.getByText('Rate card', { exact: true })).toBeVisible()
  await expect(am.getByText(/not market data/)).toBeVisible()
  const boxes = am.getByRole('checkbox')
  expect(await boxes.count()).toBeGreaterThanOrEqual(4)
  await boxes.first().check()
  await expect(am.getByText(/Deliverables · 1\//)).toBeVisible()
})
