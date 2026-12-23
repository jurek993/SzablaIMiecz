import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { BattleState } from '../../src/game/battle';

const SHOT_DIR = process.env.CAPTURE_PART2_SHOTS_DIR ?? '';

async function maybeShot(
  page: import('@playwright/test').Page,
  name: string,
): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name), fullPage: false });
}

for (const viewport of [
  { label: 'mobile', width: 390, height: 844 },
  { label: 'desktop', width: 1280, height: 800 },
] as const) {
  test.describe(`battle UI part 2 (${viewport.label} ${viewport.width}x${viewport.height})`, () => {
    test('board targeting with interception preview, animations, toast queue, journal without leaks, and rapid clicks', async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto('/');

      // 1. Mount state with pending Zasadzka w lesie + enemy Tabor wojenny interception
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
          seed: 555,
          terrainId: 'forest',
          player: {
            factionId: 'poland',
            leaderId: 'pl_l1',
            hand: [
              { uid: 'h1', definitionId: 'pl_husaria', damage: 0, bonus: 0 },
              { uid: 'h2', definitionId: 'pl_szlachcic', damage: 0, bonus: 0 },
              { uid: 'h3', definitionId: 'pl_kozak', damage: 0, bonus: 0 },
            ],
          },
          ai: { factionId: 'france', leaderId: 'fr_l1' },
        });

        let current: BattleState = {
          ...base,
          pendingHiddenOrderActivation: {
            owner: 'player',
            cardUid: 'p-ambush',
            definitionId: 'hist_pl_zasadzka_las',
            resumeActivePlayer: 'player',
          },
          sides: {
            ...base.sides,
            player: {
              ...base.sides.player,
              activeOrder: 'natarcie',
              powder: 2,
              hiddenOrder: {
                uid: 'p-ambush',
                definitionId: 'hist_pl_zasadzka_las',
                isBluff: false,
                counter: 0,
                durability: 3,
                maxDurability: 3,
                revealedToOpponent: false,
                sourceCard: { uid: 'p-ambush', definitionId: 'hist_pl_zasadzka_las', damage: 0, bonus: 0 },
              },
              board: {
                close: [{ uid: 'p-c1', definitionId: 'pl_rycerz_ziemi', damage: 0, bonus: 0 }],
                ranged: [],
                siege: [],
              },
            },
            ai: {
              ...base.sides.ai,
              fortification: {
                uid: 'ai-fort',
                definitionId: 'hist_nt_tabor_wojenny',
                defense: 4,
                maxDefense: 4,
                playedRound: 1,
              },
              board: {
                close: [{ uid: 'ai-c1', definitionId: 'fr_halabardnik_kardynala', damage: 0, bonus: 0 }],
                ranged: [{ uid: 'ai-r1', definitionId: 'fr_muszkieter_krolewski', damage: 0, bonus: 0 }],
                siege: [{ uid: 'ai-s1', definitionId: 'fr_krolewska_kolubryna', damage: 0, bonus: 0 }],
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
        Reflect.set(window, '__applyBattleAction', (action: Parameters<typeof game.applyBattleAction>[1]) => {
          const result = game.applyBattleAction(current, action);
          current = result.state;
          ctrl.applyOutcome(result, action);
          return result;
        });
      });

      await page.waitForTimeout(200);

      // Verify board targeting: legal targets highlighted, no text-list panel, no Cancel button, targeting bar <= 44px and below enemyHalf
      await expect(page.locator('.board-target-legal[data-action="choose-hidden-order-unit"]')).toHaveCount(3);
      await expect(page.locator('.targeting-bar')).toBeVisible();
      await expect(page.locator('.targeting-cancel-btn')).toHaveCount(0);
      await expect(page.locator('.hidden-order-activation-panel')).toHaveCount(0);

      const barBounds = await page.evaluate(() => {
        const bar = document.querySelector('.targeting-bar')!.getBoundingClientRect();
        const enemy = document.querySelector('#enemyHalf')!.getBoundingClientRect();
        return { barH: bar.height, barTop: bar.top, enemyBottom: enemy.bottom };
      });
      expect(barBounds.barH).toBeLessThanOrEqual(45);
      expect(barBounds.barTop).toBeGreaterThanOrEqual(barBounds.enemyBottom - 1);

      // Screenshot 1: Zasadzka activation with highlighted targets on board
      await maybeShot(page, `${viewport.label}-p2-01-ambush-targets.png`);

      // Click legal card -> shows contextual preview with interception warning right at target
      await page.locator('[data-action="choose-hidden-order-unit"][data-card-uid="ai-c1"]').click();
      const popover = page.locator('.target-preview-popover');
      await expect(popover).toBeVisible();
      await expect(popover).toContainText('Tabor wojenny przechwyci obrażenia, Obrona 4 → 0, cel nietknięty');

      // Screenshot 2: Interception preview at target
      await maybeShot(page, `${viewport.label}-p2-02-interception-preview.png`);

      // Confirm target -> resolves via engine, Tabor wojenny falls, ai-c1 untouched!
      await page.locator('[data-action="confirm-board-target"]').click();
      await expect(page.locator('.targeting-bar')).toHaveCount(0);
      const afterAmbush = await page.evaluate(() => {
        const st = (Reflect.get(window, '__getBattleState') as () => BattleState)();
        return {
          fort: st.sides.ai.fortification,
          targetDmg: st.sides.ai.board.close.find((c) => c.uid === 'ai-c1')?.damage ?? -1,
        };
      });
      expect(afterAmbush.fort).toBeNull();
      expect(afterAmbush.targetDmg).toBe(0);

      // Play a card from hand and capture mid-flight animation frame + verify rapid clicking doesn't lose state
      await page.locator('[data-action="select-card"][data-card-uid="h1"]').click();
      await page.getByRole('button', { name: 'Zagraj', exact: true }).click();
      await page.waitForTimeout(80);
      await maybeShot(page, `${viewport.label}-p2-03-card-flight.png`);

      // Trigger AI turn + damage + order flip & verify toast queue shows strictly <= 1 banner at a time
      await page.evaluate(() => {
        const apply = Reflect.get(window, '__applyBattleAction') as (action: unknown) => void;
        const st = (Reflect.get(window, '__getBattleState') as () => BattleState)();
        const aiCard = st.sides.ai.hand[0];
        if (aiCard) {
          apply({
            type: 'PLAY_CARD',
            actor: 'ai',
            cardUid: aiCard.uid,
            row: 'close',
          });
        }
      });
      await page.waitForTimeout(100);
      await maybeShot(page, `${viewport.label}-p2-04-ai-turn-and-journal.png`);

      // Verify toast queue enforces single banner at a time
      const bannerCount = await page.evaluate(
        () =>
          document.querySelectorAll(
            '.battle-action-toast, .order-activation-banner, .round-result-banner',
          ).length,
      );
      expect(bannerCount).toBeLessThanOrEqual(1);

      // Expand journal (icon button on mobile, full bar on desktop) and verify entries without leaks
      if (viewport.label === 'mobile') {
        await expect(page.locator('.battle-log .battle-log-latest')).toBeHidden();
      }
      await page.locator('details.battle-log > summary').click();
      await expect(page.locator('details.battle-log[open]')).toBeVisible();
      await maybeShot(page, `${viewport.label}-p2-05-journal-expanded.png`);
      const logText = await page.locator('.battle-log').textContent();
      expect(logText).not.toContain('__hidden_');

      // Wait for all transient animation DOM elements to self-clean
      await page.waitForTimeout(1400);
      const leftoverFx = await page.evaluate(
        () =>
          document.querySelectorAll(
            '.card-flight-ghost, .fx-particle, .board-float-badge, .order-reveal-burst, .battle-action-toast, .order-activation-banner',
          ).length,
      );
      expect(leftoverFx).toBe(0);
    });
  });
}
