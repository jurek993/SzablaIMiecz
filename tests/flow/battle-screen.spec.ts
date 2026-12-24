import { expect, test } from '@playwright/test';

test('mobile setup and battle actions stay visible without horizontal overflow', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window.crypto, 'getRandomValues', {
      value: <T extends ArrayBufferView>(array: T): T => {
        if (array instanceof Uint32Array) {
          array.fill(20260412);
        }
        return array;
      },
    });
  });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: /Rozpocznij rozgrywkę/ }).click();

  const setup = page.locator('.battle-setup-screen');
  await expect(setup).toBeVisible();
  const expectSetupFits = async () => {
    const setupWidths = await setup.evaluate((element) => ({
    width: element.clientWidth,
    scrollWidth: element.scrollWidth,
    }));
    expect(setupWidths.scrollWidth).toBeLessThanOrEqual(setupWidths.width);
  };
  await expectSetupFits();
  const next = page.locator('.battle-setup-footer [data-setup-action="next"]');
  await expect(next).toBeVisible();
  const nextBox = await next.boundingBox();
  expect(nextBox?.y).toBeGreaterThanOrEqual(0);
  expect((nextBox?.y ?? Infinity) + (nextBox?.height ?? 0)).toBeLessThanOrEqual(640);

  await next.click();
  await expectSetupFits();
  const secondNext = page.locator('.battle-setup-footer [data-setup-action="next"]');
  await expect(secondNext).toBeVisible();
  await secondNext.click();
  await expectSetupFits();
  const thirdNext = page.locator('.battle-setup-footer [data-setup-action="next"]');
  await expect(thirdNext).toBeVisible();
  await thirdNext.click();
  await expectSetupFits();
  const start = page.locator('.battle-setup-footer [data-setup-action="start"]');
  await expect(start).toBeVisible();
  const startBox = await start.boundingBox();
  expect((startBox?.y ?? Infinity) + (startBox?.height ?? 0)).toBeLessThanOrEqual(640);
  await start.click();

  const mulligan = page.locator('[aria-label="Wymiana kart"]');
  await expect(mulligan).toBeVisible();
  await expect(mulligan).toContainText('Zamienniki pochodzą z Twojej talii');
  const mulliganCards = mulligan.locator('[data-action="toggle-mulligan-card"]');
  await mulliganCards.nth(0).click();
  await mulliganCards.nth(1).click();
  await expect(mulligan.locator('[data-action="finish-mulligan"]')).toContainText(
    'Wymień zaznaczone (2/2)',
  );
  await mulligan.locator('[data-action="finish-mulligan"]').click();
  const recon = page.locator('[aria-label="Rekonesans"]');
  await expect(recon).toBeVisible();
  await page.locator('#playerHand [data-card-uid]').first().click();
  await recon.locator('[data-action="confirm-recon"]').click();
  await recon.locator('[data-action="finish-recon"]').click();
  await expect(page.locator('[aria-label="Wybór rozkazu"]')).toBeVisible({
    timeout: 10_000,
  });

  await page.locator('[data-action="choose-order"][data-value="manewr"]').click();
  await page.locator('[data-action="confirm-selection"]').click();
  const maneuver = page.locator('[aria-label="Manewr"]');
  await expect(maneuver).toBeVisible();
  await expect(page.locator('.battle-log .battle-log-latest')).toBeHidden();
  const maneuverBox = await maneuver.boundingBox();
  const logBox = await page.locator('.battle-log').boundingBox();
  expect(maneuverBox).not.toBeNull();
  expect(logBox).not.toBeNull();
  expect(maneuverBox!.y + maneuverBox!.height).toBeLessThanOrEqual(logBox!.y);

  // Mobile hand drawer starts collapsed (peek) and expands to full cards on tap
  const handToggle = page.locator('[data-action="toggle-mobile-hand"]');
  await expect(handToggle).toBeVisible();
  const collapsedViewport = await page.locator('.hand-viewport').boundingBox();
  await handToggle.click();
  await expect(page.locator('.hand-dock.is-hand-expanded')).toBeVisible();
  await page.waitForTimeout(220);
  const expandedViewport = await page.locator('.hand-viewport').boundingBox();
  expect(collapsedViewport).not.toBeNull();
  expect(expandedViewport).not.toBeNull();
  expect(expandedViewport!.height).toBeGreaterThan(collapsedViewport!.height + 50);

  const handCards = page.locator('#playerHand [data-card-uid]');
  const cardCount = await handCards.count();
  let selectedCard = handCards.first();
  for (let index = 0; index < cardCount; index += 1) {
    const candidate = handCards.nth(index);
    await candidate.click();
    const hasPreview = await page.getByLabel('Podgląd wyniku').isVisible();
    const hasPlayButton = await page
      .getByRole('button', { name: 'Zagraj', exact: true })
      .isVisible();
    if (hasPreview && hasPlayButton) {
      selectedCard = candidate;
      break;
    }
    const cancelBtn = page.getByRole('button', { name: 'Anuluj' }).first();
    if (await cancelBtn.isVisible()) {
      await cancelBtn.click();
    }
  }
  const preview = page.getByLabel('Podgląd wyniku');
  await expect(preview).toBeVisible();
  await expect(preview.locator('strong')).toContainText('Podgląd wyniku');
  const previewName = await page
    .locator('.selection-panel[aria-label="Opcje zagrania"] > strong')
    .textContent();
  const cardLabel = await selectedCard.getAttribute('aria-label');
  expect(previewName?.trim()).toBe(cardLabel?.replace(/^Wybierz kartę /, ''));
  await expect(page.getByRole('button', { name: 'Zagraj', exact: true })).toBeVisible();
});

test('main menu opens the battle setup and starts with its selected options', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('.menu-logo-main')).toBeVisible();
  await page.getByRole('button', { name: /Rozpocznij rozgrywkę/ }).click();

  await expect(
    page.getByRole('heading', { name: 'I. Wybierz Mocarstwo' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: '3 Bohater' })).toBeVisible();
  await expect(page.getByRole('button', { name: '4 Przeciwnik' })).toBeVisible();
  await expect(page.getByRole('button', { name: '3 Bohater' })).toBeVisible();
  await expect(page.getByRole('button', { name: '4 Przeciwnik' })).toBeVisible();
  await page.locator('[data-setup-faction="france"]').click();
  await page.getByRole('button', { name: 'Dalej: Stół ▶' }).click();
  await page.locator('[data-setup-board="ottoman"]').click();
  await page.getByRole('button', { name: 'Dalej: Bohater ▶' }).click();
  await page.locator('[data-setup-leader="fr_l2"]').click();
  await page.getByRole('button', { name: 'Dalej: Wróg ▶' }).click();
  await page.locator('[data-setup-opponent="spain"]').click();
  await page.locator('[data-setup-terrain]').selectOption('forest');
  await page.locator('[data-setup-season]').selectOption('winter');
  await page.getByRole('button', { name: /Rozpocznij bitwę/ }).click();

  await expect(page.locator('#gameScreen')).toHaveAttribute(
    'data-board-theme',
    'ottoman',
  );
  await expect(page.locator('.player-stats')).toContainText('Francja');
  await expect(page.locator('.hud-enemy')).toContainText('Hiszpania');
  await expect(page.locator('#hudTerrainPill')).toContainText('Las');
  await expect(page.locator('#weatherPills')).toContainText('Zima');
  await expect(page.getByRole('button', { name: 'Wycisz muzykę' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: /Bez wymiany — walcz!/ }).click();
  await page.getByRole('button', { name: 'Wycisz muzykę' }).click();
  await expect(page.getByRole('button', { name: 'Włącz muzykę' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('starts music only after interaction and shows a localized playback error', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Reflect.set(window, '__musicPlayCount', 0);
    window.HTMLMediaElement.prototype.play = function () {
      Reflect.set(
        window,
        '__musicPlayCount',
        Number(Reflect.get(window, '__musicPlayCount')) + 1,
      );
      return Promise.reject(
        new DOMException(
          'Failed to load because no supported source was found.',
          'NotSupportedError',
        ),
      );
    };
  });
  await page.goto('/');
  expect(
    await page.evaluate(() => Reflect.get(window, '__musicPlayCount')),
  ).toBe(0);

  await page.getByRole('button', { name: /Rozpocznij rozgrywkę/ }).click();
  await page.getByRole('button', { name: 'Dalej: Stół ▶' }).click();
  await page.getByRole('button', { name: 'Dalej: Bohater ▶' }).click();
  await page.getByRole('button', { name: 'Dalej: Wróg ▶' }).click();
  await page.getByRole('button', { name: /Rozpocznij bitwę/ }).click();

  await expect(page.locator('.music-status')).toHaveText(
    'Nie można odtworzyć muzyki. Przeglądarka nie obsługuje tego formatu pliku.',
  );
  expect(
    await page.evaluate(() => Reflect.get(window, '__musicPlayCount')),
  ).toBe(1);
});

test('battle screen sends player actions through the engine', async ({ page }) => {
  await page.goto('/');
  const cardName = await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ applyBattleAction, createBattleState }, { CARD_DEFINITIONS }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/content/cards')>(
          `${window.location.origin}/src/content/cards.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a playable Close unit');
    let state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'player-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [{ uid: 'ai-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
    });
    mountBattleScreen(
      document.querySelector<HTMLElement>('#app')!,
      state,
      (action) => {
        state = applyBattleAction(state, action).state;
        return state;
      },
    );
    return unit.name;
  });

  await page
    .getByRole('button', { name: `Wybierz kartę ${cardName}` })
    .dragTo(page.locator('#cards-player-close'));

  await expect(page.locator('#cards-player-close')).toContainText(cardName);
  await expect(page.locator('#playerTotalScore')).not.toHaveText('0');
  await expect(page.locator('.phase-label')).toHaveText('Tura przeciwnika');
  await expect(page.locator('#gameScreen')).toHaveAttribute(
    'data-board-theme',
    'poland',
  );
  await expect(page.locator('.board-card.just-landed')).toHaveCSS(
    'animation-name',
    'card-slam',
  );
});

test('battle screen previews plays without mutation and logs engine events', async ({
  page,
}) => {
  await page.goto('/');
  const cardName = await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ applyBattleAction, createBattleState }, { CARD_DEFINITIONS }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/content/cards')>(
          `${window.location.origin}/src/content/cards.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a playable Close unit');
    let state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'preview-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    mountBattleScreen(
      document.querySelector<HTMLElement>('#app')!,
      state,
      (action) => {
        const result = applyBattleAction(state, action);
        state = result.state;
        return result;
      },
    );
    return unit.name;
  });

  await page.getByRole('button', { name: `Wybierz kartę ${cardName}` }).click();
  await expect(page.getByLabel('Podgląd wyniku')).toContainText('Gracz +');
  await expect(page.locator('#playerTotalScore')).toHaveText('0');
  await expect(page.locator('#cards-player-close')).toBeEmpty();

  await page.getByRole('button', { name: 'Zagraj', exact: true }).click();
  await expect(page.locator('#cards-player-close')).toContainText(cardName);
  await expect(page.locator('.battle-log')).toContainText(
    `Gracz zagrywa ${cardName}`,
  );
});

test('battle weather animates frost, fog, and rain above the board', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ createBattleState }, { mountBattleScreen }] = await Promise.all([
      loadModule<typeof import('../../src/game/battle')>(
        `${window.location.origin}/src/game/battle.ts`,
      ),
      loadModule<typeof import('../../src/ui/battle-screen')>(
        `${window.location.origin}/src/ui/battle-screen.ts`,
      ),
    ]);
    const state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const weathered = {
      ...state,
      weather: { frost: true, fog: true, rain: true },
    };
    mountBattleScreen(
      document.querySelector<HTMLElement>('#app')!,
      weathered,
      () => weathered,
    );
  });

  await expect(page.locator('.snow-effect')).toHaveCSS(
    'animation-name',
    'weather-snowfall',
  );
  await expect(page.locator('.fog-effect')).toHaveCSS(
    'animation-name',
    'weather-fog-drift',
  );
  await expect(page.locator('.rain-effect')).toHaveCSS(
    'animation-name',
    'weather-rain-fall',
  );
  await expect(page.locator('#playerHalf .lane.weather-frost')).toHaveCSS(
    'border-top-color',
    /rgba\(179, 232, 255, 0\.95\)/,
  );
});

test('battle screen displays engine action errors', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ createBattleState }, { mountBattleScreen }] = await Promise.all([
      loadModule<typeof import('../../src/game/battle')>(
        `${window.location.origin}/src/game/battle.ts`,
      ),
      loadModule<typeof import('../../src/ui/battle-screen')>(
        `${window.location.origin}/src/ui/battle-screen.ts`,
      ),
    ]);
    const state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    mountBattleScreen(document.querySelector<HTMLElement>('#app')!, state, () => {
      throw new RangeError('Rejected by battle engine');
    });
  });

  await page.getByRole('button', { name: '🏳️ Pasuj' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Nieprawidłowy wybór celu lub akcji.',
  );
});

test('battle screen sends Markietanka support choice to the engine', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ createBattleState }, { CARD_DEFINITIONS }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/content/cards')>(
          `${window.location.origin}/src/content/cards.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);
    const card = CARD_DEFINITIONS.find(
      (definition) => definition.ability === 'hist_markietanka',
    );
    if (!card) throw new Error('Expected Markietanka definition');
    const state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'market-card', definitionId: card.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    mountBattleScreen(document.querySelector<HTMLElement>('#app')!, state, (action) => {
      document.body.dataset.lastAction = JSON.stringify(action);
      return state;
    });
  });

  await page
    .getByRole('button', { name: 'Wybierz kartę Markietanka' })
    .dragTo(page.locator('#cards-player-ranged'));
  await expect(page.getByRole('button', { name: /Podejrzyj odwód/ })).toBeVisible();
  await page.getByRole('button', { name: /Podejrzyj odwód/ }).click();
  await page.getByRole('button', { name: 'Zagraj', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute(
    'data-last-action',
    /"marketChoice":"scout"/,
  );
});

test('battle screen sends the selected Galeon exchange card to the engine', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ applyBattleAction, createBattleState }, { CARD_DEFINITIONS }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/content/cards')>(
          `${window.location.origin}/src/content/cards.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);
    const galeon = CARD_DEFINITIONS.find(
      (definition) => definition.ability === 'hist_galeon',
    );
    const handCard = CARD_DEFINITIONS.find(
      (definition) => definition.id !== galeon?.id,
    );
    const deckCard = CARD_DEFINITIONS.find(
      (definition) =>
        definition.id !== galeon?.id && definition.id !== handCard?.id,
    );
    if (!galeon || !handCard || !deckCard) {
      throw new Error('Expected Galeon, hand, and deck card definitions');
    }
    let state = createBattleState({
      seed: 1,
      terrainId: 'port',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'galeon-card', definitionId: galeon.id, damage: 0, bonus: 0 },
          { uid: 'hand-card', definitionId: handCard.id, damage: 0, bonus: 0 },
        ],
        deck: [{ uid: 'deck-card', definitionId: deckCard.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    mountBattleScreen(document.querySelector<HTMLElement>('#app')!, state, (action) => {
      document.body.dataset.lastAction = JSON.stringify(action);
      state = applyBattleAction(state, action).state;
      return state;
    });
  });

  await page.getByRole('button', { name: 'Wybierz kartę Galeon ze srebrem' }).click();
  await page.getByRole('button', { name: '🃏 Wymień kartę' }).click();
  await page.locator('button[data-action="choose-discard"][data-value="hand-card"]').click();
  await page.getByRole('button', { name: 'Zagraj', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute(
    'data-last-action',
    /"discardCardUid":"hand-card".*"portChoice":"exchange"/,
  );
});

test('battle screen sends Herreruelos target and position to the engine', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ createBattleState }, { CARD_DEFINITIONS }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/content/cards')>(
          `${window.location.origin}/src/content/cards.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);
    const herreruelos = CARD_DEFINITIONS.find(
      (definition) => definition.ability === 'hist_herreruelos',
    );
    const rangedUnit = CARD_DEFINITIONS.find(
      (definition) =>
        definition.row === 'ranged' &&
        !definition.hero &&
        !definition.special &&
        !definition.traitor,
    );
    if (!herreruelos || !rangedUnit) {
      throw new Error('Expected Herreruelos and a Ranged unit');
    }
    const initial = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          {
            uid: 'herreruelos-card',
            definitionId: herreruelos.id,
            damage: 0,
            bonus: 0,
          },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...initial,
      sides: {
        ...initial.sides,
        player: {
          ...initial.sides.player,
          board: {
            ...initial.sides.player.board,
            ranged: [
              {
                uid: 'ranged-target',
                definitionId: rangedUnit.id,
                damage: 0,
                bonus: 0,
              },
            ],
          },
        },
      },
    };
    mountBattleScreen(document.querySelector<HTMLElement>('#app')!, state, (action) => {
      document.body.dataset.lastAction = JSON.stringify(action);
      return state;
    });
  });

  await page.getByRole('button', { name: 'Wybierz kartę Herreruelos' }).click();
  await page
    .locator('button[data-action="choose-target"][data-value="ranged-target"]')
    .click();
  await page.getByRole('button', { name: /Jedyna karta/ }).click();
  await page.getByRole('button', { name: 'Zagraj', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute(
    'data-last-action',
    /"targetCardUid":"ranged-target".*"targetPosition":0/,
  );
});

test('battle screen limits White Flag target selection to two allies', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ createBattleState }, { CARD_DEFINITIONS }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/content/cards')>(
          `${window.location.origin}/src/content/cards.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);
    const whiteFlag = CARD_DEFINITIONS.find(
      (definition) => definition.ability === 'sp_white_flag',
    );
    const unit = CARD_DEFINITIONS.find(
      (definition) =>
        definition.row === 'close' &&
        !definition.hero &&
        !definition.special &&
        !definition.traitor,
    );
    if (!whiteFlag || !unit) throw new Error('Expected White Flag and a unit');
    const initial = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          {
            uid: 'white-flag',
            definitionId: whiteFlag.id,
            damage: 0,
            bonus: 0,
          },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...initial,
      sides: {
        ...initial.sides,
        player: {
          ...initial.sides.player,
          board: {
            ...initial.sides.player.board,
            close: ['ally-one', 'ally-two', 'ally-three'].map((uid) => ({
              uid,
              definitionId: unit.id,
              damage: 0,
              bonus: 0,
            })),
          },
        },
      },
    };
    mountBattleScreen(document.querySelector<HTMLElement>('#app')!, state, (action) => {
      document.body.dataset.lastAction = JSON.stringify(action);
      return state;
    });
  });

  await page.locator('button[data-card-uid="white-flag"]').click();
  await page.locator('button[data-action="choose-target"][data-value="ally-one"]').click();
  await page.locator('button[data-action="choose-target"][data-value="ally-two"]').click();
  await page.locator('button[data-action="choose-target"][data-value="ally-three"]').click();
  await page.getByRole('button', { name: 'Potwierdź', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute(
    'data-last-action',
    /"targetCardUids":\["ally-one","ally-two"\]/,
  );
});

test('battle screen passes Countermarch unit and position choices to the engine', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ applyBattleAction, createBattleState }, { CARD_DEFINITIONS }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/content/cards')>(
          `${window.location.origin}/src/content/cards.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);
    const countermarch = CARD_DEFINITIONS.find(
      (definition) => definition.ability === 'hist_kontrmarsz',
    );
    const unit = CARD_DEFINITIONS.find(
      (definition) =>
        !definition.hero &&
        !definition.special &&
        !definition.traitor &&
        !definition.immovable,
    );
    if (!countermarch || !unit) {
      throw new Error('Expected Countermarch and a movable unit');
    }
    const initial = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          {
            uid: 'countermarch-card',
            definitionId: countermarch.id,
            damage: 0,
            bonus: 0,
          },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    let state = {
      ...initial,
      sides: {
        ...initial.sides,
        player: {
          ...initial.sides.player,
          board: {
            ...initial.sides.player.board,
            close: [
              { uid: 'close-target', definitionId: unit.id, damage: 0, bonus: 0 },
            ],
            ranged: [
              { uid: 'ranged-target', definitionId: unit.id, damage: 0, bonus: 0 },
              { uid: 'ranged-neighbor', definitionId: unit.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };
    mountBattleScreen(document.querySelector<HTMLElement>('#app')!, state, (action) => {
      document.body.dataset.lastAction = JSON.stringify(action);
      state = applyBattleAction(state, action).state;
      document.body.dataset.closeBonus = String(
        state.sides.player.board.close[0]?.bonus,
      );
      document.body.dataset.rangedFirst = String(
        state.sides.player.board.ranged[0]?.uid,
      );
      return state;
    });
  });

  await page.locator('button[data-card-uid="countermarch-card"]').click();
  await page.locator('button[data-action="choose-target"][data-value="close-target"]').click();
  await page.locator('button[data-action="choose-target"][data-value="ranged-target"]').click();
  await page.locator('button[data-action="choose-countermarch-position"][data-index="0"][data-value="0"]').click();
  await page.locator('button[data-action="choose-countermarch-position"][data-index="1"][data-value="0"]').click();
  await page.getByRole('button', { name: 'Zagraj', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute(
    'data-last-action',
    /"targetCardUids":\["close-target","ranged-target"\],"targetPositions":\[0,0\]/,
  );
  await expect(page.locator('body')).toHaveAttribute('data-close-bonus', '1');
  await expect(page.locator('body')).toHaveAttribute(
    'data-ranged-first',
    'ranged-target',
  );
});

test('battle screen resolves a round and starts the next one through the engine', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ applyBattleAction, createBattleState }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);
    const firstTurn = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const playerPassed = applyBattleAction(firstTurn, {
      type: 'PASS',
      actor: 'player',
    }).state;
    let state = applyBattleAction(playerPassed, {
      type: 'PASS',
      actor: 'ai',
    }).state;
    mountBattleScreen(
      document.querySelector<HTMLElement>('#app')!,
      state,
      (action) => {
        state = applyBattleAction(state, action).state;
        return state;
      },
    );
  });

  await expect(page.locator('[data-action="end-round"]')).toHaveCount(0);
  await expect(page.locator('[data-action="start-next-round"]')).toHaveCount(0);
  await expect(page.locator('#roundBadge')).toHaveText('Runda 2', {
    timeout: 5_000,
  });
});

test('battle screen ends the match and invokes the menu exit callback', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ createBattleState }, { CARD_DEFINITIONS }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/content/cards')>(
          `${window.location.origin}/src/content/cards.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a playable Close unit');
    let state = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    state = {
      ...state,
      phase: 'ROUND_PENDING',
      activePlayer: null,
      sides: {
        ...state.sides,
        player: {
          ...state.sides.player,
          board: {
            ...state.sides.player.board,
            close: [{ uid: 'final-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
          },
        },
        ai: { ...state.sides.ai, gems: 1 },
      },
    };
    const { applyBattleAction } = await loadModule<
      typeof import('../../src/game/battle')
    >(`${window.location.origin}/src/game/battle.ts`);
    mountBattleScreen(
      document.querySelector<HTMLElement>('#app')!,
      state,
      (action) => {
        const result = applyBattleAction(state, action);
        state = result.state;
        return result;
      },
      () => {
        document.body.dataset.returnedToMenu = 'true';
      },
    );
  });

  await expect(page.locator('[data-action="end-round"]')).toHaveCount(0);
  await expect(page.locator('.round-result.match-end-modal')).toContainText(
    'ZWYCIĘSTWO W BITWIE',
    { timeout: 5_000 },
  );
  await page.getByRole('button', { name: 'Powrót do Menu Głównego' }).click();
  await expect(page.locator('body')).toHaveAttribute(
    'data-returned-to-menu',
    'true',
  );
});

test('renders distinct commander banner and FX without duplicate toasts, horizontal overflow, or leftover DOM', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ applyBattleAction, createBattleState }, { CARD_DEFINITIONS }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/content/cards')>(
          `${window.location.origin}/src/content/cards.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);
    const closeUnit = CARD_DEFINITIONS.find(
      (c) => c.row === 'close' && !c.hero && !c.special && !c.traitor && c.str >= 4,
    )!;
    const rangedUnit = CARD_DEFINITIONS.find(
      (c) => c.row === 'ranged' && !c.hero && !c.special && !c.traitor && c.str >= 4,
    )!;
    const initial = createBattleState({
      seed: 42,
      terrainId: 'plain',
      player: {
        factionId: 'france',
        leaderId: 'fr_l1',
        deck: [{ uid: 'p-draw', definitionId: rangedUnit.id, damage: 0, bonus: 0 }],
      },
      ai: {
        factionId: 'ottoman',
        leaderId: 'os_l2',
      },
    });
    let state = {
      ...initial,
      sides: {
        ...initial.sides,
        player: {
          ...initial.sides.player,
          // Karta w ręce: bez niej auto-zakończenie rundy (puste ręce obu
          // stron) kasuje panel potwierdzenia dowódcy przed kliknięciem.
          hand: [{ uid: 'p-h1', definitionId: rangedUnit.id, damage: 0, bonus: 0 }],
          board: {
            ...initial.sides.player.board,
            close: [{ uid: 'p-c1', definitionId: closeUnit.id, damage: 0, bonus: 0 }],
          },
        },
        ai: {
          ...initial.sides.ai,
          board: {
            ...initial.sides.ai.board,
            close: [{ uid: 'ai-c1', definitionId: closeUnit.id, damage: 0, bonus: 0 }],
            ranged: [{ uid: 'ai-r1', definitionId: rangedUnit.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };
    const ctrl = mountBattleScreen(
      document.querySelector<HTMLElement>('#app')!,
      state,
      (action) => {
        const result = applyBattleAction(state, action);
        state = result.state;
        return result;
      },
    );
    Reflect.set(window, '__triggerAiLeader', () => {
      const result = applyBattleAction(state, { type: 'USE_LEADER', actor: 'ai' });
      state = result.state;
      ctrl.applyOutcome(result, { type: 'USE_LEADER', actor: 'ai' });
    });
  });

  await page.locator('[data-action="use-leader"]').click();
  await page.locator('[data-action="confirm-selection"]').click();

  const banner = page.locator('.leader-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toHaveAttribute('data-leader-id', 'fr_l1');
  await expect(banner).toContainText('⚜️');
  await expect(banner).toContainText('Kardynał Richelieu — Sieć Szpiegów');
  await expect(page.locator('.battle-action-toast')).toHaveCount(0);
  await expect(page.locator('.leader-fx-layer .leader-slash-fx.slash-intrigue')).toHaveCount(2);

  const layoutCheck = await page.evaluate(() => {
    const app = document.querySelector<HTMLElement>('#app')!;
    const b = document.querySelector<HTMLElement>('.leader-banner')!;
    const hand = document.querySelector<HTMLElement>('#playerHand')!;
    const bStyle = getComputedStyle(b);
    const bRect = b.getBoundingClientRect();
    const handRect = hand.getBoundingClientRect();
    return {
      scrollWidth: app.scrollWidth,
      clientWidth: app.clientWidth,
      pointerEvents: bStyle.pointerEvents,
      zIndex: Number(bStyle.zIndex),
      overlapsHand: bRect.bottom > handRect.top,
    };
  });
  expect(layoutCheck.scrollWidth).toBeLessThanOrEqual(layoutCheck.clientWidth);
  expect(layoutCheck.pointerEvents).toBe('none');
  expect(layoutCheck.zIndex).toBeGreaterThanOrEqual(840);
  expect(layoutCheck.zIndex).toBeLessThanOrEqual(880);
  expect(layoutCheck.overlapsHand).toBe(false);

  // Wait 1s and verify all temporary overlays are cleaned from DOM
  await page.waitForTimeout(950);
  await expect(page.locator('.leader-banner')).toHaveCount(0);
  await expect(page.locator('.leader-fx-layer')).toHaveCount(0);

  // Trigger AI commander ability and verify crimson AI banner + artillery barrage FX
  await page.evaluate(() => {
    (Reflect.get(window, '__triggerAiLeader') as () => void)();
  });
  await expect(page.locator('.leader-banner.leader-actor-ai')).toContainText(
    'Kara Mustafa — Nawała Artyleryjska',
  );
  await expect(page.locator('.battle-action-toast')).toHaveCount(0);
  await expect(page.locator('.leader-fx-layer .leader-artillery-puff')).toHaveCount(1);
  await page.waitForTimeout(950);
  await expect(page.locator('.leader-banner')).toHaveCount(0);
  await expect(page.locator('.leader-fx-layer')).toHaveCount(0);
});

test('mercenary bribery UI supports cancel without cost, preview, confirmation, and disables bribery at high morale on 390px mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ applyBattleAction, createBattleState }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);
    const base = createBattleState({
      seed: 77,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'p-szkoci', definitionId: 'hist_pl_szkoci_koronne', damage: 0, bonus: 0 },
          { uid: 'p-discard', definitionId: 'pl_szlachcic', damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'ottoman', leaderId: 'os_l1' },
    });
    let state = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          morale: { close: 1, ranged: 0, siege: 0 },
          board: {
            ...base.sides.ai.board,
            close: [{ uid: 'ai-pewne', definitionId: 'hist_fr_pulk_niemiecki', damage: 0, bonus: 0 }],
            ranged: [{ uid: 'ai-wolosi', definitionId: 'hist_os_wolosi_hospodarscy', damage: 0, bonus: 0 }],
          },
        },
      },
    };
    mountBattleScreen(document.querySelector<HTMLElement>('#app')!, state, (action) => {
      const result = applyBattleAction(state, action);
      state = result.state;
      return result;
    });
  });

  // Purse badge >= 18x18px and no horizontal overflow
  const metrics = await page.evaluate(() => {
    const app = document.querySelector<HTMLElement>('#app')!;
    const purse = document.querySelector<HTMLElement>('#playerHand .merc-purse-badge')!;
    const rect = purse.getBoundingClientRect();
    return {
      overflow: app.scrollWidth > app.clientWidth,
      purseW: rect.width,
      purseH: rect.height,
    };
  });
  expect(metrics.overflow).toBe(false);
  expect(metrics.purseW).toBeGreaterThanOrEqual(18);
  expect(metrics.purseH).toBeGreaterThanOrEqual(18);

  // Enemy mercenary at Pewne has disabled bribe button with exact reason
  const disabledBribe = page.locator('.merc-bribe-btn[data-card-uid="ai-pewne"]');
  await expect(disabledBribe).toBeDisabled();
  await expect(disabledBribe).toHaveAttribute(
    'title',
    'Dobrze prowadzeni najemnicy nie biorą łapówek',
  );

  // Start bribery on Stabilne Wołosi, cancel without cost
  await page.locator('.merc-bribe-btn[data-card-uid="ai-wolosi"]').click();
  await expect(page.locator('.bribe-panel')).toBeVisible();
  await page.locator('[data-action="cancel-bribe"]').click();
  await expect(page.locator('.bribe-panel')).toHaveCount(0);
  await expect(page.locator('#playerHand .hand-card')).toHaveCount(2);

  // Start bribery again, pick discard card, verify preview, confirm
  await page.locator('.merc-bribe-btn[data-card-uid="ai-wolosi"]').click();
  await page.locator('[data-action="choose-bribe-discard"][data-value="p-discard"]').click();
  await expect(page.locator('.bribe-preview')).toContainText('Koszt:');
  await expect(page.locator('.bribe-preview')).toContainText('Wołosi');
  await page.locator('[data-action="confirm-bribe"]').click();

  await expect(page.locator('#cards-ai-ranged .board-card')).toHaveCount(0);
  await expect(page.locator('#playerHand .hand-card')).toHaveCount(1);
  await expect(page.locator('.battle-log')).toContainText('przekupiony');
});
