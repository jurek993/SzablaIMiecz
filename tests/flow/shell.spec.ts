import { expect, test, type Page } from '@playwright/test';

async function startDefaultBattle(page: Page): Promise<void> {
  await page.getByRole('button', { name: '⚔️ Rozpocznij rozgrywkę' }).click();
  await page.getByRole('button', { name: 'Dalej: Stół ▶' }).click();
  await page.getByRole('button', { name: 'Dalej: Bohater ▶' }).click();
  await page.getByRole('button', { name: 'Dalej: Wróg ▶' }).click();
  await page.getByRole('button', { name: /Rozpocznij bitwę/ }).click();
  await page.locator('[aria-label="Wymiana kart"] [data-action="finish-mulligan"]').click();
  const recon = page.locator('[aria-label="Rekonesans"]');
  if (await recon.isVisible()) {
    await page.locator('#playerHand [data-card-uid]').first().click();
    await recon.locator('[data-action="confirm-recon"]').click();
    await recon.locator('[data-action="finish-recon"]').click();
  }
}

test('loads the application shell', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle('Szablą i muszkietem');
  await expect(page.locator('#app')).toBeAttached();
  await expect(
    page.getByRole('button', { name: '⚔️ Rozpocznij rozgrywkę' }),
  ).toBeVisible();
});

test('shows Polish season and difficulty labels in campaign setup', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '🗺️ Nowa kampania' }).click();

  await expect(page.locator('[name="startingSeason"] option')).toHaveText([
    'Wiosna',
    'Lato',
    'Jesień',
    'Zima',
  ]);
  await expect(page.locator('[name="difficulty"] option')).toHaveText([
    'Łatwy',
    'Normalny',
    'Trudny',
    'Legendarny',
  ]);
});

test('starts a seeded engine battle from the application menu', async ({
  page,
}) => {
  await page.goto('/');
  await startDefaultBattle(page);

  await expect(page.locator('#gameScreen .battlefield')).toBeVisible();
  await expect(page.locator('#roundBadge')).toHaveText('Runda 1');
  const handCount = await page.locator('#playerHand .hand-card').count();
  expect(handCount).toBeGreaterThanOrEqual(9);
  expect(handCount).toBeLessThanOrEqual(10);
  await expect(page.locator('#passBtn')).toBeEnabled({ timeout: 10_000 });

  await page.locator('#passBtn').click();
  await expect(page.locator('[data-action="end-round"]')).toHaveCount(0);
  await expect(page.locator('#roundBadge')).toHaveText('Runda 2', {
    timeout: 15_000,
  });
});

test('shows faction and card labels when their artwork cannot load', async ({
  page,
}) => {
  await page.route('**/assets/graphics/*.webp', (route) => route.abort());
  await page.goto('/');
  await page.getByRole('button', { name: '⚔️ Rozpocznij rozgrywkę' }).click();
  await page.locator('[data-setup-faction="spain"]').click();
  await page.locator('[data-setup-action="next"]').click();
  await page.locator('[data-setup-action="next"]').click();

  await expect(page.locator('[data-setup-leader]')).toContainText([
    'Król Filip IV',
    'Książę Alba',
  ]);
  await page.locator('[data-setup-action="next"]').click();
  await expect(page.locator('.setup-dossier-art-placeholder')).toContainText(
    'Hiszpania',
  );
  await page.locator('[data-setup-action="start"]').click();

  const placeholder = page.locator('.card-art-placeholder').first();
  await expect(placeholder).toBeVisible();
  await expect(placeholder.locator('span')).not.toBeEmpty();
  await expect(placeholder.locator('strong')).not.toBeEmpty();
});

test('starts, saves, and resumes a campaign from its map', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '🗺️ Nowa kampania' }).click();
  await page.getByRole('button', { name: 'Rozpocznij kampanię' }).click();

  await expect(page.locator('.campaign-map')).toBeVisible();
  const map = page.locator('.campaign-map');
  await expect(map).toHaveClass(/is-3d/);
  await expect(map.locator('.campaign-map-3d-canvas')).toBeVisible();
  await expect(map.locator('.campaign-region-label')).toHaveCount(5);
  const azimuthBefore = await map.getAttribute('data-camera-azimuth');
  const targetBefore = await map.getAttribute('data-camera-target');
  const mapBox = await map.boundingBox();
  expect(mapBox).not.toBeNull();
  // Zwykłe przeciąganie przesuwa mapę pod palcem (pan), nie obraca stołu.
  await page.mouse.move(mapBox!.x + mapBox!.width * 0.14, mapBox!.y + mapBox!.height * 0.82);
  await page.mouse.down();
  await page.mouse.move(mapBox!.x + mapBox!.width * 0.42, mapBox!.y + mapBox!.height * 0.72, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => map.getAttribute('data-camera-target'))
    .not.toBe(targetBefore);
  // Obrót stołu: Shift+przeciąganie zmienia azymut kamery.
  await page.keyboard.down('Shift');
  await page.mouse.move(mapBox!.x + mapBox!.width * 0.14, mapBox!.y + mapBox!.height * 0.82);
  await page.mouse.down();
  await page.mouse.move(mapBox!.x + mapBox!.width * 0.42, mapBox!.y + mapBox!.height * 0.72, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect
    .poll(async () => map.getAttribute('data-camera-azimuth'))
    .not.toBe(azimuthBefore);
  await page.locator('[data-map-action="reset-camera"]').click();
  await page.locator('[data-map-action="toggle-3d"]').click();
  await expect(map).not.toHaveClass(/is-3d/);
  await expect(map).toHaveCSS('background-image', /bg_camp_europe/);
  await page.locator('[data-map-action="toggle-3d"]').click();
  await expect(map).toHaveClass(/is-3d/);
  await expect(map.locator('.campaign-territory-fill')).toHaveCount(5);
  await expect(
    map.locator('.campaign-territory-fill[data-faction="poland"]'),
  ).toHaveAttribute('fill', '#e01e14');
  await expect(
    map.locator('.campaign-territory-fill[data-faction="poland"]'),
  ).toHaveAttribute('d', /M/);
  expect(await map.locator('.campaign-territory-border').count()).toBeGreaterThan(
    0,
  );
  await expect(
    map.locator('.campaign-territory-highlight[data-highlight="selected"]'),
  ).toHaveCount(1);
  await expect(page.locator('.campaign-territory-legend')).toContainText(
    'Wpływy',
  );
  const mapBounds = await page.locator('.campaign-map-wrap').boundingBox();
  const panelBounds = await page.locator('.campaign-panel').boundingBox();
  expect(mapBounds).not.toBeNull();
  expect(panelBounds).not.toBeNull();
  // Układ horyzontalny: panel HUD jest obok mapy (lub pod nią w pionie).
  expect(
    panelBounds!.x >= mapBounds!.x + mapBounds!.width - 1 ||
      panelBounds!.y >= mapBounds!.y + mapBounds!.height - 1,
  ).toBe(true);
  await expect(page.getByRole('button', { name: 'Wycisz muzykę' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Koniec roku' })).toBeEnabled();
  await expect(page.locator('.campaign-movement-hint')).toContainText(
    'podświetloną prowincję',
  );
  await expect(page.locator('.campaign-army-choice.selected')).toHaveCount(1);
  await page.getByRole('button', { name: 'Wycisz muzykę' }).click();
  await expect(page.getByRole('button', { name: 'Włącz muzykę' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.locator('[data-army-id]').first().click();
  await page.locator('button[data-province-id="krak"]').click();
  await expect(
    page.locator('button[data-province-id="krak"] .campaign-army-token'),
  ).toHaveCount(1);
  // Kraków (wzgórza) kosztuje 2 z 3 pkt ruchu — armia może iść dalej.
  await expect(page.locator('.campaign-hud')).toContainText('1/3');
  await expect(page.getByRole('button', { name: 'Koniec roku' })).toBeEnabled();

  await page.evaluate(async () => {
    const [{ loadCampaign, saveCampaign }] = await Promise.all([
      import(/* @vite-ignore */ `${window.location.origin}/src/save/campaign-save.ts`) as Promise<typeof import('../../src/save/campaign-save')>,
    ]);
    const campaign = loadCampaign(localStorage);
    if (!campaign) throw new Error('Expected campaign save before reload');
    const army = campaign.armies[campaign.playerFactionId][0];
    if (!army) throw new Error('Expected player army in saved campaign');
    saveCampaign(localStorage, {
      ...campaign,
      lastBattleReport: {
        winner: 'france',
        losses: [{
          factionId: campaign.playerFactionId,
          armyId: army.id,
          cardsLost: 2,
          deckSize: army.deckSize - 2,
          retreatProvinceId: army.provinceId,
        }],
      },
    });
  });

  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();
  await expect(
    page.locator('button[data-province-id="krak"] .campaign-army-token'),
  ).toHaveCount(1);
  await expect(page.locator('.campaign-battle-report')).toContainText('strata 2 kart');
  await expect(page.locator('.campaign-battle-report')).toContainText('odwrót do');
});

test('campaign HUD shows turn data and faction diplomacy with truces', async ({
  page,
}) => {
  await page.setViewportSize({ width: 915, height: 412 });
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '🗺️ Nowa kampania' }).click();
  await page.getByRole('button', { name: 'Rozpocznij kampanię' }).click();

  const hud = page.locator('.campaign-hud');
  await expect(hud).toContainText('1650');
  await expect(hud).toContainText('Tura');
  await expect(hud).toContainText('Punkty ruchu');
  await expect(hud).toContainText('3/3');
  await expect(hud).toContainText('5/35');
  await expect(page.locator('.campaign-army-status.is-ready')).toHaveCount(1);

  const diplomacy = page.locator('.campaign-diplomacy');
  await expect(diplomacy).toContainText('Stoły nacji');
  await expect(diplomacy.locator('.campaign-nation-card')).toHaveCount(5);
  await expect(diplomacy).toContainText('Dwór Rzeczypospolitej');
  await expect(diplomacy).toContainText('Wyposażone karty historyczne');
  await expect(diplomacy.locator('.campaign-mini-card').first()).toBeVisible();
  await expect(page.locator('.campaign-terrain-legend')).toContainText('Góry (szczyty na mapie) — 3 pkt');
  await expect(page.locator('.campaign-terrain-marker')).toHaveCount(0);
  await expect(page.locator('.campaign-move-cost').first()).toBeVisible();
  await expect(diplomacy.locator('.campaign-diplomacy-status.is-war')).toHaveCount(4);

  await page.locator('[data-truce-faction="ottoman"]').click();
  await expect(diplomacy).toContainText('Rozejm · jeszcze 3 lata');
  await expect(diplomacy).toContainText('Rozejm zawarty na 3 lata');
  // Drugi rozejm naraz jest zablokowany.
  await expect(page.locator('[data-truce-faction="france"]')).toBeDisabled();
});

test('portrait phones get the rotate animation before the campaign', async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '🗺️ Nowa kampania' }).click();
  await page.getByRole('button', { name: 'Rozpocznij kampanię' }).click();

  await expect(page.locator('.campaign-rotate')).toBeVisible();
  await expect(page.locator('.campaign-rotate')).toContainText(
    'Obróć telefon poziomo',
  );
  await page.getByRole('button', { name: 'Gram w pionie' }).click();
  await expect(page.locator('.campaign-rotate')).toBeHidden();
  await expect(page.locator('.campaign-map')).toBeVisible();
});

test('opens the campaign council before a player defense battle', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ createCampaignState }, { CAMPAIGN_EDGES }, { saveCampaign }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/campaign')>(
          `${window.location.origin}/src/game/campaign.ts`,
        ),
        loadModule<typeof import('../../src/content/campaign')>(
          `${window.location.origin}/src/content/campaign.ts`,
        ),
        loadModule<typeof import('../../src/save/campaign-save')>(
          `${window.location.origin}/src/save/campaign-save.ts`,
        ),
      ]);
    const initial = createCampaignState(917);
    const neighbors = CAMPAIGN_EDGES.flatMap(([left, right]) =>
      left === 'wied' ? [right] : right === 'wied' ? [left] : [],
    );
    const ownership = { ...initial.ownership };
    for (const provinceId of neighbors) {
      if (provinceId !== 'krak') ownership[provinceId] = 'poland';
    }
    const state = {
      ...initial,
      ownership,
      armies: {
        ...initial.armies,
        poland: initial.armies.poland.map((army) => ({
          ...army,
          movedThisTurn: true,
        })),
        france: [],
        spain: [],
        ottoman: [],
        barbarian: initial.armies.barbarian.filter(
          (army) => army.provinceId === 'wied',
        ),
      },
    };
    saveCampaign(localStorage, state);
  });
  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();
  await page.getByRole('button', { name: 'Koniec roku' }).click();

  await expect(page.getByRole('heading', { name: 'Narada przed bitwą' })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.locator('.campaign-draft-panel')).toContainText('Talia zachowuje');
  await page.getByRole('button', { name: 'Zatwierdź talię' }).click();
  await expect(page.locator('[aria-label="Wymiana kart"]')).toBeVisible();
});

test('ends a campaign year with the player army still unmoved', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '🗺️ Nowa kampania' }).click();
  await page.getByRole('button', { name: 'Rozpocznij kampanię' }).click();
  await page.evaluate(() => {
    const key = 'szabla-i-muszkiet.campaign';
    const save = JSON.parse(localStorage.getItem(key) ?? 'null');
    for (const factionId of ['france', 'spain', 'ottoman', 'barbarian']) {
      save.campaign.armies[factionId] = [];
    }
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();

  await expect(page.locator('.campaign-movement-hint')).toContainText(
    'pomijając 3 pkt ruchu',
  );
  await page.getByRole('button', { name: 'Koniec roku' }).click();
  await expect(page.locator('.campaign-header')).toContainText('1651');
});

test('shows enemy campaign marches, targets, and outcomes on the map', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ createCampaignState }, { CAMPAIGN_EDGES }, { saveCampaign }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/campaign')>(
          `${window.location.origin}/src/game/campaign.ts`,
        ),
        loadModule<typeof import('../../src/content/campaign')>(
          `${window.location.origin}/src/content/campaign.ts`,
        ),
        loadModule<typeof import('../../src/save/campaign-save')>(
          `${window.location.origin}/src/save/campaign-save.ts`,
        ),
      ]);
    const initialState = createCampaignState(917);
    const neighbors = CAMPAIGN_EDGES.flatMap(([left, right]) =>
      left === 'wied' ? [right] : right === 'wied' ? [left] : [],
    );
    const ownership = { ...initialState.ownership };
    for (const provinceId of neighbors) {
      if (provinceId !== 'krak') ownership[provinceId] = 'poland';
    }
    const barbarianArmy = initialState.armies.barbarian.find(
      (army) => army.provinceId === 'wied',
    );
    if (!barbarianArmy) throw new Error('Expected the Barbarian army in Vienna');
    const state = {
      ...initialState,
      ownership,
      armies: {
        ...initialState.armies,
        poland: initialState.armies.poland.map((army) => ({
          ...army,
          movedThisTurn: true,
        })),
        france: [],
        spain: [],
        ottoman: [],
        barbarian: [barbarianArmy],
      },
    };
    saveCampaign(localStorage, state);
  });
  await page.reload();
  await page.getByRole('button', { name: '💾 Wznów kampanię' }).click();
  await page.getByRole('button', { name: 'Koniec roku' }).click();

  await expect(page.locator('.campaign-turn-status')).toContainText('atakuje');
  await expect(page.locator('.campaign-movement-route')).toBeVisible();
  await expect(page.locator('.campaign-marching-token')).toBeVisible();
  await expect(page.locator('.campaign-movement-log summary')).toContainText(
    'Dziennik ruchów (1)',
  );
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
    save.campaign.campaignWinner = 'poland';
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
  await page.locator('button[data-province-id="buda"]').click();
  await page.getByRole('button', { name: '🏰 Oblegaj miasto (Głód)' }).click();
  await expect(page.locator('button[data-province-id="buda"]')).toHaveClass(
    /is-besieged/,
  );

  await page.reload();
  await page.getByRole('button', { name: 'Wznów kampanię' }).click();
  await expect(page.locator('button[data-province-id="buda"]')).toHaveClass(
    /is-besieged/,
  );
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
  await page.locator('button[data-province-id="buda"]').click();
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
  await page.locator('button[data-province-id="buda"]').click();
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
  await startDefaultBattle(page);
  await page.locator('[data-action="choose-order"][data-value="manewr"]').click();

  await expect(page.locator('.confirmation-panel')).toBeVisible();
  await expect(page.locator('.maneuver-panel')).toHaveCount(0);
  await page.locator('[data-action="cancel-selection"]').click();
  await expect(page.locator('.confirmation-panel')).toHaveCount(0);

  const initialHandCount = await page.locator('#playerHand .hand-card').count();
  await page.locator('[data-action="choose-order"][data-value="manewr"]').click();
  await page.locator('[data-action="confirm-selection"]').click();
  await expect(page.locator('.maneuver-panel')).toBeVisible();
  await page.locator('[data-action="maneuver-exchange"]').first().click();

  await expect(page.locator('.maneuver-panel')).toHaveCount(0);
  await expect(page.locator('[data-action="choose-order"]')).toHaveCount(0);
  await expect(page.locator('#playerHand .hand-card')).toHaveCount(
    initialHandCount,
  );
});

test('uses the commander ability from the live battle screen', async ({
  page,
}) => {
  await page.goto('/');
  await startDefaultBattle(page);
  await page.locator('[data-action="use-leader"]').click();

  await expect(page.locator('.confirmation-panel')).toBeVisible();
  await expect(page.locator('.lane-horn')).toHaveCount(0);
  await page.locator('[data-action="confirm-selection"]').click();
  await expect(page.locator('.lane-horn')).toBeVisible();
  await expect(page.locator('[data-action="use-leader"]')).toHaveCount(0);
});

