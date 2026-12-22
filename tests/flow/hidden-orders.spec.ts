import { expect, test } from '@playwright/test';
import type { BattleState } from '../../src/game/battle';

test('hidden order UI: face-down slot, owner vs opponent inspection without leaks, bluff button, and 390px layout', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  await page.evaluate(async () => {
    const loadModule = new Function('path', 'return import(path)') as <T>(
      path: string,
    ) => Promise<T>;
    const game = await loadModule<typeof import('../../src/game/battle')>(
      '/src/game/battle.ts',
    );
    const { mountBattleScreen } = await loadModule<
      typeof import('../../src/ui/battle-screen')
    >('/src/ui/battle-screen.ts');

    const base = game.createBattleState({
      seed: 912,
      terrainId: 'forest',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'h-order', definitionId: 'hist_pl_zasadzka_las', damage: 0, bonus: 0 },
          { uid: 'h-recon', definitionId: 'hist_nt_zwiad_podsluch', damage: 0, bonus: 0 },
          { uid: 'h-unit', definitionId: 'pl_szlachcic', damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    let current: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          hiddenOrder: {
            uid: 'ai-secret',
            definitionId: 'hist_fr_pajeczyna_richelieu',
            isBluff: false,
            counter: 1,
            durability: 3,
            maxDurability: 3,
            revealedToOpponent: false,
            sourceCard: {
              uid: 'ai-secret',
              definitionId: 'hist_fr_pajeczyna_richelieu',
              damage: 0,
              bonus: 0,
            },
          },
        },
      },
    };

    const root = document.querySelector<HTMLElement>('#app')!;
    root.replaceChildren();
    mountBattleScreen(root, current, (action) => {
      const result = game.applyBattleAction(current, action);
      current = result.state;
      return result;
    });
  });

  // Zero horizontal overflow on 390px phone viewport
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  // Enemy unrevealed slot never leaks card name in DOM or popover
  await page.locator('.hidden-order-slot[data-side="ai"]').click();
  const popover = page.locator('.hidden-order-inspect-popover.popover-ai');
  await expect(popover).toContainText('Zakryty rozkaz, licznik 1, Wytrzymałość 3/3');
  const pageHtml = await page.content();
  expect(pageHtml).not.toContain('Pajęczyna Richelieugo');

  // Selecting a normal card to preview play while enemy hidden order is at counter=1 must NOT leak identity or bluff in preview
  await page.locator('[data-action="select-card"][data-card-uid="h-unit"]').click();
  await expect(page.getByLabel('Podgląd wyniku')).toBeVisible();
  const previewHtml = await page.content();
  expect(previewHtml).not.toContain('Pajęczyna Richelieugo');
  expect(previewHtml).not.toContain('Pusty rozkaz wraca');

  // Playing a card as Bluff via "Zagraj jako Pusty rozkaz" shows bluff preview and places face-down card
  await page.locator('[data-action="select-bluff"][data-bluff-card-uid="h-unit"]').click({ force: true });
  await expect(page.locator('.hidden-order-preview')).toContainText('2 tury');
  await expect(page.locator('.hidden-order-preview')).toContainText('cmentarz');
  await page.locator('[data-action="play-selected"]').click();

  // Owner sees their own face-down card on tap
  await page.locator('.hidden-order-slot[data-side="player"]').click();
  await expect(page.locator('.hidden-order-inspect-popover.popover-player')).toContainText('Pusty rozkaz');
});
