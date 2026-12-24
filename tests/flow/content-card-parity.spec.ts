import { expect, test } from '@playwright/test';
import { CARD_DEFINITIONS } from '../../src/content/cards';

declare global {
  interface Window { CardRegistry: { all: () => unknown[] }; }
}

test('new artillery data preserves existing card identities and names', async ({ page }) => {
  await page.goto('/legacy/game-reference.html');
  const legacyCards = await page.evaluate(() => window.CardRegistry.all()) as Array<{ id: string; name: string }>;
  expect(CARD_DEFINITIONS).toHaveLength(124); // 120 legacy + 4 karty kampanijne
  for (const oldCard of legacyCards) {
    const current = CARD_DEFINITIONS.find((card) => card.id === oldCard.id);
    expect(current, `missing legacy card ${oldCard.id}`).toBeDefined();
    expect(current?.name).toBe(oldCard.name);
  }
  expect(CARD_DEFINITIONS.filter((card) => card.artillery)).toHaveLength(6);
  expect(CARD_DEFINITIONS.filter((card) => card.fortification)).toHaveLength(5);
  expect(CARD_DEFINITIONS.filter((card) => card.mercenary)).toHaveLength(5);
  expect(CARD_DEFINITIONS.filter((card) => card.hiddenOrder)).toHaveLength(5);
  expect(CARD_DEFINITIONS.filter((card) => card.hiddenOrderCounter)).toHaveLength(1);
});
