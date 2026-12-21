import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { BattleState } from '../../src/game/battle';

const OUT_DIR = 'assets/demos/fortification';

async function mountState(page: Page, stateSetup: string): Promise<void> {
  await page.evaluate(async (setupCode) => {
    const loadModule = new Function('path', 'return import(path)') as <T>(path: string) => Promise<T>;
    const game = await loadModule<typeof import('../../src/game/battle')>('/src/game/battle.ts');
    const { mountBattleScreen } = await loadModule<typeof import('../../src/ui/battle-screen')>('/src/ui/battle-screen.ts');
    const buildState = new Function('game', setupCode) as (g: typeof game) => BattleState;
    let current = buildState(game);
    const root = document.querySelector<HTMLElement>('#app')!;
    root.replaceChildren();
    mountBattleScreen(root, current, (action) => {
      const result = game.applyBattleAction(current, action);
      current = result.state;
      return result;
    });
  }, stateSetup);
  await page.waitForTimeout(150);
}

async function assertLayoutClean(page: Page, isMobile: boolean): Promise<void> {
  const metrics = await page.evaluate(() => {
    const htmlOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
    const screen = document.querySelector<HTMLElement>('#gameScreen');
    const screenOverflow = screen ? screen.scrollWidth > screen.clientWidth + 1 : false;
    const slots = [...document.querySelectorAll<HTMLElement>('.fortification-slot')];
    const maxSlotHeight = Math.max(0, ...slots.map((el) => el.getBoundingClientRect().height));
    const imgs = [...document.querySelectorAll<HTMLImageElement>('img')].filter((img) => !img.hidden);
    const brokenImgs = imgs.filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.src);
    const targetBar = document.querySelector<HTMLElement>('.artillery-target-bar');
    const enemySlot = document.querySelector<HTMLElement>('.fortification-slot[data-side="ai"]');
    let bannerOverlapsSlot = false;
    if (targetBar && enemySlot) {
      const a = targetBar.getBoundingClientRect();
      const b = enemySlot.getBoundingClientRect();
      bannerOverlapsSlot = !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
    }
    return { htmlOverflow, screenOverflow, maxSlotHeight, brokenImgs, bannerOverlapsSlot };
  });
  expect(metrics.htmlOverflow).toBe(false);
  expect(metrics.screenOverflow).toBe(false);
  expect(metrics.brokenImgs).toEqual([]);
  expect(metrics.bannerOverlapsSlot).toBe(false);
  if (isMobile) {
    expect(metrics.maxSlotHeight).toBeLessThanOrEqual(64);
  }
}

test('capture fortification desktop and mobile verification screenshots', async ({ page }) => {
  test.setTimeout(90_000);
  await mkdir(OUT_DIR, { recursive: true });
  await page.goto('/');

  for (const vp of [
    { label: 'desktop', width: 1280, height: 900, mobile: false },
    { label: 'mobile-390', width: 390, height: 844, mobile: true },
  ] as const) {
    await page.setViewportSize({ width: vp.width, height: vp.height });

    // 1. Empty slot + all 5 fortification cards in hand
    await mountState(
      page,
      `
      const base = game.createBattleState({
        seed: 401, terrainId: 'plain',
        player: {
          factionId: 'poland', leaderId: 'pl_l1',
          hand: [
            { uid: 'f1', definitionId: 'hist_pl_jasna_gora', damage: 0, bonus: 0 },
            { uid: 'f2', definitionId: 'hist_fr_linie_vaubana', damage: 0, bonus: 0 },
            { uid: 'f3', definitionId: 'hist_es_tercio_szyk', damage: 0, bonus: 0 },
            { uid: 'f4', definitionId: 'hist_os_tabor_janczarski', damage: 0, bonus: 0 },
            { uid: 'f5', definitionId: 'hist_nt_tabor_wojenny', damage: 0, bonus: 0 },
          ],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      return base;
      `,
    );
    await assertLayoutClean(page, vp.mobile);
    await page.screenshot({ path: `${OUT_DIR}/${vp.label}-01-empty-and-5-cards.png` });

    // 2. Fortification after play with dome
    await mountState(
      page,
      `
      const base = game.createBattleState({
        seed: 402, terrainId: 'plain',
        player: {
          factionId: 'poland', leaderId: 'pl_l1',
          hand: [
            { uid: 'f2', definitionId: 'hist_nt_tabor_wojenny', damage: 0, bonus: 0 },
            { uid: 'u1', definitionId: 'pl_husaria', damage: 0, bonus: 0 },
          ],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      return {
        ...base,
        sides: {
          ...base.sides,
          player: {
            ...base.sides.player,
            powder: 2,
            fortification: { uid: 'p-fort', definitionId: 'hist_pl_jasna_gora', defense: 6, maxDefense: 6, playedRound: 1 },
            board: {
              close: [{ uid: 'p-c1', definitionId: 'pl_szlachcic', damage: 0, bonus: 0 }],
              ranged: [],
              siege: [{ uid: 'p-gun', definitionId: 'hist_pl_dziala_koronne', damage: 0, bonus: 0, charges: 2 }],
            },
          },
          ai: {
            ...base.sides.ai,
            fortification: { uid: 'ai-fort', definitionId: 'hist_fr_linie_vaubana', defense: 4, maxDefense: 4, playedRound: 1 },
            board: {
              close: [{ uid: 'ai-c1', definitionId: 'fr_dartagnan', damage: 0, bonus: 0 }],
              ranged: [{ uid: 'ai-r1', definitionId: 'fr_muszkieter_krolewski', damage: 0, bonus: 0 }],
              siege: [],
            },
          },
        },
      };
      `,
    );
    await assertLayoutClean(page, vp.mobile);
    await page.screenshot({ path: `${OUT_DIR}/${vp.label}-02-played-with-dome.png` });

    // 3. Aiming artillery at unit behind wall (highlighted dome + red pulsing slot)
    await page.locator('[data-action="fire-artillery"]').click();
    await page.waitForTimeout(150);
    await expect(page.locator('#enemyHalf.fortification-intercept-aim')).toBeVisible();
    await expect(page.locator('.fortification-true-target')).toBeVisible();
    await assertLayoutClean(page, vp.mobile);
    await page.screenshot({ path: `${OUT_DIR}/${vp.label}-03-aiming-behind-wall.png` });

    // 4. Projectile interception mid-flight / impact frame
    await page.locator('[data-action="choose-artillery-target"]').first().click();
    await page.waitForTimeout(220);
    await page.screenshot({ path: `${OUT_DIR}/${vp.label}-04-intercept-frame.png` });
    await page.waitForTimeout(550);

    // 5. Slot at Defense 1 (critical fire & dark smoke overlay)
    await mountState(
      page,
      `
      const base = game.createBattleState({
        seed: 403, terrainId: 'plain',
        player: { factionId: 'ottoman', leaderId: 'os_l1' },
        ai: { factionId: 'spain', leaderId: 'es_l1' },
      });
      return {
        ...base,
        sides: {
          ...base.sides,
          player: {
            ...base.sides.player,
            fortification: { uid: 'p-fort', definitionId: 'hist_os_tabor_janczarski', defense: 1, maxDefense: 5, playedRound: 1 },
            board: { close: [{ uid: 'p-c1', definitionId: 'os_janczar', damage: 0, bonus: 0 }], ranged: [], siege: [] },
          },
          ai: {
            ...base.sides.ai,
            fortification: { uid: 'ai-fort', definitionId: 'hist_es_tercio_szyk', defense: 2, maxDefense: 5, playedRound: 1 },
            board: { close: [{ uid: 'ai-c1', definitionId: 'es_pikinier_tercio', damage: 0, bonus: 0 }], ranged: [], siege: [] },
          },
        },
      };
      `,
    );
    await assertLayoutClean(page, vp.mobile);
    await page.screenshot({ path: `${OUT_DIR}/${vp.label}-05-defense-1-critical.png` });

    // 6. Destroyed slot (grayed out art, cracked segments, "Zniszczone")
    await mountState(
      page,
      `
      const base = game.createBattleState({
        seed: 404, terrainId: 'plain',
        player: {
          factionId: 'poland', leaderId: 'pl_l1',
          hand: [{ uid: 'f2', definitionId: 'hist_nt_tabor_wojenny', damage: 0, bonus: 0 }],
        },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      return {
        ...base,
        sides: {
          ...base.sides,
          player: {
            ...base.sides.player,
            fortification: null,
            fortificationDestroyed: true,
            grave: [{ uid: 'p-fort', definitionId: 'hist_pl_jasna_gora', damage: 0, bonus: 0 }],
          },
          ai: {
            ...base.sides.ai,
            fortification: null,
            fortificationDestroyed: true,
            grave: [{ uid: 'ai-fort', definitionId: 'hist_fr_linie_vaubana', damage: 0, bonus: 0 }],
          },
        },
      };
      `,
    );
    await assertLayoutClean(page, vp.mobile);
    await page.screenshot({ path: `${OUT_DIR}/${vp.label}-06-destroyed-slot.png` });
  }
});
