import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  createBattleState,
} from '../../src/game/battle';
import { chooseAiAction, simulateAIBattle } from '../../src/ai/engine-ai';

describe('engine-based AI', () => {
  it('chooses a legal order and plays cards through the battle engine', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a playable Close unit');
    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'player-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [{ uid: 'ai-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
    });

    const order = chooseAiAction(state, 'player');
    expect(order.type).toBe('CHOOSE_ORDER');
    const selected = applyBattleAction(state, order);
    const play = chooseAiAction(selected.state, 'player');

    expect(play).toMatchObject({
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-unit',
      row: 'close',
    });
    expect(applyBattleAction(selected.state, play).state.sides.player.board.close)
      .toHaveLength(1);
  });

  it('simulates a seeded AI battle deterministically without mutating its input', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a playable Close unit');
    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'player-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [{ uid: 'ai-unit', definitionId: unit.id, damage: 0, bonus: 0 }],
      },
    });
    const original = structuredClone(state);

    const first = simulateAIBattle(state);
    const replay = simulateAIBattle(state);

    expect(state).toEqual(original);
    expect(first).toMatchObject({
      seed: 912,
      winner: 'draw',
      scores: { player: expect.any(Number), ai: expect.any(Number) },
    });
    expect(replay).toMatchObject({
      winner: first.winner,
      scores: first.scores,
      actions: first.actions,
    });
  });
});
