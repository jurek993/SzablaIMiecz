import { CARD_DEFINITIONS } from '../content/cards';
import {
  applyBattleAction,
  type BattleAction,
  type BattleRow,
  type BattleState,
  type PlayerId,
} from '../game/battle';
import { previewBattleAction } from '../game/preview';
import { scoreBattleCard, scoreBattleRow, scoreBattleSide } from '../game/scoring';

const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);
const rows: readonly BattleRow[] = ['close', 'ranged', 'siege'];

export interface AIBattleResult {
  seed: number;
  winner: PlayerId | 'draw';
  scores: Record<PlayerId, number>;
  actions: number;
}

function definitionFor(definitionId: string) {
  const definition = cardDefinitions.get(definitionId);
  if (!definition) {
    throw new RangeError(`Unknown card definition: ${definitionId}`);
  }
  return definition;
}

function rowWithHighestScore(state: BattleState, player: PlayerId): BattleRow {
  return rows.reduce((best, row) =>
    scoreBattleRow(state, player, row).total >
    scoreBattleRow(state, player, best).total
      ? row
      : best,
  );
}

function getPlayRow(
  state: BattleState,
  actor: PlayerId,
  definitionId: string,
): BattleRow {
  const definition = definitionFor(definitionId);
  if (definition.row === 'close' || definition.row === 'ranged' || definition.row === 'siege') {
    return definition.row;
  }
  if (definition.row === 'agile') {
    if (state.sides[actor].activeOrder === 'natarcie') return 'close';
    const closeScore = scoreBattleRow(state, actor, 'close').total;
    const rangedScore = scoreBattleRow(state, actor, 'ranged').total;
    return closeScore <= rangedScore ? 'close' : 'ranged';
  }
  if (definition.ability === 'hist_tyfus') {
    const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
    return rowWithHighestScore(state, opponent);
  }
  return rowWithHighestScore(state, actor);
}

function bestEnemyTarget(
  state: BattleState,
  actor: PlayerId,
  targetRow?: BattleRow,
  normalOnly = false,
): { uid: string; row: BattleRow } | undefined {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  return rows
    .filter((row) => targetRow === undefined || row === targetRow)
    .flatMap((row) =>
      state.sides[opponent].board[row]
        .filter((card) => {
          const definition = definitionFor(card.definitionId);
          return (
            !definition.hero &&
            (!normalOnly || (!definition.special && !definition.traitor))
          );
        })
        .map((card) => ({ card, row })),
    )
    .sort(
      (left, right) =>
        scoreBattleCard(state, opponent, right.row, right.card) -
        scoreBattleCard(state, opponent, left.row, left.card),
    )
    .map(({ card, row }) => ({ uid: card.uid, row }))[0];
}

function chooseManoeuvre(
  state: BattleState,
  actor: PlayerId,
): BattleAction | undefined {
  const side = state.sides[actor];
  const moveActions: BattleAction[] = [];
  for (const fromRow of rows) {
    for (const card of side.board[fromRow]) {
      const definition = definitionFor(card.definitionId);
      if (
        definition.hero ||
        definition.special ||
        definition.traitor ||
        definition.immovable
      ) {
        continue;
      }
      const destinations: BattleRow[] =
        definition.row === 'agile'
          ? fromRow === 'close'
            ? ['ranged']
            : fromRow === 'ranged'
              ? ['close']
              : []
          : fromRow === 'close'
            ? ['ranged']
            : fromRow === 'ranged'
              ? ['close', 'siege']
              : ['ranged'];
      for (const toRow of destinations) {
        moveActions.push({
          type: 'USE_MANEUVER',
          actor,
          operation: { type: 'move', cardUid: card.uid, toRow },
        });
      }
    }
  }

  const bestMove = moveActions
    .map((action) => ({
      action,
      delta: previewBattleAction(state, action).scores.delta[actor],
    }))
    .sort((left, right) => right.delta - left.delta)[0];
  if (bestMove && bestMove.delta > 0) return bestMove.action;

  const handCard = [...side.hand].sort(
    (left, right) =>
      definitionFor(left.definitionId).str -
      definitionFor(right.definitionId).str,
  )[0];
  const deckCard = side.deck.at(-1);
  if (handCard && deckCard) {
    return {
      type: 'USE_MANEUVER',
      actor,
      operation: {
        type: 'exchange',
        handCardUid: handCard.uid,
        deckCardUid: deckCard.uid,
      },
    };
  }
  return undefined;
}

function orderAction(
  state: BattleState,
  actor: PlayerId,
): BattleAction | undefined {
  const side = state.sides[actor];
  if (
    side.activeOrder !== null ||
    Object.values(side.board).some((boardRow) => boardRow.length > 0)
  ) {
    return undefined;
  }
  const handDefinitions = side.hand.map((card) => definitionFor(card.definitionId));
  const hasCloseUnit = handDefinitions.some(
    (definition) =>
      (definition.row === 'close' || definition.row === 'agile') &&
      !definition.hero,
  );
  if (!side.ordersUsed.natarcie && hasCloseUnit) {
    return { type: 'CHOOSE_ORDER', actor, order: 'natarcie' };
  }
  const hasSalwaUnit = handDefinitions.some(
    (definition) => definition.row === 'ranged' || definition.row === 'siege',
  );
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const hasSalwaTarget = rows.some((row) =>
    state.sides[opponent].board[row].some(
      (card) => !definitionFor(card.definitionId).hero,
    ),
  );
  if (!side.ordersUsed.salwa && hasSalwaUnit && hasSalwaTarget) {
    return { type: 'CHOOSE_ORDER', actor, order: 'salwa' };
  }
  const canExchange = side.hand.length > 0 && side.deck.length > 0;
  const canMove = rows.some((row) =>
    side.board[row].some((card) => {
      const definition = definitionFor(card.definitionId);
      return (
        !definition.hero &&
        !definition.special &&
        !definition.traitor &&
        !definition.immovable &&
        !(definition.row === 'agile' && row === 'siege')
      );
    }),
  );
  if (!side.ordersUsed.manewr && (canExchange || canMove)) {
    return { type: 'CHOOSE_ORDER', actor, order: 'manewr' };
  }
  return undefined;
}

function playAction(
  state: BattleState,
  actor: PlayerId,
  cardUid: string,
): Extract<BattleAction, { type: 'PLAY_CARD' }> {
  const side = state.sides[actor];
  const card = side.hand.find((instance) => instance.uid === cardUid);
  if (!card) throw new RangeError(`Card ${cardUid} is not in ${actor}'s hand`);
  const definition = definitionFor(card.definitionId);
  const action: Extract<BattleAction, { type: 'PLAY_CARD' }> = {
    type: 'PLAY_CARD',
    actor,
    cardUid,
    row: getPlayRow(state, actor, definition.id),
  };
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';

  if (definition.ability === 'hist_markietanka') {
    action.marketChoice = side.powder < 3 ? 'powder' : 'scout';
  }
  if (
    definition.ability === 'hist_cabinet_noir' &&
    side.deck.length > 0
  ) {
    const exchange = side.hand
      .filter((instance) => instance.uid !== card.uid)
      .sort(
        (left, right) =>
          definitionFor(left.definitionId).str -
          definitionFor(right.definitionId).str,
      )[0];
    if (exchange) action.swapHandCardUid = exchange.uid;
  }
  if (definition.ability === 'hist_kontrmarsz') {
    const targets = rows
      .flatMap((row) =>
        side.board[row]
          .filter((instance) => {
            const target = definitionFor(instance.definitionId);
            return !target.hero && !target.immovable;
          })
          .map((instance) => ({ row, instance })),
      )
      .slice(0, 2);
    const workingBoards: Record<BattleRow, typeof side.board.close> = {
      close: [...side.board.close],
      ranged: [...side.board.ranged],
      siege: [...side.board.siege],
    };
    action.targetCardUids = targets.map(({ instance }) => instance.uid);
    action.targetPositions = [];
    for (const { row, instance } of targets) {
      const rowCards = workingBoards[row];
      const index = rowCards.findIndex(
        (candidate) => candidate.uid === instance.uid,
      );
      const [target] = rowCards.splice(index, 1);
      if (!target) continue;
      const anchorIndex = rowCards.findIndex((candidate) => {
        const targetDefinition = definitionFor(candidate.definitionId);
        return (
          targetDefinition.ability === 'hist_tabor' ||
          targetDefinition.ability === 'hist_kociol'
        );
      });
      const position = anchorIndex >= 0 ? anchorIndex + 1 : rowCards.length;
      action.targetPositions.push(position);
      rowCards.splice(position, 0, target);
    }
  }
  if (
    definition.ability === 'hist_galeon' &&
    state.terrainId === 'port'
  ) {
    action.portChoice =
      side.powder < 3 || side.deck.length === 0 ? 'powder' : 'exchange';
    if (action.portChoice === 'exchange') {
      const exchange = side.hand
        .filter((instance) => instance.uid !== card.uid)
        .sort(
          (left, right) =>
            definitionFor(left.definitionId).str -
            definitionFor(right.definitionId).str,
        )[0];
      if (exchange) action.discardCardUid = exchange.uid;
    }
  }
  if (definition.ability === 'hist_herreruelos') {
    const ranged = side.board.ranged;
    const index = ranged.findIndex((instance) => {
      const target = definitionFor(instance.definitionId);
      return !target.hero && !target.immovable;
    });
    if (index >= 0) {
      action.targetCardUid = ranged[index]?.uid;
      action.targetPosition = index;
    }
  }
  if (definition.ability === 'hist_conde' && side.fireTokens > 0) {
    action.targetCardUid = bestEnemyTarget(state, actor, 'close')?.uid;
  }
  if (
    definition.ability === 'hist_dziala_szw' &&
    side.powder > 0
  ) {
    action.targetCardUid = bestEnemyTarget(state, actor)?.uid;
  }
  if (
    definition.ability === 'hist_galeon' ||
    definition.ability === 'hist_humbaraci'
  ) {
    action.targetCardUid = bestEnemyTarget(state, actor)?.uid;
  }
  if (definition.ability === 'hist_deliler') {
    const enemy = state.sides[opponent];
    if (enemy.morale.close <= 0) {
      action.targetCardUid = bestEnemyTarget(state, actor, 'close')?.uid;
    }
  }
  if (
    side.activeOrder === 'salwa' &&
    (action.row === 'ranged' || action.row === 'siege')
  ) {
    action.salwaTargetUid = bestEnemyTarget(
      state,
      actor,
      undefined,
      true,
    )?.uid;
  }

  return action;
}

function rateAction(
  state: BattleState,
  actor: PlayerId,
  action: BattleAction,
): number {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const preview = previewBattleAction(state, action);
  return preview.scores.delta[actor] - preview.scores.delta[opponent];
}

export function chooseAiAction(
  state: BattleState,
  actor: PlayerId,
): BattleAction {
  if (
    state.activePlayer !== actor ||
    (state.phase !== 'PLAYER_TURN' && state.phase !== 'AI_TURN')
  ) {
    throw new RangeError(`${actor} is not the active player`);
  }

  const side = state.sides[actor];
  if (side.activeOrder === 'manewr' && !side.orderTriggered) {
    const maneuver = chooseManoeuvre(state, actor);
    if (maneuver) return maneuver;
  }
  const selectedOrder = orderAction(state, actor);
  if (selectedOrder) return selectedOrder;
  if (side.hand.length === 0) return { type: 'PASS', actor };

  const candidateActions = side.hand.map((card) => {
    const action = playAction(state, actor, card.uid);
    return {
      action,
      value: rateAction(state, actor, action),
      definition: definitionFor(card.definitionId),
    };
  });
  const selected = candidateActions
    .sort(
      (left, right) =>
        right.value - left.value ||
        right.definition.str - left.definition.str ||
        left.action.cardUid.localeCompare(right.action.cardUid),
    )[0];
  if (!selected) throw new RangeError(`${actor} has no playable card`);
  return selected.action;
}

function battleWinner(scores: Record<PlayerId, number>): PlayerId | 'draw' {
  if (scores.player === scores.ai) return 'draw';
  return scores.player > scores.ai ? 'player' : 'ai';
}

export function simulateAIBattle(
  initialState: BattleState,
  maxActions = 256,
): AIBattleResult {
  if (!Number.isInteger(maxActions) || maxActions < 1) {
    throw new RangeError(`Invalid maximum action count: ${maxActions}`);
  }
  let state = structuredClone(initialState);

  let actions = 0;
  while (actions <= maxActions) {
    if (state.phase === 'ROUND_END' || state.phase === 'MATCH_END') {
      const scores = {
        player: scoreBattleSide(state, 'player', { includeDzik: true }),
        ai: scoreBattleSide(state, 'ai', { includeDzik: true }),
      };
      return {
        seed: initialState.seed,
        winner: battleWinner(scores),
        scores,
        actions,
      };
    }
    if (actions === maxActions) break;
    if (state.phase === 'ROUND_PENDING') {
      state = applyBattleAction(state, { type: 'END_ROUND' }).state;
      actions += 1;
      continue;
    }
    if (!state.activePlayer) {
      throw new RangeError(`No active player during ${state.phase}`);
    }
    const action = chooseAiAction(state, state.activePlayer);
    state = applyBattleAction(state, action).state;
    actions += 1;
  }

  throw new RangeError(`AI battle exceeded ${maxActions} actions`);
}
