import { expect, test } from '@playwright/test'

test('/brand shows three cream brand kits, kit A in use', async ({ page }) => {
  await page.goto('/brand')
  await expect(page.locator('article')).toHaveCount(3)
  for (const name of ["Kape't Gatas", 'Golden hour Manila', 'Banig']) await expect(page.getByRole('heading', { name })).toBeVisible()
  await expect(page.getByText('In use')).toHaveCount(1)
  // no dark page background, no gradients on any kit
  const bgs = await page.locator('article').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundImage))
  expect(bgs.every((b) => b === 'none')).toBeTruthy()
})
