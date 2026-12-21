import { CARD_DEFINITIONS, type CardDefinition } from '../content/cards';
import {
  applyBattleAction,
  availableManeuverActions,
  canUseLeader,
  type BattleAction,
  type BattleRow,
  type BattleState,
  type PlayerId,
} from '../game/battle';
import {
  doesPlayTriggerSalwa,
  getArtilleryFireStatus,
  getAvailableOrders,
  getCardTargetCandidates,
  getCountermarchPositions,
  getFortificationPlayBlockReason,
  getHandExchangeCandidates,
  getHerreruelosPositions,
  getPlayableRows,
  type BattleTargetCandidate,
  type TargetCandidateOptions,
} from '../game/battle-queries';
import { previewBattleAction } from '../game/preview';
import {
  getBattleWinner,
  scoreBattleCard,
  scoreBattleRow,
  scoreBattleSide,
} from '../game/scoring';

const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);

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

function rowWithHighestScore(
  state: BattleState,
  player: PlayerId,
  candidateRows: readonly BattleRow[],
): BattleRow {
  return candidateRows.reduce((best, row) =>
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
  const playableRows = getPlayableRows(definition);
  if (playableRows.length === 1) {
    return playableRows[0]!;
  }
  if (
    playableRows.includes('close') &&
    playableRows.includes('ranged') &&
    !playableRows.includes('siege')
  ) {
    if (state.sides[actor].activeOrder === 'natarcie') return 'close';
    const closeScore = scoreBattleRow(state, actor, 'close').total;
    const rangedScore = scoreBattleRow(state, actor, 'ranged').total;
    return closeScore <= rangedScore ? 'close' : 'ranged';
  }
  if (definition.ability === 'hist_tyfus') {
    const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
    return rowWithHighestScore(state, opponent, playableRows);
  }
  return rowWithHighestScore(state, actor, playableRows);
}

function bestEnemyTarget(
  state: BattleState,
  actor: PlayerId,
  definition?: CardDefinition,
  options?: TargetCandidateOptions,
): BattleTargetCandidate | undefined {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  return getCardTargetCandidates(state, actor, definition, options)
    .filter((candidate) => candidate.owner === opponent)
    .sort(
      (left, right) =>
        scoreBattleCard(state, opponent, right.row, right.card) -
        scoreBattleCard(state, opponent, left.row, left.card),
    )[0];
}

function chooseArtilleryShot(
  state: BattleState,
  actor: PlayerId,
): BattleAction | undefined {
  const side = state.sides[actor];
  const gun = side.board.siege
    .map((card) => ({
      card,
      definition: definitionFor(card.definitionId),
      status: getArtilleryFireStatus(state, actor, card.uid),
    }))
    .find(({ status }) => status.canFire);
  if (!gun) return undefined;

  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const opponentPassed = state.sides[opponent].passed;
  const causesPanic =
    gun.status.ownSiegeMoraleDelta < 0 && side.morale.siege <= -1;
  const strongerHandPlay =
    gun.definition.id === 'hist_es_dziala_mediolanu' &&
    side.hand.some((card) => definitionFor(card.definitionId).str > 5) &&
    side.powder - gun.status.shotCost <= 0;

  if (gun.status.fortificationTarget) {
    const fort = gun.status.fortificationTarget;
    const destroysWall = gun.status.baseShotDamage >= fort.defense;
    const hasValuableTargetsBehindWall = gun.status.targets.some(
      (target) => scoreBattleCard(state, opponent, target.row, target.card) >= 5,
    );
    if (
      !strongerHandPlay &&
      !causesPanic &&
      (destroysWall || (hasValuableTargetsBehindWall && fort.defense <= gun.status.baseShotDamage + 1 && (state.round > 1 || opponentPassed)))
    ) {
      return {
        type: 'FIRE_ARTILLERY',
        actor,
        sourceCardUid: gun.card.uid,
        target: opponent,
        targetFortification: true,
      };
    }
    return undefined;
  }

  const candidates = gun.status.targets
    .map((target) => {
      const preview = previewBattleAction(state, {
        type: 'FIRE_ARTILLERY',
        actor,
        sourceCardUid: gun.card.uid,
        target: opponent,
        row: target.row,
        cardUid: target.uid,
      });
      const surviving = preview.state.sides[opponent].board[target.row].find(
        (card) => card.uid === target.uid,
      );
      const remaining =
        target.definition.str +
        target.card.bonus +
        (target.card.terrainPenalty ?? 0) -
        target.card.damage;
      return {
        ...target,
        remaining,
        killable: !surviving,
      };
    })
    .filter(({ killable }) => opponentPassed || killable)
    .sort((a, b) => b.remaining - a.remaining);

  const target = candidates[0];
  if (!target) return undefined;
  if (!(state.round > 1 || target.killable || opponentPassed)) {
    return undefined;
  }

  const killsHero = target.definition.hero === true && target.killable;

  if (strongerHandPlay || (causesPanic && !killsHero)) {
    return undefined;
  }

  return {
    type: 'FIRE_ARTILLERY',
    actor,
    sourceCardUid: gun.card.uid,
    target: opponent,
    row: target.row,
    cardUid: target.uid,
  };
}

function chooseManoeuvre(
  state: BattleState,
  actor: PlayerId,
): BattleAction | undefined {
  const side = state.sides[actor];
  const actions = availableManeuverActions(state, actor);
  const moveActions = actions.filter(
    (action) => action.operation.type === 'move',
  );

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
  const exchange = actions.find(
    (action) =>
      action.operation.type === 'exchange' &&
      handCard &&
      action.operation.handCardUid === handCard.uid,
  );
  if (exchange) return exchange;
  return undefined;
}

function orderAction(
  state: BattleState,
  actor: PlayerId,
): BattleAction | undefined {
  const availableOrders = getAvailableOrders(state, actor);
  if (availableOrders.length === 0) {
    return undefined;
  }
  const side = state.sides[actor];
  const handDefinitions = side.hand.map((card) =>
    definitionFor(card.definitionId),
  );
  const hasCloseUnit = handDefinitions.some(
    (definition) =>
      !definition.special &&
      !definition.traitor &&
      !definition.hero &&
      getPlayableRows(definition).includes('close'),
  );
  if (availableOrders.includes('natarcie') && hasCloseUnit) {
    return { type: 'CHOOSE_ORDER', actor, order: 'natarcie' };
  }
  const hasSalwaUnit = handDefinitions.some((definition) =>
    getPlayableRows(definition).every(
      (row) => row === 'ranged' || row === 'siege',
    ),
  );
  const hasSalwaTarget =
    getCardTargetCandidates(state, actor, undefined, { salwa: true }).length >
    0;
  if (availableOrders.includes('salwa') && hasSalwaUnit && hasSalwaTarget) {
    return { type: 'CHOOSE_ORDER', actor, order: 'salwa' };
  }
  const canExchange = side.hand.length > 0 && side.deck.length > 0;
  if (availableOrders.includes('manewr') && canExchange) {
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

  if (definition.ability === 'hist_markietanka') {
    action.marketChoice = side.powder < 3 ? 'powder' : 'scout';
  }
  if (definition.ability === 'hist_cabinet_noir') {
    const exchange = [...getHandExchangeCandidates(state, actor, card.uid)].sort(
      (left, right) =>
        definitionFor(left.definitionId).str -
        definitionFor(right.definitionId).str,
    )[0];
    if (exchange) action.swapHandCardUid = exchange.uid;
  }
  if (definition.ability === 'hist_kontrmarsz') {
    const targets = getCardTargetCandidates(state, actor, definition).slice(
      0,
      2,
    );
    action.targetCardUids = targets.map(({ uid }) => uid);
    const chosenPositions: number[] = [];
    for (let index = 0; index < action.targetCardUids.length; index += 1) {
      const positions = getCountermarchPositions(
        state,
        actor,
        action.targetCardUids.slice(0, index + 1),
        chosenPositions,
      );
      const anchorPosition = positions.find(
        ({ leftNeighborDefinition }) =>
          leftNeighborDefinition?.ability === 'hist_tabor' ||
          leftNeighborDefinition?.ability === 'hist_kociol',
      );
      const fallbackPosition = positions[positions.length - 1];
      const selectedPosition = anchorPosition ?? fallbackPosition;
      if (!selectedPosition) break;
      chosenPositions.push(selectedPosition.position);
    }
    action.targetPositions = chosenPositions;
  }
  if (
    definition.ability === 'hist_galeon' &&
    state.terrainId === 'port'
  ) {
    action.portChoice =
      side.powder < 3 || side.deck.length === 0 ? 'powder' : 'exchange';
    if (action.portChoice === 'exchange') {
      const exchange = [...getHandExchangeCandidates(state, actor, card.uid)].sort(
        (left, right) =>
          definitionFor(left.definitionId).str -
          definitionFor(right.definitionId).str,
      )[0];
      if (exchange) action.discardCardUid = exchange.uid;
    }
  }
  if (definition.ability === 'hist_herreruelos') {
    const target = getCardTargetCandidates(state, actor, definition)[0];
    if (target) {
      const currentPosition = getHerreruelosPositions(
        state,
        actor,
        target.uid,
      ).find((position) => position.isCurrentPosition);
      if (currentPosition) {
        action.targetCardUid = target.uid;
        action.targetPosition = currentPosition.position;
      }
    }
  }
  if (definition.ability === 'decoy') {
    const target = [...getCardTargetCandidates(state, actor, definition)].sort(
      (left, right) =>
        scoreBattleCard(state, actor, left.row, left.card) -
        scoreBattleCard(state, actor, right.row, right.card),
    )[0];
    if (target) action.targetCardUid = target.uid;
  }
  if (definition.ability === 'sp_white_flag') {
    const targets = [...getCardTargetCandidates(state, actor, definition)]
      .sort(
        (left, right) =>
          scoreBattleCard(state, actor, left.row, left.card) -
          scoreBattleCard(state, actor, right.row, right.card),
      )
      .slice(0, 2);
    if (targets.length > 0) {
      action.targetCardUids = targets.map(({ uid }) => uid);
    }
  }
  if (
    definition.ability === 'hist_conde' ||
    definition.ability === 'hist_galeon' ||
    definition.ability === 'hist_humbaraci' ||
    definition.ability === 'hist_deliler'
  ) {
    action.targetCardUid = bestEnemyTarget(state, actor, definition)?.uid;
  }
  if (doesPlayTriggerSalwa(state, actor, definition, action.row)) {
    action.salwaTargetUid = bestEnemyTarget(state, actor, definition, {
      salwa: true,
    })?.uid;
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

  if (state.pendingFortificationRetaliation?.chooser === actor) {
    const pending = state.pendingFortificationRetaliation;
    const targetCardUid = pending.candidateUids[0];
    if (!targetCardUid) {
      throw new RangeError('Pending fortification retaliation has no candidates');
    }
    return {
      type: 'RESOLVE_FORTIFICATION_RETALIATION',
      actor,
      targetCardUid,
    };
  }

  const side = state.sides[actor];
  const artilleryShot = chooseArtilleryShot(state, actor);
  if (artilleryShot) return artilleryShot;
  if (side.activeOrder === 'manewr' && !side.orderTriggered) {
    const maneuver = chooseManoeuvre(state, actor);
    if (maneuver) return maneuver;
  }
  if (side.hand.length === 0) {
    const leaderAction: BattleAction = { type: 'USE_LEADER', actor };
    if (canUseLeader(state, actor)) {
      const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
      const preview = previewBattleAction(state, leaderAction);
      if (
        preview.scores.delta[actor] - preview.scores.delta[opponent] > 0
      ) {
        return leaderAction;
      }
    }
    return { type: 'PASS', actor };
  }

  if (actor === 'ai') {
    const scores = {
      player: scoreBattleSide(state, 'player', { includeDzik: true }),
      ai: scoreBattleSide(state, 'ai', { includeDzik: true }),
    };
    const aiAhead = getBattleWinner(state, scores) === 'ai';
    const playerHasPassed = state.sides.player.passed;

    if (playerHasPassed && aiAhead) return { type: 'PASS', actor };
    if (
      !playerHasPassed &&
      side.gems === 2 &&
      scores.player - scores.ai >= 25 &&
      side.hand.length <= 7
    ) {
      return { type: 'PASS', actor };
    }
    if (
      !playerHasPassed &&
      side.gems === 2 &&
      scores.ai - scores.player >= 28 &&
      side.hand.length <= 6
    ) {
      return { type: 'PASS', actor };
    }
  }

  const selectedOrder = orderAction(state, actor);
  if (selectedOrder) return selectedOrder;

  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const opponentSide = state.sides[opponent];
  const opponentHasArtilleryOrDamage =
    opponentSide.board.siege.some((card) => definitionFor(card.definitionId).artillery) ||
    opponentSide.board.siege.length > 0 ||
    opponentSide.powder >= 1;
  const playableFortification = side.hand.find((card) => {
    const def = definitionFor(card.definitionId);
    return (
      def.fortification === true &&
      getFortificationPlayBlockReason(state, actor, def) === null
    );
  });
  if (
    playableFortification &&
    state.round <= 2 &&
    (opponentHasArtilleryOrDamage || state.round === 2)
  ) {
    return playAction(state, actor, playableFortification.uid);
  }

  const candidateActions = side.hand
    .filter(
      (card) =>
        getFortificationPlayBlockReason(
          state,
          actor,
          definitionFor(card.definitionId),
        ) === null,
    )
    .map((card) => {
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
  if (!selected) return { type: 'PASS', actor };
  return selected.action;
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
    if (state.phase === 'MULLIGAN') {
      state = applyBattleAction(state, {
        type: 'FINISH_MULLIGAN',
        actor: 'player',
        swapHandCardUids: [],
      }).state;
      actions += 1;
      continue;
    }
    if (state.phase === 'ROUND_END' || state.phase === 'MATCH_END') {
      const roundResult = state.roundResult;
      if (!roundResult) {
        throw new RangeError('Battle ended without a round result');
      }
      const winner =
        state.phase === 'MATCH_END'
          ? state.sides.player.gems > 0 && state.sides.ai.gems <= 0
            ? 'player'
            : state.sides.ai.gems > 0 && state.sides.player.gems <= 0
              ? 'ai'
              : 'draw'
          : roundResult.winner;
      return {
        seed: initialState.seed,
        winner,
        scores: roundResult.scores,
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
