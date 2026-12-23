import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const OUT_DIR = join(process.cwd(), 'test-results', 'playtest-fixes');

type ScenarioName =
  | 'ksiadz-salwa'
  | 'armaty-fort'
  | 'recon-verdict'
  | 'auto-round-end';

async function mountScenario(page: Page, scenario: ScenarioName): Promise<void> {
  await page.goto('/');
  await page.evaluate(async (name) => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [{ applyBattleAction, createBattleState }, { mountBattleScreen }] =
      await Promise.all([
        loadModule<typeof import('../../src/game/battle')>(
          `${window.location.origin}/src/game/battle.ts`,
        ),
        loadModule<typeof import('../../src/ui/battle-screen')>(
          `${window.location.origin}/src/ui/battle-screen.ts`,
        ),
      ]);

    const inst = (uid: string, definitionId: string, charges?: number) => ({
      uid,
      definitionId,
      damage: 0,
      bonus: 0,
      ...(charges !== undefined ? { charges } : {}),
    });

    let state = createBattleState({
      seed: 202607,
      terrainId: 'plain',
      recon: name === 'recon-verdict',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand:
          name === 'ksiadz-salwa'
            ? [inst('p-ksiadz', 'pl_ksiadz')]
            : name === 'armaty-fort'
              ? [inst('p-armaty', 'pl_armaty_rzeczypospolitej')]
              : name === 'recon-verdict'
                ? [inst('p-bid', 'pl_husaria'), inst('p-keep', 'pl_szlachcic')]
                : [inst('p-card', 'pl_szlachcic')],
        deck: [inst('p-draw', 'pl_kozak')],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand:
          name === 'recon-verdict'
            ? [
                inst('ai-bid', 'fr_muszkieter_krolewski'),
                inst('ai-keep', 'fr_halabardnik_kardynala'),
              ]
            : [inst('ai-card', 'fr_halabardnik_kardynala')],
        deck: [inst('ai-draw', 'fr_muszkieter_krolewski')],
      },
    });

    if (name === 'ksiadz-salwa') {
      state = {
        ...state,
        round: 2,
        sides: {
          ...state.sides,
          player: {
            ...state.sides.player,
            activeOrder: 'salwa',
            orderTriggered: false,
            grave: [inst('p-husaria', 'pl_husaria')],
          },
          ai: {
            ...state.sides.ai,
            board: {
              ...state.sides.ai.board,
              close: [
                inst('e-1', 'fr_halabardnik_kardynala'),
                inst('e-2', 'fr_muszkieter_krolewski'),
              ],
            },
          },
        },
      };
    } else if (name === 'armaty-fort') {
      state = {
        ...state,
        sides: {
          ...state.sides,
          player: {
            ...state.sides.player,
            powder: 2,
            board: {
              ...state.sides.player.board,
              siege: [inst('p-dziala', 'hist_pl_dziala_koronne', 2)],
            },
          },
          ai: {
            ...state.sides.ai,
            fortification: {
              uid: 'ai-fort',
              definitionId: 'hist_fr_linie_vaubana',
              defense: 4,
              maxDefense: 4,
              playedRound: 1,
            },
            board: {
              ...state.sides.ai.board,
              close: [
                inst('e-1', 'fr_halabardnik_kardynala'),
                inst('e-2', 'fr_muszkieter_krolewski'),
              ],
            },
          },
        },
      };
    } else if (name === 'auto-round-end') {
      state = {
        ...state,
        sides: {
          ...state.sides,
          player: {
            ...state.sides.player,
            board: {
              ...state.sides.player.board,
              close: [inst('p-board', 'pl_husaria')],
            },
          },
          ai: {
            ...state.sides.ai,
            passed: true,
            board: {
              ...state.sides.ai.board,
              close: [inst('ai-board', 'fr_halabardnik_kardynala')],
            },
          },
        },
      };
    }

    const app = document.querySelector<HTMLElement>('#app')!;
    mountBattleScreen(app, state, (action) => {
      if (action.type === 'SUBMIT_RECON' && action.actor === 'player') {
        const first = applyBattleAction(state, action);
        const second = applyBattleAction(first.state, {
          type: 'SUBMIT_RECON',
          actor: 'ai',
          cardUid: 'ai-bid',
        });
        state = second.state;
        return { state, events: [...first.events, ...second.events] };
      }
      const res = applyBattleAction(state, action);
      state = res.state;
      return res;
    });
  }, scenario);
}

test('verifies playtest fixes and captures desktop + 390px screenshots', async ({
  page,
}) => {
  mkdirSync(OUT_DIR, { recursive: true });

  const viewports = [
    { label: 'desktop', width: 1280, height: 800 },
    { label: 'mobile-390', width: 390, height: 844 },
  ] as const;

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });

    // 1. Ksiądz przy Salwie on graveyard screen -> resurrect Husaria without English error
    await mountScenario(page, 'ksiadz-salwa');
    await page.locator('#playerHand [data-card-uid="p-ksiadz"]').click();
    await expect(page.locator('.medic-grave-overlay')).toBeVisible();
    await expect(page.locator('.medic-grave-panel')).toContainText('Husaria');
    await page.waitForTimeout(220);
    await page.screenshot({
      path: join(OUT_DIR, `01-ksiadz-salwa-graveyard-${vp.label}.png`),
    });

    // Click Husaria -> transitions to Salwa target choice with zero error, then confirms & resurrects
    await page.locator('[data-action="choose-medic-revive"][data-card-uid="p-husaria"]').click();
    await expect(page.locator('.ui-error')).toBeHidden();
    await expect(page.locator('.targeting-bar')).toContainText('Salwa');
    await page.locator('.board-target-legal[data-card-uid="e-1"]').click();
    await page.locator('[data-action="confirm-board-target"]').click();
    await expect(page.locator('#cards-player-close [data-card-uid="p-husaria"]')).toBeVisible();

    // 2. Armaty Rzeczypospolitej targeting przy wrogim Umocnieniu with preview, non-canceling fort slot click, confirm & cancel
    await mountScenario(page, 'armaty-fort');
    await page.locator('#playerHand [data-card-uid="p-armaty"]').click();
    await expect(page.locator('.targeting-bar')).toContainText('mur przechwytuje');
    // Clicking fortification slot must NOT cancel targeting
    await page.locator('.fortification-slot[data-side="ai"]').click();
    await expect(page.locator('.targeting-bar')).toBeVisible();
    // Click highlighted enemy unit -> preview popover with interception + Potwierdź
    await page.locator('.board-target-legal[data-card-uid="e-1"]').click();
    await expect(page.locator('.target-preview-popover')).toBeVisible();
    await expect(page.locator('.target-preview-popover')).toContainText('Linie Vaubana');
    await expect(page.locator('[data-action="confirm-board-target"]')).toBeVisible();
    await page.waitForTimeout(180);
    await page.screenshot({
      path: join(OUT_DIR, `02-armaty-umocnienie-preview-${vp.label}.png`),
    });

    // Cancel returns card to hand
    await page.locator('[data-action="cancel-board-target"]').click();
    await expect(page.locator('#playerHand [data-card-uid="p-armaty"]')).toBeVisible();

    // 3. Rekonesans screen with verdict
    await mountScenario(page, 'recon-verdict');
    await page.locator('#playerHand [data-card-uid="p-bid"]').click();
    await page.locator('[data-action="confirm-recon"]').click();
    await expect(page.locator('.recon-verdict')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(750);
    await page.screenshot({
      path: join(OUT_DIR, `03-recon-verdict-${vp.label}.png`),
    });

    // 4. Round end after two passes without resolution button
    await mountScenario(page, 'auto-round-end');
    await page.locator('#passBtn').click();
    await expect(page.locator('[data-action="end-round"]')).toHaveCount(0);
    await expect(page.locator('.round-center-banner')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(220);
    await page.screenshot({
      path: join(OUT_DIR, `04-round-end-auto-${vp.label}.png`),
    });
    // Automatically advances to Round 2 without any click
    await expect(page.locator('#roundBadge')).toHaveText('Runda 2', {
      timeout: 5000,
    });

    // Mobile 390px horizontal overflow check
    if (vp.width === 390) {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }
  }
});
