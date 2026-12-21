import { expect, test } from '@playwright/test';
import type { BattleState } from '../../src/game/battle';

const OUT_DIR = '/Users/jurkov/.gemini/antigravity/brain/df5c7a6a-6669-4462-b599-d48c0a28c2f7';

test('capture paced AI turn, damage floaters, red strength badge, and grouped battle log', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1100, height: 880 });
  await page.goto('/');

  await page.evaluate(async () => {
    const loadModule = new Function('path', 'return import(path)') as <T>(path: string) => Promise<T>;
    const game = await loadModule<typeof import('../../src/game/battle')>('/src/game/battle.ts');
    const { mountBattleScreen } = await loadModule<typeof import('../../src/ui/battle-screen')>('/src/ui/battle-screen.ts');
    let current: BattleState = game.createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'p-husaria', definitionId: 'pl_husaria', damage: 0, bonus: 0 },
          { uid: 'p-szlachcic', definitionId: 'pl_szlachcic', damage: 0, bonus: 0 },
        ],
      },
      ai: {
        factionId: 'ottoman',
        leaderId: 'os_l1',
        hand: [
          { uid: 'ai-sultan', definitionId: 'os_sultan_murad_iv', damage: 0, bonus: 0 },
        ],
      },
    });
    const root = document.querySelector<HTMLElement>('#app')!;
    root.replaceChildren();
    const ctrl = mountBattleScreen(root, current, (action) => {
      const result = game.applyBattleAction(current, action);
      current = result.state;
      if (current.activePlayer === 'ai') {
        window.setTimeout(() => {
          const orderRes = game.applyBattleAction(current, {
            type: 'CHOOSE_ORDER',
            actor: 'ai',
            order: 'salwa',
          });
          current = orderRes.state;
          ctrl.applyOutcome(orderRes, { type: 'CHOOSE_ORDER', actor: 'ai', order: 'salwa' });

          window.setTimeout(() => {
            const playRes = game.applyBattleAction(current, {
              type: 'PLAY_CARD',
              actor: 'ai',
              cardUid: 'ai-sultan',
              row: 'siege',
            });
            current = playRes.state;
            ctrl.applyOutcome(playRes, {
              type: 'PLAY_CARD',
              actor: 'ai',
              cardUid: 'ai-sultan',
              row: 'siege',
            });
          }, 600);
        }, 700);
      }
      return result;
    });
  });

  // Player plays Husaria -> immediately sees Husaria (5) and "Wróg wykonuje ruch…"
  await page.getByRole('button', { name: 'Wybierz kartę Husaria' }).click();
  await page.getByRole('button', { name: 'Zagraj' }).click();
  await expect(page.locator('.center-strip.is-ai-turn')).toContainText('Wróg wykonuje ruch');
  await page.screenshot({ path: `${OUT_DIR}/ux-01-waiting-for-ai.png` });

  // Wait for AI order selection toast
  await page.waitForTimeout(760);
  await expect(page.locator('.battle-action-toast')).toContainText('wybiera rozkaz: Salwa');
  await page.screenshot({ path: `${OUT_DIR}/ux-02-ai-order-toast.png` });

  // Wait for AI Sultan play + Salwa hit (-2 floater, tracer, red 3 badge)
  await page.waitForTimeout(660);
  await expect(page.locator('#cards-player-close .card-str.str-damaged')).toHaveText('3');
  await page.screenshot({ path: `${OUT_DIR}/ux-03-ai-play-and-damage-hit.png` });

  // Open the grouped battle log and verify its structure
  await page.locator('details.battle-log > summary').click();
  await expect(page.locator('.log-turn-group')).toHaveCount(3);
  await page.screenshot({ path: `${OUT_DIR}/ux-04-readable-grouped-log.png` });
});
