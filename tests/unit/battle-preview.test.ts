import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  createBattleState,
} from '../../src/game/battle';
import { battleEventsToLog } from '../../src/game/log';
import { previewBattleAction } from '../../src/game/preview';
import { scoreBattleSide } from '../../src/game/scoring';

describe('battle action preview', () => {
  it('simulates through the engine on a copy and reports both score totals', () => {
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
        hand: [
          { uid: 'preview-unit', definitionId: unit.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const original = structuredClone(state);
    const action = {
      type: 'PLAY_CARD' as const,
      actor: 'player' as const,
      cardUid: 'preview-unit',
      row: 'close' as const,
    };

    const preview = previewBattleAction(state, action);
    const expected = applyBattleAction(state, action);

    expect(state).toEqual(original);
    expect(preview.state).not.toBe(state);
    expect(preview.state.sides.ai).not.toBe(state.sides.ai);
    expect(preview.state).toEqual(expected.state);
    expect(preview.events).toEqual(expected.events);
    expect(preview.log).toEqual(
      battleEventsToLog(expected.events, expected.state),
    );
    expect(preview.scores.before).toEqual({ player: 0, ai: 0 });
    expect(preview.scores.after).toEqual({
      player: scoreBattleSide(expected.state, 'player'),
      ai: scoreBattleSide(expected.state, 'ai'),
    });
    expect(preview.scores.delta).toEqual({
      player: preview.scores.after.player - preview.scores.before.player,
      ai: preview.scores.after.ai - preview.scores.before.ai,
    });
  });
});
