import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_EDGES,
  CAMPAIGN_PROVINCES,
} from '../../src/content/campaign';
import { createCampaignState } from '../../src/game/campaign';

describe('campaign setup', () => {
  it('preserves the 35 legacy provinces and their historical ownership', () => {
    expect(CAMPAIGN_PROVINCES).toHaveLength(35);
    expect(CAMPAIGN_PROVINCES[0]).toMatchObject({
      id: 'wars',
      name: 'Warszawa',
      initialOwner: 'poland',
    });
    expect(CAMPAIGN_PROVINCES.at(-1)).toMatchObject({
      id: 'edyn',
      name: 'Edynburg',
      initialOwner: 'barbarian',
    });

    const owners = CAMPAIGN_PROVINCES.reduce<Record<string, number>>(
      (counts, province) => {
        counts[province.initialOwner] =
          (counts[province.initialOwner] ?? 0) + 1;
        return counts;
      },
      {},
    );
    expect(owners).toEqual({
      poland: 5,
      france: 5,
      spain: 5,
      ottoman: 5,
      barbarian: 15,
    });
    expect(
      CAMPAIGN_PROVINCES.find((province) => province.id === 'wars')?.terrain,
    ).toBe('river');
    expect(CAMPAIGN_EDGES).toContainEqual(['wars', 'krak']);
    expect(CAMPAIGN_EDGES).toContainEqual(['wars', 'wiln']);
  });

  it('creates a historical campaign with the legacy defaults', () => {
    const state = createCampaignState(42);

    expect(state.playerFactionId).toBe('poland');
    expect(state.year).toBe(1650);
    expect(state.season).toBe('spring');
    expect(state.difficulty).toBe('normal');
    expect(state.ownership.wars).toBe('poland');
    expect(state.armies.poland).toEqual([
      expect.objectContaining({
        id: 'poland-1',
        provinceId: 'wars',
        leaderIndex: 0,
        deckSize: 20,
      }),
    ]);
  });

  it('uses the seed for randomized campaign ownership and deployment', () => {
    const options = { startMode: 'random' as const };
    const first = createCampaignState(405, options);
    const replay = createCampaignState(405, options);

    expect(replay).toEqual(first);
    for (const faction of ['poland', 'france', 'spain', 'ottoman']) {
      expect(
        Object.values(first.ownership).filter((owner) => owner === faction),
      ).toHaveLength(5);
    }
    expect(first.armies.barbarian).toHaveLength(3);
  });
});
