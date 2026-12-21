import { mkdir } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import type { BattleState } from '../../src/game/battle';

test('capture powder logistics HUD and previews on desktop and phone', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await page.evaluate(async () => {
    const load = new Function('path', 'return import(path)') as (path: string) => Promise<typeof import('../../src/game/battle') & typeof import('../../src/ui/battle-screen')>;
    const game: typeof import('../../src/game/battle') = await load('/src/game/battle.ts');
    const { mountBattleScreen }: typeof import('../../src/ui/battle-screen') = await load('/src/ui/battle-screen.ts');
    const state = game.createBattleState({ seed: 145, terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1', hand: [{ uid: 'wagon', definitionId: 'hist_pl_wozy_amunicyjne', damage: 0, bonus: 0 }] },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const battle: BattleState = { ...state, phase: 'PLAYER_TURN', activePlayer: 'player', sides: {
      ...state.sides,
      player: { ...state.sides.player, powder: 2, board: { ...state.sides.player.board, siege: [{ uid: 'gun', definitionId: 'hist_pl_dziala_koronne', damage: 0, bonus: 0, charges: 2 }] } },
      ai: { ...state.sides.ai, passed: true, powder: 3, board: { ...state.sides.ai.board, siege: [{ uid: 'target-wagon', definitionId: 'hist_nt_woz_beczki_prochu', damage: 0, bonus: 0 }, { uid: 'target-unit', definitionId: 'fr_dartagnan', damage: 0, bonus: 0 }] } },
    } };
    let current = battle;
    mountBattleScreen(document.querySelector<HTMLElement>('#app')!, current, (action) => {
      const result = game.applyBattleAction(current, action); current = result.state; return result;
    });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await mkdir('assets/demos', { recursive: true });
  await page.screenshot({ path: 'assets/demos/logistics-desktop.png', fullPage: true });
  await page.locator('[data-action="select-card"][data-card-uid="wagon"]').click();
  await expect(page.locator('.action-preview')).toContainText('Wybuch po zniszczeniu obrażeniami');
  await page.screenshot({ path: 'assets/demos/logistics-preview-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'assets/demos/logistics-mobile.png', fullPage: true });
  await expect(page.locator('#gameScreen')).toHaveJSProperty('scrollWidth', 390);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-action="play-selected"]').click({ timeout: 5000 });
  await page.locator('[data-action="fire-artillery"][data-card-uid="gun"]').click({ timeout: 5000 });
  await page.locator('[data-action="choose-artillery-target"][data-card-uid="target-wagon"]').click({ timeout: 5000 });
  await page.waitForTimeout(540);
  await expect(page.locator('.logistics-explosion-overlay')).toBeVisible();
  await page.screenshot({ path: 'assets/demos/logistics-explosion.png' });
});
