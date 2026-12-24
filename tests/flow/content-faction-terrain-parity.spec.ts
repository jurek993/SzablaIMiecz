import { expect, test } from '@playwright/test';
import {
  COMMANDER_DEFINITIONS,
  FACTION_DEFINITIONS,
} from '../../src/content/factions';
import { TERRAIN_DEFINITIONS } from '../../src/content/terrains';

declare global {
  interface Window {
    TERRAINS_META: Record<string, unknown>;
  }
}

test('factions, commanders, and terrains preserve the legacy runtime data', async ({
  page,
}) => {
  await page.goto('/legacy/game-reference.html');

  const legacyData = await page.evaluate(() => ({
    factions: window.eval('FACTIONS') as Record<
      string,
      {
        id: string;
        leaders: { id: string }[];
      }
    >,
    terrains: window.TERRAINS_META,
  }));
  const legacyFactions = Object.values(legacyData.factions);
  const legacyCommanders = legacyFactions.flatMap((faction) => faction.leaders);
  const legacyTerrains = Object.values(legacyData.terrains);

  // Nowe dane zachowują legacy frakcje/dowódców; doszli trzeci dowódcy
  // i pole art z ilustracją, więc porównujemy podzbiór legacy.
  for (const legacyFaction of legacyFactions) {
    const current = FACTION_DEFINITIONS.find(
      (faction) => faction.id === legacyFaction.id,
    );
    expect(current, `missing legacy faction ${legacyFaction.id}`).toBeDefined();
    for (const legacyLeader of legacyFaction.leaders) {
      const leader = current?.leaders.find((l) => l.id === legacyLeader.id);
      expect(leader, `missing legacy leader ${legacyLeader.id}`).toBeDefined();
      expect(leader?.name).toBe(
        (legacyLeader as { name?: string }).name ?? leader?.name,
      );
    }
  }
  expect(COMMANDER_DEFINITIONS.length).toBeGreaterThanOrEqual(
    legacyCommanders.length,
  );
  expect([...TERRAIN_DEFINITIONS].sort((a, b) => a.id.localeCompare(b.id))).toEqual(
    legacyTerrains.sort((a, b) => {
      const terrainA = a as { id: string };
      const terrainB = b as { id: string };
      return terrainA.id.localeCompare(terrainB.id);
    }),
  );
});
