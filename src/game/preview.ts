import {
  applyBattleAction,
  type BattleAction,
  type BattleActionResult,
  type BattleState,
  type PlayerId,
} from './battle';
import {
  createBattleView,
  sanitizeBattleEventsForViewer,
  type BattleView,
} from './battle-view';
import { battleEventsToLog, type BattleLogEntry } from './log';
import { scoreBattleSide } from './scoring';

type BattleScores = Record<PlayerId, number>;

export interface BattleActionPreview extends BattleActionResult {
  state: BattleView;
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
  state: BattleState | BattleView,
  action: BattleAction,
  viewer?: PlayerId,
): BattleActionPreview {
  const effectiveViewer: PlayerId =
    viewer ?? ('actor' in action ? action.actor : 'player');
  const safeView = createBattleView(state, effectiveViewer);
  const before = scoreBothSides(safeView);
  const result = applyBattleAction(structuredClone(safeView), action);
  const projectedState = createBattleView(result.state, effectiveViewer);
  const safeEvents = sanitizeBattleEventsForViewer(
    result.events,
    effectiveViewer,
  );
  const after = scoreBothSides(projectedState);

  return {
    state: projectedState,
    events: safeEvents,
    log: battleEventsToLog(safeEvents, projectedState, effectiveViewer),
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
