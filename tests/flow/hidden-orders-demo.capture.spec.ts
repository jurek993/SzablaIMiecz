import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import type { BattleState } from '../../src/game/battle';

const OUT_DIR = 'assets/demos/hidden-orders';
mkdirSync(OUT_DIR, { recursive: true });

const VIEWPORTS = [
  { label: 'desktop', width: 1280, height: 900 },
  { label: 'mobile-390', width: 390, height: 844 },
] as const;

test('capture hidden order visuals on desktop 1280x900 and mobile 390x844', async ({
  page,
}) => {
  test.setTimeout(90_000);

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/');

    // 0. Gallery of all 6 new cards in full color on hand + empty Rozkaz slot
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

      let current = game.createBattleState({
        seed: 911,
        terrainId: 'forest',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [
            { uid: 'g-pl', definitionId: 'hist_pl_zasadzka_las', damage: 0, bonus: 0 },
            { uid: 'g-fr', definitionId: 'hist_fr_pajeczyna_richelieu', damage: 0, bonus: 0 },
            { uid: 'g-es', definitionId: 'hist_es_emboscada', damage: 0, bonus: 0 },
            { uid: 'g-os', definitionId: 'hist_os_rajd_akinci', damage: 0, bonus: 0 },
            { uid: 'g-nt', definitionId: 'hist_nt_falszywy_odwrot', damage: 0, bonus: 0 },
            { uid: 'g-rc', definitionId: 'hist_nt_zwiad_podsluch', damage: 0, bonus: 0 },
          ],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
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
    await page.waitForTimeout(200);
    await page.screenshot({
      path: `${OUT_DIR}/${vp.label}-00-all-6-cards-full-art.png`,
    });

    // 1. All 6 new cards in hand + face-down counter 2 (player) & counter 1 urgent (AI) + log without leak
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
            { uid: 'h-pl', definitionId: 'hist_pl_zasadzka_las', damage: 0, bonus: 0 },
            { uid: 'h-fr', definitionId: 'hist_fr_pajeczyna_richelieu', damage: 0, bonus: 0 },
            { uid: 'h-es', definitionId: 'hist_es_emboscada', damage: 0, bonus: 0 },
            { uid: 'h-os', definitionId: 'hist_os_rajd_akinci', damage: 0, bonus: 0 },
            { uid: 'h-nt', definitionId: 'hist_nt_falszywy_odwrot', damage: 0, bonus: 0 },
            { uid: 'h-rc', definitionId: 'hist_nt_zwiad_podsluch', damage: 0, bonus: 0 },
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
            powder: 2,
            board: {
              close: [{ uid: 'p-c1', definitionId: 'pl_husaria', damage: 0, bonus: 0 }],
              ranged: [],
              siege: [{ uid: 'p-gun', definitionId: 'hist_pl_dziala_koronne', damage: 0, bonus: 0, charges: 2 }],
            },
            hiddenOrder: {
              uid: 'p-ord-slot',
              definitionId: 'hist_pl_zasadzka_las',
              isBluff: false,
              counter: 2,
              durability: 3,
              maxDurability: 3,
              revealedToOpponent: false,
              sourceCard: { uid: 'p-ord-slot', definitionId: 'hist_pl_zasadzka_las', damage: 0, bonus: 0 },
            },
          },
          ai: {
            ...base.sides.ai,
            board: {
              close: [{ uid: 'ai-c1', definitionId: 'fr_dragon_gwardii', damage: 0, bonus: 0 }],
              ranged: [{ uid: 'ai-r1', definitionId: 'fr_muszkieter_krolewski', damage: 0, bonus: 0 }],
              siege: [],
            },
            hiddenOrder: {
              uid: 'ai-ord-slot',
              definitionId: 'hist_fr_pajeczyna_richelieu',
              isBluff: false,
              counter: 1,
              durability: 2,
              maxDurability: 3,
              revealedToOpponent: false,
              sourceCard: { uid: 'ai-ord-slot', definitionId: 'hist_fr_pajeczyna_richelieu', damage: 0, bonus: 0 },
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
      Reflect.set(window, '__demoState', () => current);
    });

    await page.waitForTimeout(250);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `Horizontal overflow on ${vp.label}`).toBeLessThanOrEqual(1);
    const html1 = await page.content();
    expect(html1).not.toContain('Pajęczyna Richelieugo — Wytrzymałość');
    await page.screenshot({
      path: `${OUT_DIR}/${vp.label}-01-all-6-cards-and-counters.png`,
    });

    // 2a. Owner view popover (click player's hidden order slot)
    await page.locator('.hidden-order-slot[data-side="player"]').click();
    await expect(page.locator('.hidden-order-inspect-popover.popover-player')).toBeVisible();
    await page.screenshot({
      path: `${OUT_DIR}/${vp.label}-02a-owner-inspect.png`,
    });

    // 2b. Opponent view popover (click AI's hidden order slot - no identity leak!)
    await page.locator('.hidden-order-slot[data-side="ai"]').click();
    await expect(page.locator('.hidden-order-inspect-popover.popover-ai')).toContainText(
      'Zakryty rozkaz, licznik 1, Wytrzymałość 2/3',
    );
    await page.screenshot({
      path: `${OUT_DIR}/${vp.label}-02b-opponent-inspect.png`,
    });
    // Close popover
    await page.locator('.hidden-order-slot[data-side="ai"]').click();

    // 3. Artillery aiming + shot at face-down order slot
    await page.locator('[data-action="fire-artillery"][data-card-uid="p-gun"]').click();
    await expect(page.locator('.order-target-preview')).toContainText('Wytrzymałość 2 → 0');
    await page.screenshot({
      path: `${OUT_DIR}/${vp.label}-03-artillery-aim-hidden-order.png`,
    });
    await page.locator('[data-action="choose-artillery-hidden-order"]').click();
    await page.waitForTimeout(220);
    await page.screenshot({
      path: `${OUT_DIR}/${vp.label}-04-artillery-shot-hidden-order.png`,
    });

    // 4. Activation frame with banner (Zasadzka w lesie activating)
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
        seed: 913,
        terrainId: 'forest',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [{ uid: 'p-h1', definitionId: 'pl_szlachcic', damage: 0, bonus: 0 }],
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
          },
          ai: {
            ...base.sides.ai,
            board: {
              close: [{ uid: 'ai-t1', definitionId: 'fr_dragon_gwardii', damage: 0, bonus: 0 }],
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
    await page.locator('[data-action="choose-hidden-order-unit"][data-card-uid="ai-t1"]').click();
    await page.waitForTimeout(180);
    await expect(page.locator('.order-activation-banner')).toBeVisible();
    await page.screenshot({
      path: `${OUT_DIR}/${vp.label}-05-activation-banner.png`,
    });

    // 5. Bluff returning to hand frame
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
        seed: 914,
        terrainId: 'plain',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [{ uid: 'p-h1', definitionId: 'pl_szlachcic', damage: 0, bonus: 0 }],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      let current: BattleState = {
        ...base,
        phase: 'AI_TURN',
        activePlayer: 'ai',
        sides: {
          ...base.sides,
          player: {
            ...base.sides.player,
            hiddenOrder: {
              uid: 'p-bluff-ret',
              definitionId: 'pl_husaria',
              isBluff: true,
              counter: 1,
              durability: 3,
              maxDurability: 3,
              revealedToOpponent: false,
              sourceCard: { uid: 'p-bluff-ret', definitionId: 'pl_husaria', damage: 0, bonus: 0 },
            },
          },
          ai: {
            ...base.sides.ai,
            hand: [{ uid: 'ai-play', definitionId: 'fr_halabardnik_kardynala', damage: 0, bonus: 0 }],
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
      const outcome = game.applyBattleAction(current, {
        type: 'PLAY_CARD',
        actor: 'ai',
        cardUid: 'ai-play',
        row: 'close',
      });
      current = outcome.state;
      ctrl.applyOutcome(outcome);
    });
    await page.waitForTimeout(160);
    await expect(page.locator('.order-activation-banner')).toContainText('Pusty rozkaz');
    await page.screenshot({
      path: `${OUT_DIR}/${vp.label}-06-bluff-returning.png`,
    });

    // 6. Zwiad i podsłuch revealing enemy real order with eye icon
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
        seed: 915,
        terrainId: 'plain',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [{ uid: 'p-recon', definitionId: 'hist_nt_zwiad_podsluch', damage: 0, bonus: 0 }],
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
              uid: 'ai-real-ord',
              definitionId: 'hist_fr_pajeczyna_richelieu',
              isBluff: false,
              counter: 2,
              durability: 3,
              maxDurability: 3,
              revealedToOpponent: false,
              sourceCard: { uid: 'ai-real-ord', definitionId: 'hist_fr_pajeczyna_richelieu', damage: 0, bonus: 0 },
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
    await page.locator('[data-action="select-card"][data-card-uid="p-recon"]').click();
    await page.locator('[data-action="play-selected"]').click();
    await page.waitForTimeout(160);
    await expect(page.locator('.order-revealed-name')).toContainText('Pajęczyna Richelieugo');
    await page.screenshot({
      path: `${OUT_DIR}/${vp.label}-07-recon-reveal.png`,
    });
  }
});
