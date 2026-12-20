import { mkdir } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import type { BattleState } from '../../src/game/battle';

test.use({ video: { mode: 'on', size: { width: 1440, height: 900 } } });

test('capture targeted artillery shot demo', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await page.evaluate(async () => {
    const loadModule = new Function('path', 'return import(path)') as (path: string) => Promise<any>;
    const game: typeof import('../../src/game/battle') = await loadModule('/src/game/battle.ts');
    const { CARD_DEFINITIONS }: typeof import('../../src/content/cards') = await loadModule('/src/content/cards.ts');
    const { mountBattleScreen }: typeof import('../../src/ui/battle-screen') = await loadModule('/src/ui/battle-screen.ts');
    const gun = CARD_DEFINITIONS.find((card) => card.id === 'hist_pl_dziala_koronne')!;
    const target = CARD_DEFINITIONS.find((card) => card.id === 'fr_dartagnan')!;
    const base = game.createBattleState({ seed: 9912, terrainId: 'plain', player: { factionId: 'poland', leaderId: 'pl_l1' }, ai: { factionId: 'france', leaderId: 'fr_l1' } });
    const state = { ...base, sides: { ...base.sides, player: { ...base.sides.player, powder: 2, board: { ...base.sides.player.board, siege: [{ uid: 'demo-gun', definitionId: gun.id, damage: 0, bonus: 0, charges: 2 }] } }, ai: { ...base.sides.ai, board: { ...base.sides.ai.board, close: [{ uid: 'demo-target', definitionId: target.id, damage: 0, bonus: 0 }] } } } };
    let current: BattleState = state;
    mountBattleScreen(document.querySelector<HTMLElement>('#app')!, current, (action) => {
      const result = game.applyBattleAction(current, action);
      current = result.state;
      return result;
    });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addStyleTag({ content: '#gameScreen .battlefield { display:flex; flex-direction:column; justify-content:center; gap:14px; padding:60px 20px 20px; } #gameScreen .board-half { display:flex; flex:0 0 auto; } #gameScreen .lane { height:230px; overflow:visible; } #gameScreen .lane-cards { overflow:visible; } #enemyHalf .lane:not([data-row=\"close\"]), #playerHalf .lane:not([data-row=\"siege\"]) { display:none; } #cards-player-siege .board-card { width:160px !important; height:214px !important; max-height:none !important; aspect-ratio:auto !important; } #cards-ai-close .board-card { width:130px !important; height:174px !important; max-height:none !important; aspect-ratio:auto !important; } .artillery-fire { min-width:90px; min-height:44px; font-size:15px; }' });
  await page.waitForTimeout(1500);
  await page.locator('[data-action="fire-artillery"]').click();
  await expect(page.getByText('Wybierz cel')).toBeVisible();
  await page.screenshot({ path: '/tmp/artillery-target-preview.png' });
  await page.waitForTimeout(1000);
  await page.locator('[data-action="choose-artillery-target"]').click();
  await page.waitForTimeout(300);
  await expect(page.locator('.artillery-projectile')).toBeVisible();
  await page.screenshot({ path: '/tmp/artillery-midflight-preview.png' });
  await page.waitForTimeout(450);
  await expect(page.locator('.artillery-impact-puff')).toBeVisible();
  await page.screenshot({ path: '/tmp/artillery-impact-preview.png' });
  await page.waitForTimeout(850);
  await expect(page.locator('#hudPowderPill')).toContainText('1/3');
  await mkdir('assets/demos', { recursive: true });
  const video = page.video();
  await page.close();
  await video?.saveAs('assets/demos/targeted-artillery-shot.webm');
});
