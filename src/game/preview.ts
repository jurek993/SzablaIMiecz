import {
  applyBattleAction,
  type BattleAction,
  type BattleActionResult,
  type BattleState,
  type PlayerId,
} from './battle';
import { battleEventsToLog, type BattleLogEntry } from './log';
import { scoreBattleSide } from './scoring';

type BattleScores = Record<PlayerId, number>;

export interface BattleActionPreview extends BattleActionResult {
  log: BattleLogEntry[];
  scores: {
    before: BattleScores;
    after: BattleScores;
    delta: BattleScores;
  };
}

function scoreBothSides(state: BattleState): BattleScores {
  return {
    player: scoreBattleSide(state, 'player'),
    ai: scoreBattleSide(state, 'ai'),
  };
}

export function previewBattleAction(
  state: BattleState,
  action: BattleAction,
): BattleActionPreview {
  const before = scoreBothSides(state);
  const result = applyBattleAction(structuredClone(state), action);
  const after = scoreBothSides(result.state);

  return {
    ...result,
    log: battleEventsToLog(result.events, result.state),
    scores: {
      before,
      after,
      delta: {
        player: after.player - before.player,
        ai: after.ai - before.ai,
      },
    },
  };
}
