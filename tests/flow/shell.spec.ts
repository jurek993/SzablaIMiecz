import { expect, test } from '@playwright/test';

test('loads the application shell', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle('Szablą i muszkietem');
  await expect(page.locator('#app')).toBeAttached();
  await expect(
    page.getByRole('button', { name: '⚔️ Rozpocznij rozgrywkę' }),
  ).toBeVisible();
});

test('starts a seeded engine battle from the application menu', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '⚔️ Rozpocznij rozgrywkę' }).click();

  await expect(page.locator('#gameScreen .battlefield')).toBeVisible();
  await expect(page.locator('#roundBadge')).toHaveText('R1');
  await expect(page.locator('#playerHand .hand-card')).toHaveCount(10);
  await expect(page.locator('#passBtn')).toBeEnabled();

  await page.locator('#passBtn').click();
  await expect(page.locator('[data-action="end-round"]')).toBeVisible({
    timeout: 15_000,
  });
});

test('exposes and resolves available orders through the engine', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '⚔️ Rozpocznij rozgrywkę' }).click();
  await page.locator('[data-action="choose-order"][data-value="manewr"]').click();

  await expect(page.locator('.maneuver-panel')).toBeVisible();
  await page.locator('[data-action="maneuver-exchange"]').first().click();

  await expect(page.locator('.maneuver-panel')).toHaveCount(0);
  await expect(page.locator('[data-action="choose-order"]')).toHaveCount(0);
  await expect(page.locator('#playerHand .hand-card')).toHaveCount(10);
});

test('uses the commander ability from the live battle screen', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '⚔️ Rozpocznij rozgrywkę' }).click();
  await page.locator('[data-action="use-leader"]').click();

  await expect(page.locator('.lane-horn')).toBeVisible();
  await expect(page.locator('[data-action="use-leader"]')).toHaveCount(0);
});

