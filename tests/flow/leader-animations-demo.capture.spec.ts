import { expect, test } from '@playwright/test';
import type { BattleState } from '../../src/game/battle';

const OUT_DIR = '/Users/jurkov/.gemini/antigravity/brain/f4720f6c-47a5-49f0-b9c2-ab9b2b70b40e';

const SCENARIOS = [
  {
    slug: '01-pl_l1-sobieski',
    factionId: 'poland',
    leaderId: 'pl_l1',
    enemyFactionId: 'ottoman',
    enemyLeaderId: 'os_l1',
    weather: { frost: false, fog: false, rain: false },
    snapshotDelayMs: 220,
  },
  {
    slug: '02-pl_l2-czarniecki',
    factionId: 'poland',
    leaderId: 'pl_l2',
    enemyFactionId: 'spain',
    enemyLeaderId: 'es_l1',
    weather: { frost: true, fog: true, rain: false },
    snapshotDelayMs: 150,
  },
  {
    slug: '03-fr_l1-richelieu',
    factionId: 'france',
    leaderId: 'fr_l1',
    enemyFactionId: 'spain',
    enemyLeaderId: 'es_l1',
    weather: { frost: false, fog: false, rain: false },
    snapshotDelayMs: 250,
  },
  {
    slug: '04-es_l2-alba',
    factionId: 'spain',
    leaderId: 'es_l2',
    enemyFactionId: 'poland',
    enemyLeaderId: 'pl_l1',
    weather: { frost: false, fog: false, rain: false },
    snapshotDelayMs: 260,
  },
  {
    slug: '05-os_l2-kara-mustafa',
    factionId: 'ottoman',
    leaderId: 'os_l2',
    enemyFactionId: 'poland',
    enemyLeaderId: 'pl_l1',
    weather: { frost: false, fog: false, rain: true },
    snapshotDelayMs: 280,
  },
] as const;

const VIEWPORTS = [
  { label: 'desktop', width: 1280, height: 900 },
  { label: 'mobile', width: 390, height: 844 },
] as const;

test('capture 5 distinct commander ability animations on desktop 1280x900 and mobile 390x844', async ({
  page,
}) => {
  test.setTimeout(90_000);

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/');

    for (const scenario of SCENARIOS) {
      await page.evaluate(async (cfg) => {
        const loadModule = new Function('path', 'return import(path)') as <T>(
          path: string,
        ) => Promise<T>;
        const game = await loadModule<typeof import('../../src/game/battle')>(
          '/src/game/battle.ts',
        );
        const { CARD_DEFINITIONS } = await loadModule<
          typeof import('../../src/content/cards')
        >('/src/content/cards.ts');
        const { mountBattleScreen } = await loadModule<
          typeof import('../../src/ui/battle-screen')
        >('/src/ui/battle-screen.ts');

        const pickUnit = (faction: string, row: 'close' | 'ranged' | 'siege', index = 0) => {
          const matches = CARD_DEFINITIONS.filter(
            (c) =>
              c.faction === faction &&
              c.row === row &&
              !c.hero &&
              !c.special &&
              !c.traitor &&
              !c.fortification &&
              c.str >= 4,
          );
          const fallback = CARD_DEFINITIONS.filter(
            (c) =>
              c.row === row &&
              !c.hero &&
              !c.special &&
              !c.traitor &&
              !c.fortification &&
              c.str >= 4,
          );
          return (matches[index] ?? matches[0] ?? fallback[index] ?? fallback[0])!;
        };

        const pClose1 = pickUnit(cfg.factionId, 'close', 0);
        const pClose2 = pickUnit(cfg.factionId, 'close', 1);
        const pRanged = pickUnit(cfg.factionId, 'ranged', 0);
        const pSiege = pickUnit(cfg.factionId, 'siege', 0);
        const eClose = pickUnit(cfg.enemyFactionId, 'close', 0);
        const eRanged = pickUnit(cfg.enemyFactionId, 'ranged', 0);
        const eSiege = pickUnit(cfg.enemyFactionId, 'siege', 0);

        const base = game.createBattleState({
          seed: 912,
          terrainId: 'plain',
          player: {
            factionId: cfg.factionId,
            leaderId: cfg.leaderId,
            hand: [
              { uid: 'h-1', definitionId: pClose1.id, damage: 0, bonus: 0 },
              { uid: 'h-2', definitionId: pRanged.id, damage: 0, bonus: 0 },
              { uid: 'h-3', definitionId: pSiege.id, damage: 0, bonus: 0 },
            ],
            deck: [
              { uid: 'd-1', definitionId: pClose2.id, damage: 0, bonus: 0 },
            ],
          },
          ai: {
            factionId: cfg.enemyFactionId,
            leaderId: cfg.enemyLeaderId,
          },
        });

        let current: BattleState = {
          ...base,
          weather: { ...cfg.weather },
          sides: {
            ...base.sides,
            player: {
              ...base.sides.player,
              board: {
                close: [
                  { uid: 'pc-1', definitionId: pClose1.id, damage: 0, bonus: 0 },
                  { uid: 'pc-2', definitionId: pClose2.id, damage: 0, bonus: 0 },
                ],
                ranged: [
                  { uid: 'pr-1', definitionId: pRanged.id, damage: 0, bonus: 0 },
                ],
                siege: [
                  { uid: 'ps-1', definitionId: pSiege.id, damage: 0, bonus: 0 },
                ],
              },
            },
            ai: {
              ...base.sides.ai,
              board: {
                close: [
                  { uid: 'ec-1', definitionId: eClose.id, damage: 0, bonus: 0 },
                ],
                ranged: [
                  { uid: 'er-1', definitionId: eRanged.id, damage: 0, bonus: 0 },
                ],
                siege: [
                  { uid: 'es-1', definitionId: eSiege.id, damage: 0, bonus: 0 },
                ],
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
      }, scenario);

      await page.locator('[data-action="use-leader"]').click();
      await page.locator('[data-action="confirm-selection"]').click();
      await page.waitForTimeout(scenario.snapshotDelayMs);

      await expect(page.locator('.leader-banner')).toBeVisible();
      const metrics = await page.evaluate(() => {
        const docEl = document.documentElement;
        const app = document.querySelector<HTMLElement>('#app')!;
        const banner = document.querySelector<HTMLElement>('.leader-banner')!;
        const hand = document.querySelector<HTMLElement>('#playerHand')!;
        const bRect = banner.getBoundingClientRect();
        const hRect = hand.getBoundingClientRect();
        return {
          docOverflow: docEl.scrollWidth > docEl.clientWidth,
          appOverflow: app.scrollWidth > app.clientWidth,
          overlapsHand: bRect.bottom > hRect.top,
        };
      });
      expect(metrics.docOverflow).toBe(false);
      expect(metrics.appOverflow).toBe(false);
      expect(metrics.overlapsHand).toBe(false);

      await page.screenshot({
        path: `${OUT_DIR}/leader-${scenario.slug}-${vp.label}.png`,
      });

      // Wait until > 1s total has elapsed and verify clean DOM removal
      await page.waitForTimeout(1000 - scenario.snapshotDelayMs + 40);
      await expect(page.locator('.leader-banner')).toHaveCount(0);
      await expect(page.locator('.leader-fx-layer')).toHaveCount(0);
    }
  }
});
