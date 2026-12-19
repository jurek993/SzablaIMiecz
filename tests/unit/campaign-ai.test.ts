import { describe, expect, it } from 'vitest';
import { CAMPAIGN_EDGES } from '../../src/content/campaign';
import {
  advanceCampaignTurn,
  createCampaignState,
  resolveCampaignBattle,
} from '../../src/game/campaign';
import {
  advanceCampaignAiTurnStep,
  advanceCampaignAiTurn,
  createCampaignAiTurn,
  runCampaignAiArmyTurn,
} from '../../src/ai/campaign-ai';

describe('campaign AI turn', () => {
  it('lets the player end the year without moving every army', () => {
    const state = createCampaignState(916);
    const session = createCampaignAiTurn(state);

    expect(session.state.armies.poland[0]?.movedThisTurn).toBe(false);
    expect(session.queue.length).toBeGreaterThan(0);

    const nextYear = advanceCampaignTurn(state);
    expect(nextYear.year).toBe(state.year + 1);
    expect(nextYear.armies.poland[0]?.movedThisTurn).toBe(false);
  });

  it('uses the campaign seed and pauses when an army attacks the player', () => {
    const initialState = createCampaignState(917);
    const neighbors = CAMPAIGN_EDGES.flatMap(([left, right]) =>
      left === 'wied' ? [right] : right === 'wied' ? [left] : [],
    );
    const ownership = { ...initialState.ownership };
    for (const provinceId of neighbors) {
      if (provinceId !== 'krak') ownership[provinceId] = 'poland';
    }
    const state = { ...initialState, ownership };
    const army = state.armies.barbarian.find(
      (candidate) => candidate.provinceId === 'wied',
    );
    if (!army) throw new Error('Expected the Barbarian army in Vienna');

    const first = runCampaignAiArmyTurn(state, 'barbarian', army.id);
    const replay = runCampaignAiArmyTurn(state, 'barbarian', army.id);

    expect(first).toEqual(replay);
    expect(first.battle).not.toBeNull();
    expect(first.movement?.outcome).toBe('attack');
    expect(first.battle?.defenderFactionId).toBe('poland');
  });

  it('rejects attempts to run AI for the human faction', () => {
    const state = createCampaignState(918);
    const army = state.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');

    expect(() => runCampaignAiArmyTurn(state, 'poland', army.id)).toThrow(
      'Campaign AI cannot control the player faction',
    );
  });

  it('pauses and resumes the year around a player defense', () => {
    const initialState = createCampaignState(919);
    const neighbors = CAMPAIGN_EDGES.flatMap(([left, right]) =>
      left === 'wied' ? [right] : right === 'wied' ? [left] : [],
    );
    const ownership = { ...initialState.ownership };
    for (const provinceId of neighbors) {
      if (provinceId !== 'krak') ownership[provinceId] = 'poland';
    }
    const state = {
      ...initialState,
      ownership,
      armies: {
        ...initialState.armies,
        poland: initialState.armies.poland.map((army) => ({
          ...army,
          movedThisTurn: true,
        })),
        france: [],
        spain: [],
        ottoman: [],
        barbarian: initialState.armies.barbarian.filter(
          (army) => army.provinceId === 'wied',
        ),
      },
    };

    const firstStep = advanceCampaignAiTurnStep(createCampaignAiTurn(state));
    expect(firstStep.type).toBe('movement');
    if (firstStep.type !== 'movement') {
      throw new Error('Expected the enemy movement step');
    }
    expect(firstStep.movement.outcome).toBe('attack');
    expect(firstStep.battle).not.toBeNull();

    const paused = advanceCampaignAiTurn(createCampaignAiTurn(state));
    expect(paused.type).toBe('battle');
    if (paused.type !== 'battle') throw new Error('Expected a defense battle');

    const defended = resolveCampaignBattle(
      paused.session.state,
      paused.battle,
      'defender',
    );
    const resumed = advanceCampaignAiTurn({
      ...paused.session,
      state: defended,
    });

    expect(resumed.type).toBe('complete');
    if (resumed.type !== 'complete') throw new Error('Expected the year to end');
    expect(resumed.state.year).toBe(state.year + 1);
  });
});
