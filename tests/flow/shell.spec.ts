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

test('starts, saves, and resumes a campaign from its map', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '🗺️ Nowa kampania' }).click();
  await page.getByRole('button', { name: 'Rozpocznij kampanię' }).click();

  await expect(page.locator('.campaign-map')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Koniec roku' })).toBeDisabled();
  await page.locator('[data-army-id]').first().click();
  await page.locator('[data-province-id="krak"]').click();
  await expect(page.locator('[data-province-id="krak"] .campaign-army-marker')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Koniec roku' })).toBeEnabled();

  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();
  await expect(page.locator('[data-province-id="krak"] .campaign-army-marker')).toHaveCount(1);
});

test('persists and completes a historical campaign reward', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '🗺️ Nowa kampania' }).click();
  await page.getByRole('button', { name: 'Rozpocznij kampanię' }).click();
  await page.evaluate(() => {
    const key = 'szabla-i-muszkiet.campaign';
    const save = JSON.parse(localStorage.getItem(key) ?? 'null');
    save.campaign.pendingReward = {
      provinceId: 'wied',
      cardIds: ['hist_pl_tabor', 'hist_nt_tyfus', 'hist_pl_pasek'],
    };
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();

  await expect(page.getByRole('dialog')).toBeVisible();
  const rewardButton = page.locator('[data-reward-card]').first();
  const selectedCardId = await rewardButton.getAttribute('data-reward-card');
  await rewardButton.click();
  const savedState = await page.evaluate(() => {
    const save = JSON.parse(
      localStorage.getItem('szabla-i-muszkiet.campaign') ?? 'null',
    );
    return save.campaign;
  });

  expect(savedState.pendingReward).toBeNull();
  expect([
    ...savedState.historicalUnlocks.faction,
    ...savedState.historicalUnlocks.neutral,
  ]).toContain(selectedCardId);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('shows distinct campaign victory and defeat endings', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '🗺️ Nowa kampania' }).click();
  await page.getByRole('button', { name: 'Rozpocznij kampanię' }).click();
  await page.evaluate(() => {
    const key = 'szabla-i-muszkiet.campaign';
    const save = JSON.parse(localStorage.getItem(key) ?? 'null');
    save.campaign.isOver = true;
    for (const provinceId of Object.keys(save.campaign.ownership)) {
      save.campaign.ownership[provinceId] = 'poland';
    }
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();
  await expect(page.locator('.campaign-finished')).toContainText(
    'ZWYCIĘSTWO w roku 1650',
  );

  await page.evaluate(() => {
    const key = 'szabla-i-muszkiet.campaign';
    const save = JSON.parse(localStorage.getItem(key) ?? 'null');
    for (const provinceId of Object.keys(save.campaign.ownership)) {
      save.campaign.ownership[provinceId] = 'france';
    }
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();
  await expect(page.locator('.campaign-finished')).toHaveText(
    '💀 Twoja nacja upadła. Kampania przegrana.',
  );
});

test('starts and resumes a saved siege', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '🗺️ Nowa kampania' }).click();
  await page.getByRole('button', { name: 'Rozpocznij kampanię' }).click();
  await page.evaluate(() => {
    const key = 'szabla-i-muszkiet.campaign';
    const save = JSON.parse(localStorage.getItem(key) ?? 'null');
    save.campaign.armies.poland[0].provinceId = 'krak';
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();

  await page.locator('[data-army-id]').first().click();
  await page.locator('[data-province-id="buda"]').click();
  await page.getByRole('button', { name: '🏰 Oblegaj miasto (Głód)' }).click();
  await expect(page.locator('[data-province-id="buda"]')).toHaveClass(/is-besieged/);

  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();
  await expect(page.locator('[data-province-id="buda"]')).toHaveClass(/is-besieged/);
});

test('cancelling a campaign storm restores the saved army action', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '🗺️ Nowa kampania' }).click();
  await page.getByRole('button', { name: 'Rozpocznij kampanię' }).click();
  await page.evaluate(() => {
    const key = 'szabla-i-muszkiet.campaign';
    const save = JSON.parse(localStorage.getItem(key) ?? 'null');
    save.campaign.armies.poland[0].provinceId = 'krak';
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();
  await page.locator('[data-army-id]').first().click();
  await page.locator('[data-province-id="buda"]').click();
  await page.getByRole('button', { name: '⚔️ Szturm!' }).click();
  await page.getByRole('button', { name: 'Cofnij' }).click();
  await page.getByRole('button', { name: 'Cofnij' }).click();

  const savedArmy = await page.evaluate(() => {
    const save = JSON.parse(
      localStorage.getItem('szabla-i-muszkiet.campaign') ?? 'null',
    );
    return save.campaign.armies.poland[0];
  });
  expect(savedArmy).toMatchObject({
    provinceId: 'krak',
    movedThisTurn: false,
  });

  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();
  await expect(page.locator('[data-army-id]').first()).toBeEnabled();
});

test('resolves a campaign storm through the battle engine', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '🗺️ Nowa kampania' }).click();
  await page.getByRole('button', { name: 'Rozpocznij kampanię' }).click();
  await page.evaluate(() => {
    const key = 'szabla-i-muszkiet.campaign';
    const save = JSON.parse(localStorage.getItem(key) ?? 'null');
    save.campaign.armies.poland[0].provinceId = 'krak';
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();

  await page.locator('[data-army-id]').first().click();
  await page.locator('[data-province-id="buda"]').click();
  await page.getByRole('button', { name: '⚔️ Szturm!' }).click();
  await expect(
    page.getByRole('heading', { name: 'Narada przed bitwą' }),
  ).toBeVisible();
  const historicalCard = page.locator('[data-pool="faction"][data-card-id]').first();
  const historicalCardId = await historicalCard.getAttribute('data-card-id');
  await historicalCard.click();
  await page.getByRole('button', { name: 'Zatwierdź talię' }).click();
  await expect(page.locator('#gameScreen .battlefield')).toBeVisible();
  await expect(page.locator('#gameScreen .season-chip-hud')).toHaveText(
    '🌸 Wiosna',
  );
  expect(
    await page.evaluate(() => {
      const save = JSON.parse(
        localStorage.getItem('szabla-i-muszkiet.campaign') ?? 'null',
      );
      return save?.campaign?.historicalSwaps?.faction;
    }),
  ).toContain(historicalCardId);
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

