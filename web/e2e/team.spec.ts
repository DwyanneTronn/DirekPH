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
