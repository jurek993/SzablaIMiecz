import { expect, test } from '@playwright/test';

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

  await page.getByRole('button', { name: `Wybierz kartę ${cardName}` }).click();
  await page.getByRole('button', { name: 'Gracz — Walka Wręcz' }).click();

  await expect(page.locator('#cards-player-close')).toContainText(cardName);
  await expect(page.locator('#playerTotalScore')).not.toHaveText('0');
});

test('battle screen displays engine action errors', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ BattleActionError, createBattleState }, { mountBattleScreen }] =
      await Promise.all([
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
      throw new BattleActionError('INVALID_PHASE', 'Rejected by battle engine');
    });
  });

  await page.getByRole('button', { name: '🏳️ Pasuj' }).click();
  await expect(page.getByRole('alert')).toHaveText('Rejected by battle engine');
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

  await page.getByRole('button', { name: 'Rozstrzygnij rundę' }).click();
  await page.getByRole('button', { name: 'Następna runda' }).click();
  await expect(page.locator('#roundBadge')).toHaveText('R2');
});
