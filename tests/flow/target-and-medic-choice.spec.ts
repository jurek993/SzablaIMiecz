import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { BattleState } from '../../src/game/battle';

const SHOT_DIR = process.env.TARGET_MEDIC_SHOTS_DIR ?? '';

async function maybeShot(
  page: import('@playwright/test').Page,
  name: string,
): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name), fullPage: false });
}

for (const viewport of [
  { label: 'desktop', width: 1280, height: 800 },
  { label: 'mobile', width: 390, height: 844 },
] as const) {
  test.describe(`target choice and medic graveyard (${viewport.label} ${viewport.width}x${viewport.height})`, () => {
    test('Tatarzy multi-target + mode toggle, cancel, damage hit animation, and Medic graveyard + revive flight', async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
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
          seed: 707,
          terrainId: 'plain',
          player: {
            factionId: 'poland',
            leaderId: 'pl_l1',
            hand: [
              { uid: 'h-tatarzy', definitionId: 'pl_tatarzy', damage: 0, bonus: 0 },
              { uid: 'h-ksiadz', definitionId: 'pl_ksiadz', damage: 0, bonus: 0 },
              { uid: 'h-art', definitionId: 'pl_armaty_rzeczypospolitej', damage: 0, bonus: 0 },
            ],
          },
          ai: { factionId: 'france', leaderId: 'fr_l1' },
        });

        let current: BattleState = {
          ...base,
          sides: {
            ...base.sides,
            player: {
              ...base.sides.player,
              board: {
                close: [
                  { uid: 'p-c1', definitionId: 'pl_husaria', damage: 0, bonus: 0 },
                ],
                ranged: [],
                siege: [],
              },
              grave: [
                { uid: 'g-hero', definitionId: 'pl_jan_iii_sobieski', damage: 0, bonus: 0 },
                { uid: 'g-spec', definitionId: 'sp_horn', damage: 0, bonus: 0 },
                { uid: 'g-hetman', definitionId: 'pl_hetman', damage: 0, bonus: 0 },
                { uid: 'g-rycerz', definitionId: 'pl_rycerz_ziemi', damage: 0, bonus: 0 },
              ],
            },
            ai: {
              ...base.sides.ai,
              passed: true,
              board: {
                close: [
                  { uid: 'e-hero', definitionId: 'fr_ludwik_xiii', damage: 0, bonus: 0 },
                  { uid: 'e-c1', definitionId: 'fr_halabardnik_kardynala', damage: 0, bonus: 0 },
                ],
                ranged: [
                  { uid: 'e-r1', definitionId: 'fr_muszkieter_krolewski', damage: 0, bonus: 0 },
                ],
                siege: [
                  { uid: 'e-s1', definitionId: 'fr_krolewska_kolubryna', damage: 0, bonus: 0 },
                ],
              },
            },
          },
        };

        const root = document.querySelector<HTMLElement>('#app')!;
        root.replaceChildren();
        const ctrl = mountBattleScreen(root, current, (action) => {
          const result = game.applyBattleAction(current, action);
          current = result.state;
          return result;
        });
        Reflect.set(window, '__battleCtrl', ctrl);
        Reflect.set(window, '__getBattleState', () => current);
      });

      // 1. Select Tatarzy -> targeting bar shows step counter & mode buttons, no text button list
      await page.locator('.hand-card[data-card-uid="h-tatarzy"]').click();
      const targetingBar = page.locator('.targeting-bar');
      await expect(targetingBar).toBeVisible();
      await expect(targetingBar).toContainText('Tatarzy');
      await expect(targetingBar).toContainText('cel 1 z 2');
      await expect(targetingBar.locator('[data-action="choose-volley-mode"][data-value="split"]')).toBeVisible();
      await expect(targetingBar.locator('[data-action="choose-volley-mode"][data-value="single"]')).toBeVisible();
      // No old selection panel text target list
      await expect(page.locator('.selection-panel')).toHaveCount(0);

      // Enemy hero is dimmed to opacity 0.45, non-heroes are legal targets
      await expect(page.locator('.board-card[data-card-uid="e-hero"]')).toHaveClass(/board-target-dimmed/);
      await expect(page.locator('.board-card[data-card-uid="e-c1"]')).toHaveClass(/board-target-legal/);
      await expect(page.locator('.board-card[data-card-uid="e-r1"]')).toHaveClass(/board-target-legal/);

      // Switch to 1 cel 4 and cancel -> card returns to hand, turn not spent
      await targetingBar.locator('[data-action="choose-volley-mode"][data-value="single"]').click();
      await expect(targetingBar).not.toContainText('cel 1 z 2');
      await targetingBar.locator('[data-action="cancel-board-target"]').click();
      await expect(targetingBar).toHaveCount(0);
      await expect(page.locator('.hand-card[data-card-uid="h-tatarzy"]')).toBeVisible();

      // Re-select Tatarzy in split mode (2 cele po 2), pick 1st target
      await page.locator('.hand-card[data-card-uid="h-tatarzy"]').click();
      await page.locator('.board-card[data-card-uid="e-c1"]').click();
      await expect(targetingBar).toContainText('cel 2 z 2');
      await expect(page.locator('.board-card[data-card-uid="e-c1"]')).toHaveClass(/board-target-picked/);

      // Check no horizontal overflow on viewport
      const overflowTargeting = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflowTargeting).toBeLessThanOrEqual(1);

      if (viewport.label === 'mobile') {
        const cancelBox = await targetingBar.locator('[data-action="cancel-board-target"]').boundingBox();
        expect(cancelBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      }

      await maybeShot(page, `tatarzy-targeting-${viewport.label}.png`);

      // Clicking 1st target again must not duplicate it
      await page.locator('.board-card[data-card-uid="e-c1"]').click();
      await expect(targetingBar).toContainText('cel 2 z 2');

      // Pick 2nd target and confirm
      await page.locator('.board-card[data-card-uid="e-r1"]').click();
      await expect(targetingBar.locator('[data-action="confirm-board-target"]')).toBeVisible();
      await targetingBar.locator('[data-action="confirm-board-target"]').click();

      // Mid-animation frame with visible damage number "-2"
      await expect(page.locator('.board-float-badge.float-damage').first()).toBeVisible();
      await page.waitForTimeout(180);
      await maybeShot(page, `tatarzy-hit-${viewport.label}.png`);

      // Verify state matches preview (e-c1 took 2 dmg; e-r1 took 1 dmg due to infantry Ranged Cover)
      const afterTatarzy = await page.evaluate(() => {
        const s = (window as unknown as { __getBattleState: () => BattleState }).__getBattleState();
        return {
          c1Dmg: s.sides.ai.board.close.find((c) => c.uid === 'e-c1')?.damage,
          r1Dmg: s.sides.ai.board.ranged.find((c) => c.uid === 'e-r1')?.damage,
          s1Dmg: s.sides.ai.board.siege.find((c) => c.uid === 'e-s1')?.damage,
        };
      });
      expect(afterTatarzy).toEqual({ c1Dmg: 2, r1Dmg: 1, s1Dmg: 0 });

      // 2. Select Medic (Ksiądz) -> graveyard overlay opens over the table
      await page.locator('.hand-card[data-card-uid="h-ksiadz"]').click();
      const medicOverlay = page.locator('.medic-grave-overlay');
      await expect(medicOverlay).toBeVisible();
      await expect(medicOverlay).toContainText('Bohatera nie można wskrzesić');
      await expect(medicOverlay.locator('.medic-grave-card-disabled[data-card-uid="g-hero"]')).toBeVisible();
      await expect(medicOverlay.locator('.medic-grave-card-disabled[data-card-uid="g-spec"]')).toBeVisible();
      await expect(medicOverlay.locator('.medic-grave-card-eligible[data-card-uid="g-rycerz"]')).toContainText('Po wskrzeszeniu:');

      const overflowMedic = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflowMedic).toBeLessThanOrEqual(1);

      await page.waitForTimeout(220);
      await maybeShot(page, `medic-grave-${viewport.label}.png`);

      // Cancel medic returns card to hand without spending turn
      await medicOverlay.locator('[data-action="cancel-board-target"]').click();
      await expect(medicOverlay).toHaveCount(0);
      await expect(page.locator('.hand-card[data-card-uid="h-ksiadz"]')).toBeVisible();

      // Re-open medic and click Rycerz Ziemi (weaker than Hetman) -> revive in flight
      await page.locator('.hand-card[data-card-uid="h-ksiadz"]').click();
      await expect(medicOverlay).toBeVisible();
      await medicOverlay.locator('[data-action="choose-medic-revive"][data-card-uid="g-rycerz"]').click();

      // Capture mid-flight frame (card-revive-flight or revive-smoke-burst active)
      await page.waitForTimeout(80);
      await maybeShot(page, `medic-revive-flight-${viewport.label}.png`);

      // Wait for landing and verify board + journal
      await expect(page.locator('.board-card[data-card-uid="g-rycerz"]')).toBeVisible();
      await expect(page.locator('.battle-log')).toContainText('Rycerz Ziemi');
    });
  });
}
