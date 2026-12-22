import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { BattleState } from '../../src/game/battle';

const SHOT_DIR = process.env.CAPTURE_UI_SHOTS_DIR ?? '';

async function maybeShot(
  page: import('@playwright/test').Page,
  name: string,
): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name), fullPage: false });
}

for (const viewport of [
  { label: 'mobile', width: 390, height: 844, maxHudH: 48.5 },
  { label: 'desktop', width: 1280, height: 800, maxHudH: 56.5 },
] as const) {
  test.describe(`battle UI layout and HUD (${viewport.label} ${viewport.width}x${viewport.height})`, () => {
    test('verifies layout zones, HUD, stable row heights, counter-1 notice, hand overlay, and placeholder', async ({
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
          seed: 777,
          terrainId: 'forest',
          player: {
            factionId: 'poland',
            leaderId: 'pl_l1',
            hand: [
              { uid: 'h1', definitionId: 'pl_husaria', damage: 0, bonus: 0 },
              { uid: 'h2', definitionId: 'pl_szlachcic', damage: 0, bonus: 0 },
              { uid: 'h3', definitionId: 'hist_pl_zasadzka_las', damage: 0, bonus: 0 },
              { uid: 'h4', definitionId: 'pl_kozak', damage: 0, bonus: 0 },
              { uid: 'h5', definitionId: 'pl_tatarzy', damage: 0, bonus: 0 },
              { uid: 'h6', definitionId: 'hist_nt_dziala_szw', damage: 0, bonus: 0 },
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
              powder: 3,
              fireTokens: 2,
              gems: 2,
              activeOrder: 'natarcie',
              board: {
                close: [
                  { uid: 'p-c1', definitionId: 'pl_husaria', damage: 0, bonus: 1 },
                  { uid: 'p-c2', definitionId: 'pl_rycerz_ziemi', damage: 0, bonus: 0 },
                ],
                ranged: [
                  { uid: 'p-r1', definitionId: 'pl_tatarzy', damage: 0, bonus: 0 },
                ],
                siege: [
                  { uid: 'p-s1', definitionId: 'hist_nt_dziala_szw', damage: 0, bonus: 0, charges: 2 },
                ],
              },
              hiddenOrder: {
                uid: 'p-ord',
                definitionId: 'hist_pl_zasadzka_las',
                isBluff: false,
                counter: 1,
                durability: 3,
                maxDurability: 3,
                revealedToOpponent: false,
                sourceCard: { uid: 'p-ord', definitionId: 'hist_pl_zasadzka_las', damage: 0, bonus: 0 },
              },
            },
            ai: {
              ...base.sides.ai,
              powder: 0,
              fireTokens: 1,
              gems: 1,
              leaderUsed: true,
              board: {
                close: [
                  { uid: 'a-c1', definitionId: 'fr_halabardnik_kardynala', damage: 1, bonus: 0 },
                ],
                ranged: [
                  { uid: 'a-r1', definitionId: 'fr_muszkieter_krolewski', damage: 0, bonus: 0 },
                ],
                siege: [
                  { uid: 'a-s1', definitionId: 'fr_krolewska_kolubryna', damage: 0, bonus: 0 },
                ],
              },
              hiddenOrder: {
                uid: 'a-ord',
                definitionId: 'hist_fr_pajeczyna_richelieu',
                isBluff: false,
                counter: 1,
                durability: 2,
                maxDurability: 3,
                revealedToOpponent: false,
                sourceCard: { uid: 'a-ord', definitionId: 'hist_fr_pajeczyna_richelieu', damage: 0, bonus: 0 },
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

      // Wait for card images to settle before measurements/screenshots
      await page.waitForTimeout(250);

      // Scene 1 & 4 & 5: Full board (all 6 rows), order slot counter 1, HUD Powder 0 (enemy) & 3 (player)
      await maybeShot(page, `${viewport.label}-01-board-hud-order1.png`);

      // Zero horizontal overflow
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);

      const metrics = await page.evaluate(() => {
        const topHud = document.querySelector('.top-hud')!.getBoundingClientRect();
        const playerBar = document.querySelector('.player-bar')!.getBoundingClientRect();
        const centerStrip = document.querySelector('.center-strip')!.getBoundingClientRect();
        const handDock = document.querySelector('.hand-dock')!.getBoundingClientRect();
        const passBtn = document.querySelector('#passBtn')!.getBoundingClientRect();
        const leaderBtn = document.querySelector('.player-bar .hud-leader-portrait')!.getBoundingClientRect();
        const powderMeter = document.querySelector('#hudPowderPill')!.getBoundingClientRect();
        const powderSeg = document.querySelector('#hudPowderPill .powder-segment')!.getBoundingClientRect();
        const counterBadge = document.querySelector('.order-counter-badge')!.getBoundingClientRect();
        const sideNames = [...document.querySelectorAll<HTMLElement>('.side-name')].map((el) => ({
          text: el.textContent?.trim() ?? '',
          clipped: el.scrollWidth > el.clientWidth + 1,
        }));
        const laneHeights = [...document.querySelectorAll<HTMLElement>('.lane')].map(
          (el) => Math.round(el.getBoundingClientRect().height),
        );
        return {
          topHudH: topHud.height,
          playerBarH: playerBar.height,
          centerStripH: centerStrip.height,
          handDockH: handDock.height,
          passBtnW: passBtn.width,
          passBtnH: passBtn.height,
          leaderW: leaderBtn.width,
          leaderH: leaderBtn.height,
          leaderOverlapsPowder: leaderBtn.left < powderMeter.right - 1,
          powderSegW: powderSeg.width,
          powderSegH: powderSeg.height,
          counterInBounds: counterBadge.left >= 0 && counterBadge.right <= window.innerWidth,
          sideNames,
          laneHeights,
        };
      });

      expect(metrics.topHudH).toBeLessThanOrEqual(viewport.maxHudH);
      expect(metrics.playerBarH).toBeLessThanOrEqual(viewport.maxHudH);
      expect(metrics.centerStripH).toBeLessThanOrEqual(64.5);
      if (viewport.label === 'mobile') {
        expect(metrics.handDockH).toBeLessThanOrEqual(viewport.height * 0.22 + 1);
      }
      expect(metrics.passBtnW).toBeGreaterThanOrEqual(64);
      expect(metrics.passBtnH).toBeGreaterThanOrEqual(44);
      expect(metrics.leaderW).toBeGreaterThanOrEqual(40);
      expect(metrics.leaderH).toBeGreaterThanOrEqual(40);
      expect(metrics.leaderOverlapsPowder).toBe(false);
      expect(metrics.powderSegW).toBeGreaterThanOrEqual(18);
      expect(metrics.powderSegH).toBeGreaterThanOrEqual(22);
      expect(metrics.counterInBounds).toBe(true);
      for (const name of metrics.sideNames) {
        expect(name.clipped).toBe(false);
      }

      // Turn message & counter-1 warning visible and unclipped
      await expect(page.locator('.turn-status-bar .phase-label')).toHaveText('Twoja tura');
      await expect(page.locator('.order-counter-warning')).toHaveText(
        'Rozkaz aktywuje się po następnym ruchu przeciwnika',
      );

      // Scene 2 & 3: Open options panel / enlarged card overlay with waiting order
      await page.locator('[data-action="select-card"][data-card-uid="h1"]').click();
      await expect(page.locator('.card-inspect-overlay')).toBeVisible();
      await expect(page.locator('.bluff-disabled-reason')).toContainText(
        'Slot rozkazu jest już zajęty',
      );
      await maybeShot(page, `${viewport.label}-02-options-enlarged-card.png`);

      const afterOpen = await page.evaluate(() => {
        const laneHeights = [...document.querySelectorAll<HTMLElement>('.lane')].map(
          (el) => Math.round(el.getBoundingClientRect().height),
        );
        const overlay = document.querySelector('.card-inspect-overlay')!.getBoundingClientRect();
        const enemyHalf = document.querySelector('#enemyHalf')!.getBoundingClientRect();
        return {
          laneHeights,
          overlayCoversEnemy: overlay.top < enemyHalf.bottom - 1,
        };
      });
      expect(afterOpen.laneHeights).toEqual(metrics.laneHeights);
      expect(afterOpen.overlayCoversEnemy).toBe(false);

      // Tapping outside closes the enlarged card overlay
      await page.locator('#enemyHalf').click({ position: { x: 100, y: 20 } });
      await expect(page.locator('.card-inspect-overlay')).toHaveCount(0);

      // Scene 6: Placeholder without artwork shows card name & strength, no black box
      await page.evaluate(() => {
        document.querySelectorAll<HTMLImageElement>('.board-card img.card-art').forEach((img) => {
          img.dispatchEvent(new Event('error'));
        });
      });
      await maybeShot(page, `${viewport.label}-03-placeholder.png`);

      const placeholderVisible = await page.evaluate(() => {
        const card = document.querySelector('.board-card')!;
        const placeholder = card.querySelector<HTMLElement>('.card-art-placeholder')!;
        const str = card.querySelector<HTMLElement>('.card-str')!;
        const name = card.querySelector<HTMLElement>('.card-plate-name')!;
        return {
          placeholderHidden: placeholder.hidden,
          strText: str.textContent?.trim() ?? '',
          nameText: name.textContent?.trim() ?? '',
        };
      });
      expect(placeholderVisible.placeholderHidden).toBe(false);
      expect(placeholderVisible.strText.length).toBeGreaterThan(0);
      expect(placeholderVisible.nameText.length).toBeGreaterThan(0);
    });
  });
}
