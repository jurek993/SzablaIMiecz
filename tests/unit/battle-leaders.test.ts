import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  canUseLeader,
  createBattleState,
} from '../../src/game/battle';
import { scoreBattleSide } from '../../src/game/scoring';

describe('battle commanders', () => {
  it('uses the commander ability through an engine action and consumes the turn', () => {
    const state = createBattleState({
      seed: 32,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    const result = applyBattleAction(state, {
      type: 'USE_LEADER',
      actor: 'player',
    });

    expect(result.state.sides.player.horn.close).toBe(true);
    expect(result.state.sides.player.leaderUsed).toBe(true);
    expect(result.state.activePlayer).toBe('ai');
    expect(result.events).toContainEqual({
      type: 'leader-used',
      actor: 'player',
      leaderId: 'pl_l1',
    });
  });

  it('applies weather and ally boosts for Stefan Czarniecki through the engine', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) => card.faction === 'poland' && !card.hero && !card.special,
    );
    if (!unit) throw new Error('Expected a Polish non-hero unit');

    const created = createBattleState({
      seed: 47,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l2' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...created,
      weather: { frost: true, fog: true, rain: true },
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          board: {
            ...created.sides.player.board,
            close: [{ uid: 'unit', definitionId: unit.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };

    const result = applyBattleAction(state, {
      type: 'USE_LEADER',
      actor: 'player',
    });

    expect(result.state.weather).toEqual({
      frost: false,
      fog: false,
      rain: false,
    });
    expect(result.state.sides.player.board.close[0]?.bonus).toBe(2);
  });

  it('allows a horn commander in panic without granting its row bonus', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.faction === 'poland' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!unit) throw new Error('Expected a Polish non-hero unit');

    const created = createBattleState({
      seed: 53,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state = {
      ...created,
      sides: {
        ...created.sides,
        player: {
          ...created.sides.player,
          morale: { ...created.sides.player.morale, close: -2 },
          board: {
            ...created.sides.player.board,
            close: [{ uid: 'unit', definitionId: unit.id, damage: 0, bonus: 0 }],
          },
        },
      },
    };
    const scoreBeforeLeader = scoreBattleSide(state, 'player');

    expect(canUseLeader(state, 'player')).toBe(true);
    const result = applyBattleAction(state, {
      type: 'USE_LEADER',
      actor: 'player',
    });

    expect(result.state.sides.player.horn.close).toBe(true);
    expect(scoreBattleSide(result.state, 'player')).toBe(scoreBeforeLeader);
  });
});
