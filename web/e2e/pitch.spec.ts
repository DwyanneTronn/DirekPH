import { expect, test } from '@playwright/test'

test('/pitch has 6 slides, keyboard navigation and a live demo button', async ({ page }) => {
  await page.goto('/pitch')
  await expect(page.locator('section[data-i]')).toHaveCount(6)
  await expect(page.getByText('1/6')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('2/6')).toBeVisible()
  await page.getByRole('button', { name: 'Slide 3: Demo' }).click()
  await expect(page.getByText('3/6')).toBeVisible()
  await page.getByRole('button', { name: /Start the live demo/ }).click()
  await expect(page).toHaveURL(/\/studio\?demo=1/)
})
