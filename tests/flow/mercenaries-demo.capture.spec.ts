import { expect, test } from '@playwright/test';
import type { BattleState } from '../../src/game/battle';

const OUT_DIR = '/Users/jurkov/.gemini/antigravity/brain/f4720f6c-47a5-49f0-b9c2-ab9b2b70b40e';

const VIEWPORTS = [
  { label: 'desktop', width: 1280, height: 900 },
  { label: 'mobile', width: 390, height: 844 },
] as const;

test('capture mercenary visuals and mid-animation frames on desktop 1280x900 and mobile 390x844', async ({
  page,
}) => {
  test.setTimeout(90_000);

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/');

    // 1. All 5 mercenaries in hand + board morale purse colors (gold, orange, red), Landsknechci Zapał (8->10), wavering (-2 & 8->6)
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
        terrainId: 'plain',
        player: {
          factionId: 'spain',
          leaderId: 'es_l1',
          hand: [
            { uid: 'h-1', definitionId: 'hist_pl_szkoci_koronne', damage: 0, bonus: 0 },
            { uid: 'h-2', definitionId: 'hist_fr_pulk_niemiecki', damage: 0, bonus: 0 },
            { uid: 'h-3', definitionId: 'hist_es_landsknechci', damage: 0, bonus: 0 },
            { uid: 'h-4', definitionId: 'hist_os_wolosi_hospodarscy', damage: 0, bonus: 0 },
            { uid: 'h-5', definitionId: 'hist_nt_kompania_najemna', damage: 0, bonus: 0 },
          ],
        },
        ai: { factionId: 'ottoman', leaderId: 'os_l1' },
      });

      let current: BattleState = {
        ...base,
        sides: {
          ...base.sides,
          player: {
            ...base.sides.player,
            morale: { close: 2, ranged: -1, siege: 0 },
            board: {
              close: [
                { uid: 'p-lands', definitionId: 'hist_es_landsknechci', damage: 0, bonus: 0 },
              ],
              ranged: [
                {
                  uid: 'p-waver',
                  definitionId: 'hist_os_wolosi_hospodarscy',
                  damage: 0,
                  bonus: 0,
                  wavering: true,
                  loyaltyTestedThisRound: true,
                },
              ],
              siege: [],
            },
          },
          ai: {
            ...base.sides.ai,
            morale: { close: 1, ranged: 0, siege: -2 },
            board: {
              close: [
                { uid: 'ai-pewne', definitionId: 'hist_fr_pulk_niemiecki', damage: 0, bonus: 0 },
              ],
              ranged: [
                { uid: 'ai-stable', definitionId: 'hist_os_wolosi_hospodarscy', damage: 0, bonus: 0 },
              ],
              siege: [
                { uid: 'ai-panic', definitionId: 'hist_nt_kompania_najemna', damage: 0, bonus: 0 },
              ],
            },
          },
        },
      };

      const prev = Reflect.get(window, '__demoCtrl') as { destroy?: () => void } | undefined;
      prev?.destroy?.();
      const root = document.querySelector<HTMLElement>('#app')!;
      root.replaceChildren();
      const ctrl = mountBattleScreen(root, current, (action) => {
        const result = game.applyBattleAction(current, action);
        current = result.state;
        return result;
      });
      Reflect.set(window, '__demoCtrl', ctrl);
    });

    await expect(page.locator('#playerHand .merc-purse-badge')).toHaveCount(5);
    const overflow1 = await page.evaluate(() => {
      const app = document.querySelector<HTMLElement>('#app')!;
      return app.scrollWidth > app.clientWidth;
    });
    expect(overflow1).toBe(false);
    await page.screenshot({
      path: `${OUT_DIR}/merc-01-all5-morale-states-${vp.label}.png`,
    });

    // 2. Bribery selection panel + preview
    await page.locator('.merc-bribe-btn[data-card-uid="ai-stable"]').click();
    await page.locator('[data-action="choose-bribe-discard"][data-value="h-1"]').click();
    await expect(page.locator('.bribe-preview')).toBeVisible();
    await page.screenshot({
      path: `${OUT_DIR}/merc-02-bribe-selection-${vp.label}.png`,
    });

    // 3. Mid-flight bribery (purse arcing toward enemy mercenary)
    await page.locator('[data-action="confirm-bribe"]').click();
    await page.waitForTimeout(210);
    await expect(page.locator('.merc-bribe-purse-flight')).toBeVisible();
    await page.screenshot({
      path: `${OUT_DIR}/merc-03-bribe-midflight-${vp.label}.png`,
    });
    await page.waitForTimeout(800);

    // 4. Mid-flight card play from hand -> board + mid-flight escape + damage hit + round end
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
        seed: 55,
        terrainId: 'plain',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [
            { uid: 'p-hero', definitionId: 'pl_jan_iii_sobieski', damage: 0, bonus: 0 },
            { uid: 'p-cannon', definitionId: 'pl_armaty_rzeczypospolitej', damage: 0, bonus: 0 },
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
            passed: true,
            morale: { close: -2, ranged: 0, siege: 0 },
            board: {
              close: [
                { uid: 'ai-escape', definitionId: 'hist_es_landsknechci', damage: 0, bonus: 0 },
                { uid: 'ai-hit', definitionId: 'fr_muszkieter_krolewski', damage: 0, bonus: 0 },
              ],
              ranged: [],
              siege: [],
            },
          },
        },
      };

      const prev = Reflect.get(window, '__demoCtrl') as { destroy?: () => void } | undefined;
      prev?.destroy?.();
      const root = document.querySelector<HTMLElement>('#app')!;
      root.replaceChildren();
      const ctrl = mountBattleScreen(root, current, (action) => {
        const result = game.applyBattleAction(current, action);
        current = result.state;
        return result;
      });
      Reflect.set(window, '__demoCtrl', ctrl);
    });

    // Play Sobieski (hero) -> card flies from hand to board AND triggers enemy Panika Landsknechci escape!
    await page.locator('#playerHand [data-card-uid="p-hero"]').click();
    await page.getByRole('button', { name: 'Zagraj' }).click();
    await page.waitForTimeout(190);
    await expect(page.locator('.card-flight-ghost')).toBeVisible();
    await expect(page.locator('.merc-escape-ghost')).toBeVisible();
    await page.screenshot({
      path: `${OUT_DIR}/merc-04-card-flight-and-escape-${vp.label}.png`,
    });
    await page.waitForTimeout(700);

    // Play Armaty Rzeczypospolitej -> hits enemy unit with floating damage "-2" + hit shake!
    await page.locator('#playerHand [data-card-uid="p-cannon"]').click();
    await page.getByRole('button', { name: 'Zagraj' }).click();
    await page.waitForTimeout(160);
    await expect(page.locator('.board-float-badge.float-damage')).toBeVisible();
    await page.screenshot({
      path: `${OUT_DIR}/merc-05-hit-damage-and-flight-${vp.label}.png`,
    });
    await page.waitForTimeout(650);

    // Round end banner
    await page.locator('#passBtn').click({ timeout: 5000 });
    await page.locator('[data-action="end-round"]').click({ timeout: 5000 });
    await page.waitForTimeout(180);
    await expect(page.locator('.round-center-banner')).toBeVisible({ timeout: 5000 });
    await page.screenshot({
      path: `${OUT_DIR}/merc-06-round-end-${vp.label}.png`,
    });
  }
});
