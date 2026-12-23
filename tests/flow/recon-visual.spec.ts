import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = join(
  process.cwd(),
  'test-results',
  'recon-screenshots',
);

async function mountReconScenario(
  page: Page,
  scenario: 'strength' | 'type-tie' | 'coin-tie' | 'round2-banner',
): Promise<void> {
  await page.evaluate(async (mode) => {
    const loadModule = <T>(url: string): Promise<T> =>
      import(/* @vite-ignore */ url) as Promise<T>;
    const [
      { createBattleState },
      { BattleSession },
      { mountBattleScreen },
      { CARD_DEFINITIONS },
    ] = await Promise.all([
      loadModule<typeof import('../../src/game/battle')>(
        `${window.location.origin}/src/game/battle.ts`,
      ),
      loadModule<typeof import('../../src/game/battle-session')>(
        `${window.location.origin}/src/game/battle-session.ts`,
      ),
      loadModule<typeof import('../../src/ui/battle-screen')>(
        `${window.location.origin}/src/ui/battle-screen.ts`,
      ),
      loadModule<typeof import('../../src/content/cards')>(
        `${window.location.origin}/src/content/cards.ts`,
      ),
    ]);

    const close6 = CARD_DEFINITIONS.find(
      (c) => c.row === 'close' && !c.special && !c.hero && c.str === 6,
    )!;
    const close5 = CARD_DEFINITIONS.find(
      (c) => c.row === 'close' && !c.special && !c.hero && c.str === 5,
    )!;
    const ranged5 = CARD_DEFINITIONS.find(
      (c) => c.row === 'ranged' && !c.special && !c.hero && c.str === 5,
    )!;
    const weak3 = CARD_DEFINITIONS.find(
      (c) => c.row === 'ranged' && !c.special && !c.hero && c.str <= 4,
    )!;

    const pHand =
      mode === 'strength'
        ? [
            { uid: 'p-1', definitionId: close6.id, damage: 0, bonus: 0 },
            { uid: 'p-2', definitionId: ranged5.id, damage: 0, bonus: 0 },
            { uid: 'p-3', definitionId: weak3.id, damage: 0, bonus: 0 },
          ]
        : [
            { uid: 'p-1', definitionId: close5.id, damage: 0, bonus: 0 },
            { uid: 'p-2', definitionId: close6.id, damage: 0, bonus: 0 },
            { uid: 'p-3', definitionId: weak3.id, damage: 0, bonus: 0 },
          ];
    const aiBidCard =
      mode === 'strength'
        ? { uid: 'a-1', definitionId: weak3.id, damage: 0, bonus: 0 }
        : mode === 'type-tie'
          ? { uid: 'a-1', definitionId: ranged5.id, damage: 0, bonus: 0 }
          : { uid: 'a-1', definitionId: close5.id, damage: 0, bonus: 0 };

    const raw = createBattleState({
      seed: 2026,
      terrainId: 'plain',
      recon: mode !== 'round2-banner',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: pHand,
        deck: [{ uid: 'p-d1', definitionId: close6.id, damage: 0, bonus: 0 }],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [
          aiBidCard,
          { uid: 'a-2', definitionId: close6.id, damage: 0, bonus: 0 },
        ],
        deck: [{ uid: 'a-d1', definitionId: close5.id, damage: 0, bonus: 0 }],
      },
    });

    let initialState = raw;
    if (mode === 'round2-banner') {
      // Put AI ahead on board and end round 1 so clicking "Następna runda" triggers Round 2 banner
      initialState = {
        ...raw,
        phase: 'ROUND_END',
        activePlayer: null,
        roundResult: { round: 1, scores: { player: 4, ai: 9 }, winner: 'ai' },
        sides: {
          ...raw.sides,
          player: { ...raw.sides.player, gems: 1 },
        },
      };
    }

    const prevController = Reflect.get(window, '__reconTestController') as
      | { destroy(): void }
      | undefined;
    prevController?.destroy();
    const session = new BattleSession(initialState);
    const root = document.querySelector<HTMLElement>('#app')!;
    const controller = mountBattleScreen(
      root,
      session.getView('player'),
      (action) => {
        if (action.type === 'SUBMIT_RECON' && action.actor === 'player') {
          return session.resolveRecon(action.cardUid, () => 'a-1');
        }
        return session.dispatch(action);
      },
      undefined,
      'Powrót do Menu Głównego',
      'poland',
    );
    Reflect.set(window, '__reconTestController', controller);
  }, scenario);
}

test('captures desktop and 390px mobile Recon visual verification screenshots including mid-animation frames', async ({
  page,
}) => {
  mkdirSync(SCREENSHOT_DIR, { recursive: true });

  // --- DESKTOP 1280x800 ---
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  // 1. Selection screen + both cards face-down + mid-flip + comparison & verdict (type tie)
  await mountReconScenario(page, 'type-tie');
  const recon = page.locator('[aria-label="Rekonesans"]');
  await expect(recon).toBeVisible();
  await expect(recon).toContainText('Rekonesans');
  await expect(recon).toContainText('Podjazd');
  await expect(recon).toContainText('Avant-garde');
  await expect(recon).toContainText(
    'Wybierz kartę. Wyższa siła zaczyna bitwę (remis: typ Wręcz > Dystans > Oblężenie > specjalna; obie karty trafią na cmentarz). Remis siły i typu: rzut monetą i obie karty wracają na rękę.',
  );
  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'desktop-01-select-card.png'),
  });

  // Select card from hand -> both cards face-down
  await page.locator('#playerHand [data-card-uid="p-1"]').click();
  await expect(recon.locator('[data-action="confirm-recon"]')).toBeEnabled();
  await expect(recon.locator('[data-action="cancel-recon-card"]')).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'desktop-02-both-facedown.png'),
  });

  // Click Wyślij rekonesans -> capture mid-flip (~220ms) and settled comparison + verdict
  await recon.locator('[data-action="confirm-recon"]').click();
  await page.waitForTimeout(220);
  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'desktop-03-mid-flip.png'),
  });

  await page.waitForTimeout(550);
  await expect(recon).toContainText('Remis siły. Rozstrzyga typ:');
  await expect(recon).toContainText('Zaczynasz bitwę');
  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'desktop-04-type-comparison-verdict.png'),
  });

  // 2. Coin tie -> capture spinning coin + verdict
  await mountReconScenario(page, 'coin-tie');
  await page.locator('#playerHand [data-card-uid="p-1"]').click();
  await recon.locator('[data-action="confirm-recon"]').click();
  await page.waitForTimeout(820); // mid coin spin (500ms flip + ~320ms into 900ms spin)
  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'desktop-05-coin-spinning.png'),
  });
  await page.waitForTimeout(750);
  await expect(recon).toContainText(
    'Remis siły i typu. Moneta decyduje. Karty wracają na rękę.',
  );
  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'desktop-06-coin-verdict.png'),
  });

  // 3. Round 2 banner with previous round winner
  await mountReconScenario(page, 'round2-banner');
  await page.locator('[data-action="start-next-round"]').click();
  const roundBanner = page.locator('.round-start-banner');
  await expect(roundBanner).toBeVisible();
  await expect(roundBanner).toContainText(
    'Runda 2. Zaczyna przeciwnik, zwycięzca poprzedniej rundy',
  );
  await page.waitForTimeout(260);
  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'desktop-07-round2-banner.png'),
  });

  // --- MOBILE 390x844 ---
  await page.setViewportSize({ width: 390, height: 844 });
  await mountReconScenario(page, 'type-tie');
  await expect(recon).toBeVisible();
  await page.waitForTimeout(280);

  // Check no horizontal overflow & touch target >= 44px
  const mobileOverflow = await recon.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  }));
  expect(mobileOverflow.scrollWidth).toBeLessThanOrEqual(
    mobileOverflow.clientWidth + 1,
  );
  const confirmBox = await recon
    .locator('[data-action="confirm-recon"]')
    .boundingBox();
  expect(confirmBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'mobile-390-01-select-card.png'),
  });

  await page.locator('#playerHand [data-card-uid="p-1"]').click();
  await page.waitForTimeout(450);
  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'mobile-390-02-both-facedown.png'),
  });

  await recon.locator('[data-action="confirm-recon"]').click();
  await page.waitForTimeout(780);
  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'mobile-390-03-comparison-verdict.png'),
  });

  // Mobile coin tie
  await mountReconScenario(page, 'coin-tie');
  await page.locator('#playerHand [data-card-uid="p-1"]').click();
  await recon.locator('[data-action="confirm-recon"]').click();
  await page.waitForTimeout(820);
  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'mobile-390-04-coin-spinning.png'),
  });

  // Mobile Round 2 banner
  await mountReconScenario(page, 'round2-banner');
  await page.locator('[data-action="start-next-round"]').click();
  await expect(page.locator('.round-start-banner')).toBeVisible();
  await page.waitForTimeout(260);
  await page.screenshot({
    path: join(SCREENSHOT_DIR, 'mobile-390-05-round2-banner.png'),
  });
});
