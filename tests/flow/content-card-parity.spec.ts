import { expect, test } from '@playwright/test';
import { CARD_DEFINITIONS } from '../../src/content/cards';

declare global {
  interface Window {
    CardRegistry: { all: () => unknown[] };
  }
}

test('card definitions preserve the legacy runtime data', async ({ page }) => {
  await page.goto('/legacy/game-reference.html');

  const legacyCards = await page.evaluate(() => {
    return window.CardRegistry.all();
  });

  expect(CARD_DEFINITIONS).toHaveLength(94);
  expect([...CARD_DEFINITIONS].sort((a, b) => a.id.localeCompare(b.id))).toEqual(
    [...legacyCards].sort((a, b) => {
      const cardA = a as { id: string };
      const cardB = b as { id: string };
      return cardA.id.localeCompare(cardB.id);
    }),
  );
});
