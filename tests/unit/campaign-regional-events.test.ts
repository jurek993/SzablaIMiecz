import { describe, expect, it } from 'vitest';
import { REGIONAL_EVENTS } from '../../src/content/regional-events';
import {
  advanceCampaignTurn,
  applyRegionalEvents,
  createCampaignState,
  regionalPowerDelta,
} from '../../src/game/campaign';

describe('regional plagues and wonders', () => {
  it('has more plagues than rarer wonders, all in historical years', () => {
    const plagues = REGIONAL_EVENTS.filter((e) => e.kind === 'plague');
    const wonders = REGIONAL_EVENTS.filter((e) => e.kind === 'wonder');
    expect(plagues.length).toBeGreaterThan(wonders.length);
    expect(plagues.every((e) => e.powerDelta === -1)).toBe(true);
    expect(wonders.every((e) => e.powerDelta === 1)).toBe(true);
    expect(REGIONAL_EVENTS.every((e) => e.year >= 1651 && e.year <= 1699)).toBe(
      true,
    );
  });

  it('plague in Warsaw 1652 cuts decks and penalizes cards in region', () => {
    const base = createCampaignState(42);
    const state = { ...base, year: 1652, turn: 3 };
    const before = state.armies.poland[0]?.deckSize ?? 0;
    const next = applyRegionalEvents(state);
    expect(next.armies.poland[0]?.deckSize).toBe(Math.max(10, before - 2));
    expect(regionalPowerDelta(next, 'wars')).toBe(-1);
    expect(regionalPowerDelta(next, 'pary')).toBe(0);
    expect(next.eventLog.at(-1)?.text).toContain('Zaraza w Warszawie');
    // Ponowne zastosowanie tego samego roku nie dubluje skutków.
    const again = applyRegionalEvents(next);
    expect(again.armies.poland[0]?.deckSize).toBe(next.armies.poland[0]?.deckSize);
  });

  it('wonder at Jasna Góra 1655 draws a card and pays owners', () => {
    const base = createCampaignState(43);
    const state = { ...base, year: 1655, turn: 6 };
    const before = state.armies.poland[0];
    const pointsBefore = state.victoryPoints.poland ?? 0;
    const next = applyRegionalEvents(state);
    const after = next.armies.poland[0];
    expect(after?.deckSize).toBe((before?.deckSize ?? 0) + 1);
    expect(after?.purchasedCards.length).toBe(1);
    expect(next.victoryPoints.poland).toBe(pointsBefore + 3);
    expect(regionalPowerDelta(next, 'krak')).toBe(1);
  });

  it('events fire when the campaign year advances to their date', () => {
    const base = createCampaignState(44);
    const state = { ...base, year: 1651, turn: 2 };
    const next = advanceCampaignTurn(state);
    expect(next.year).toBe(1652);
    expect(next.regionalEffects.some((e) => e.id === 'plague-warsaw-1652')).toBe(
      true,
    );
  });

  it('expired effects are cleaned up', () => {
    const base = createCampaignState(45);
    const withPlague = applyRegionalEvents({ ...base, year: 1652, turn: 3 });
    const later = applyRegionalEvents({ ...withPlague, year: 1655, turn: 6 });
    expect(
      later.regionalEffects.some((e) => e.id === 'plague-warsaw-1652'),
    ).toBe(false);
  });
});
