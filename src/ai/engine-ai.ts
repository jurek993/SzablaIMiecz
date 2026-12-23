import { CARD_DEFINITIONS, type CardDefinition } from '../content/cards';
import {
  applyBattleAction,
  availableManeuverActions,
  canUseLeader,
  getHiddenOrderActivationSpec,
  getReconCardProfile,
  RECON_TYPE_RANK,
  type BattleAction,
  type BattleRow,
  type BattleState,
  type PlayerId,
} from '../game/battle';
import { createBattleView, type BattleView } from '../game/battle-view';
import {
  doesPlayTriggerSalwa,
  getArtilleryFireStatus,
  getAvailableOrders,
  getCardTargetCandidates,
  getCountermarchPositions,
  getFortificationPlayBlockReason,
  getGraveTargetCandidates,
  getHandExchangeCandidates,
  getHerreruelosPositions,
  getHiddenOrderPlayBlockReason,
  getMercenaryBribeStatus,
  getMercenaryPlayBlockReason,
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
  state: BattleView,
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
  state: BattleView,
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
    if (definition.mercenary) {
      const closeMorale = state.sides[actor].morale.close;
      const rangedMorale = state.sides[actor].morale.ranged;
      if (closeMorale !== rangedMorale) {
        return closeMorale > rangedMorale ? 'close' : 'ranged';
      }
    }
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
  state: BattleView,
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

function worstCaseOpponentHiddenOrderThreat(
  state: BattleView,
  opponent: PlayerId,
): number {
  const factionId = state.sides[opponent].factionId;
  switch (factionId) {
    case 'poland':
      return state.terrainId === 'forest' ? 7 : 5;
    case 'france':
      return 6;
    case 'spain':
      return 6;
    case 'ottoman':
      return 6;
    default:
      return 5;
  }
}

function chooseArtilleryShot(
  state: BattleView,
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

  const bestUnitTarget = candidates[0];

  // Against opponent's face-down order at counter 1: shoot if shot destroys durability
  // and no strictly better unit target exists (AI only sees counter & durability, never identity)
  const enemyOrder = gun.status.hiddenOrderTarget;
  if (
    enemyOrder &&
    enemyOrder.counter <= 1 &&
    gun.status.baseShotDamage >= enemyOrder.durability &&
    !strongerHandPlay &&
    !causesPanic
  ) {
    const estimatedOrderThreat = worstCaseOpponentHiddenOrderThreat(
      state,
      opponent,
    );
    const bestUnitValue =
      bestUnitTarget && bestUnitTarget.killable
        ? bestUnitTarget.remaining + (bestUnitTarget.definition.hero ? 3 : 0)
        : 0;
    if (bestUnitValue <= estimatedOrderThreat) {
      return {
        type: 'FIRE_ARTILLERY',
        actor,
        sourceCardUid: gun.card.uid,
        target: opponent,
        targetHiddenOrder: true,
      };
    }
  }

  const target = bestUnitTarget;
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
  state: BattleView,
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
  state: BattleView,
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
  state: BattleView,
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
    definition.ability === 'hist_deliler' ||
    definition.ability === 'siege_dmg_2' ||
    definition.ability === 'siege_dmg_3' ||
    definition.ability === 'charge_dmg_2' ||
    definition.ability === 'traitor_pl' ||
    definition.ability === 'traitor_os'
  ) {
    action.targetCardUid = bestEnemyTarget(state, actor, definition)?.uid;
  }
  if (
    definition.ability === 'boost_ally_2' ||
    definition.ability === 'boost_ranged_2' ||
    definition.ability === 'boost_siege_2' ||
    definition.ability === 'agile_boost_1'
  ) {
    const allies = [...getCardTargetCandidates(state, actor, definition, { row: action.row })]
      .sort(
        (left, right) =>
          scoreBattleCard(state, actor, right.row, right.card) -
          scoreBattleCard(state, actor, left.row, left.card) ||
          left.uid.localeCompare(right.uid),
      );
    if (allies[0]) action.targetCardUid = allies[0].uid;
  }
  if (
    definition.ability === 'volley_2' ||
    definition.ability === 'sp_barb_ambush' ||
    definition.ability === 'traitor_br'
  ) {
    const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
    const enemies = [...getCardTargetCandidates(state, actor, definition)]
      .filter((candidate) => candidate.owner === opponent)
      .sort(
        (left, right) =>
          scoreBattleCard(state, opponent, right.row, right.card) -
          scoreBattleCard(state, opponent, left.row, left.card) ||
          left.uid.localeCompare(right.uid),
      );
    if (definition.id === 'pl_tatarzy' && enemies.length > 0) {
      const splitAction: Extract<BattleAction, { type: 'PLAY_CARD' }> = {
        ...action,
        volleyMode: 'split',
        targetCardUids: enemies.slice(0, 2).map(({ uid }) => uid),
      };
      const singleAction: Extract<BattleAction, { type: 'PLAY_CARD' }> = {
        ...action,
        volleyMode: 'single',
        targetCardUid: enemies[0]!.uid,
      };
      const splitPreview = previewBattleAction(state, splitAction);
      const singlePreview = previewBattleAction(state, singleAction);
      const splitScore =
        splitPreview.scores.delta[actor] - splitPreview.scores.delta[opponent];
      const singleScore =
        singlePreview.scores.delta[actor] - singlePreview.scores.delta[opponent];
      if (singleScore > splitScore) {
        action.volleyMode = 'single';
        action.targetCardUid = enemies[0]!.uid;
      } else {
        action.volleyMode = 'split';
        action.targetCardUids = enemies.slice(0, 2).map(({ uid }) => uid);
      }
    } else if (enemies.length > 0) {
      action.targetCardUids = enemies.slice(0, 2).map(({ uid }) => uid);
    }
  }
  if (definition.ability === 'medic') {
    const revivable = [...getGraveTargetCandidates(state, actor, definition)]
      .sort(
        (left, right) =>
          right.definition.str - left.definition.str ||
          left.uid.localeCompare(right.uid),
      )[0];
    if (revivable) action.targetCardUid = revivable.uid;
  }
  if (doesPlayTriggerSalwa(state, actor, definition, action.row)) {
    action.salwaTargetUid = bestEnemyTarget(state, actor, definition, {
      salwa: true,
    })?.uid;
  }

  return action;
}

function rateAction(
  state: BattleView,
  actor: PlayerId,
  action: BattleAction,
): number {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  if (action.type === 'PLAY_CARD') {
    const card = state.sides[actor].hand.find((c) => c.uid === action.cardUid);
    const def = card ? definitionFor(card.definitionId) : undefined;
    if (def?.hiddenOrderCounter && state.sides[opponent].hiddenOrder) {
      const enemyOrder = state.sides[opponent].hiddenOrder;
      if (enemyOrder.revealedToOpponent) {
        return enemyOrder.counter <= 1 ? 3 : 1;
      }
      const threat = worstCaseOpponentHiddenOrderThreat(state, opponent);
      return enemyOrder.counter <= 1 ? threat + 3 : threat - 1;
    }
    if (def?.hiddenOrder || action.playAsBluff) {
      if (action.playAsBluff) return 3;
      const bonus =
        def?.id === 'hist_pl_zasadzka_las' && state.terrainId === 'forest'
          ? 2
          : def?.id === 'hist_os_rajd_akinci' && state.sides[opponent].powder > 0
            ? 2
            : 0;
      return 6 + bonus;
    }
  }
  const preview = previewBattleAction(state, action);
  let score = preview.scores.delta[actor] - preview.scores.delta[opponent];

  if (action.type === 'PLAY_CARD') {
    const card = state.sides[actor].hand.find((c) => c.uid === action.cardUid);
    const def = card ? definitionFor(card.definitionId) : undefined;
    if (def?.mercenary) {
      const targetMorale = state.sides[actor].morale[action.row];
      if (targetMorale <= -2) {
        score -= 1000;
      } else if (
        targetMorale === -1 &&
        def.id !== 'hist_pl_szkoci_koronne'
      ) {
        score -= 2;
      }
    }
  }

  return score;
}

function canHiddenOrderTriggerBeforeEnd(
  state: BattleView,
  actor: PlayerId,
): boolean {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const side = state.sides[actor];
  const opponentSide = state.sides[opponent];
  if (state.round <= 2) return true;
  if (opponentSide.passed) {
    return side.hand.length >= 3;
  }
  return side.hand.length >= 3 && opponentSide.hand.length >= 1;
}

function chooseBluffAction(
  state: BattleView,
  actor: PlayerId,
): Extract<BattleAction, { type: 'PLAY_CARD' }> | undefined {
  const side = state.sides[actor];
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const opponentSide = state.sides[opponent];
  if (side.hiddenOrder !== null) return undefined;
  if (!canHiddenOrderTriggerBeforeEnd(state, actor)) return undefined;
  if (side.hand.length < 4) return undefined;

  const opponentHasCannon = opponentSide.board.siege.some(
    (card) => definitionFor(card.definitionId).artillery,
  );
  const opponentReconPossible =
    opponentSide.factionId !== 'barbarian' &&
    !opponentSide.grave.some((card) => card.definitionId === 'hist_nt_zwiad_podsluch');
  if (!opponentHasCannon && !opponentReconPossible) return undefined;

  // Deterministic trigger based purely on visible board state
  const shouldBluffNow =
    opponentHasCannon ||
    (opponentSide.powder >= 1 && (state.round + side.hand.length) % 2 === 0);
  if (!shouldBluffNow) return undefined;

  const lowValueCard = [...side.hand]
    .filter((card) => {
      if (getMercenaryPlayBlockReason(card) !== null) return false;
      const def = definitionFor(card.definitionId);
      if (
        def.hero ||
        def.fortification ||
        def.hiddenOrder ||
        def.hiddenOrderCounter ||
        def.mercenary ||
        def.artillery
      ) {
        return false;
      }
      if (def.special) {
        return ['sp_rain', 'sp_fog', 'sp_frost', 'sp_clear'].includes(def.id);
      }
      return def.str <= 4;
    })
    .sort((left, right) => {
      const lDef = definitionFor(left.definitionId);
      const rDef = definitionFor(right.definitionId);
      const lVal = lDef.special ? 2 : lDef.str;
      const rVal = rDef.special ? 2 : rDef.str;
      return lVal - rVal || left.uid.localeCompare(right.uid);
    })[0];

  if (!lowValueCard) return undefined;
  return {
    type: 'PLAY_CARD',
    actor,
    cardUid: lowValueCard.uid,
    row: 'close',
    playAsBluff: true,
  };
}

function chooseHiddenOrderResolution(
  state: BattleView,
  actor: PlayerId,
): Extract<BattleAction, { type: 'RESOLVE_HIDDEN_ORDER' }> {
  const pending = state.pendingHiddenOrderActivation;
  if (!pending || pending.owner !== actor) {
    throw new RangeError('No pending hidden order activation for actor');
  }
  const spec = getHiddenOrderActivationSpec(state, actor, pending.definitionId);
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';

  if (spec.kind === 'choose-row') {
    const actions = spec.rows.map((targetRow) => {
      const action: Extract<BattleAction, { type: 'RESOLVE_HIDDEN_ORDER' }> = {
        type: 'RESOLVE_HIDDEN_ORDER',
        actor,
        targetRow,
      };
      return {
        action,
        value: rateAction(state, actor, action),
        tieScore: scoreBattleRow(state, spec.targetSide, targetRow).total,
        tieRow: targetRow,
      };
    });
    actions.sort(
      (left, right) =>
        right.value - left.value ||
        right.tieScore - left.tieScore ||
        left.tieRow.localeCompare(right.tieRow),
    );
    return actions[0]!.action;
  }

  if (spec.kind === 'choose-unit') {
    const actions = spec.candidates.map((candidate) => {
      const action: Extract<BattleAction, { type: 'RESOLVE_HIDDEN_ORDER' }> = {
        type: 'RESOLVE_HIDDEN_ORDER',
        actor,
        targetRow: candidate.row,
        targetCardUid: candidate.cardUid,
      };
      const targetCard = state.sides[opponent].board[candidate.row].find(
        (card) => card.uid === candidate.cardUid,
      );
      const tieScore = targetCard
        ? scoreBattleCard(state, opponent, candidate.row, targetCard)
        : 0;
      return {
        action,
        value: rateAction(state, actor, action),
        tieScore,
        tieUid: candidate.cardUid,
      };
    });
    actions.sort(
      (left, right) =>
        right.value - left.value ||
        right.tieScore - left.tieScore ||
        left.tieUid.localeCompare(right.tieUid),
    );
    return actions[0]!.action;
  }

  return { type: 'RESOLVE_HIDDEN_ORDER', actor };
}

function wouldMercenaryFleeFromAvailableTest(
  state: BattleView,
  actor: PlayerId,
  targetCardUid: string,
): boolean {
  const side = state.sides[actor];
  const testActions: BattleAction[] = [];
  if (canUseLeader(state, actor)) {
    testActions.push({ type: 'USE_LEADER', actor });
  }
  for (const card of side.hand) {
    if (card.fledThisRound) continue;
    const def = definitionFor(card.definitionId);
    if (!def.hero) continue;
    testActions.push(playAction(state, actor, card.uid));
  }
  for (const testAction of testActions) {
    try {
      const preview = previewBattleAction(state, testAction);
      if (
        preview.events.some(
          (event) =>
            event.type === 'mercenary-loyalty-tested' &&
            event.cardUid === targetCardUid &&
            event.outcome === 'fled',
        )
      ) {
        return true;
      }
    } catch {
      continue;
    }
  }
  return false;
}

function chooseBribeAction(
  state: BattleView,
  actor: PlayerId,
): Extract<BattleAction, { type: 'BRIBE_MERCENARY' }> | undefined {
  const side = state.sides[actor];
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  if (side.hand.length === 0) return undefined;

  const lowValueDiscard = [...side.hand]
    .filter((card) => {
      const def = definitionFor(card.definitionId);
      if (def.hero || def.mercenary || def.fortification) return false;
      if (def.special) return ['sp_rain', 'sp_fog', 'sp_frost', 'sp_clear'].includes(def.id);
      return def.str <= 4;
    })
    .sort((left, right) => {
      const lDef = definitionFor(left.definitionId);
      const rDef = definitionFor(right.definitionId);
      const lVal = lDef.special ? 2 : lDef.str;
      const rVal = rDef.special ? 2 : rDef.str;
      return lVal - rVal || left.uid.localeCompare(right.uid);
    })[0];
  if (!lowValueDiscard) return undefined;

  const beforeScores = {
    player: scoreBattleSide(state, 'player', { includeDzik: true }),
    ai: scoreBattleSide(state, 'ai', { includeDzik: true }),
  };
  const beforeWinner = getBattleWinner(state, beforeScores);

  const enemyMercs = (['close', 'ranged', 'siege'] as const)
    .flatMap((row) =>
      state.sides[opponent].board[row].map((card) => ({
        row,
        card,
        def: definitionFor(card.definitionId),
        strength: scoreBattleCard(state, opponent, row, card),
      })),
    )
    .filter(
      ({ row, card, def, strength }) =>
        def.mercenary === true &&
        strength >= 7 &&
        getMercenaryBribeStatus(state, actor, row, card.uid).canBribe &&
        !wouldMercenaryFleeFromAvailableTest(state, actor, card.uid),
    )
    .sort((left, right) => right.strength - left.strength);

  for (const target of enemyMercs) {
    const action: Extract<BattleAction, { type: 'BRIBE_MERCENARY' }> = {
      type: 'BRIBE_MERCENARY',
      actor,
      target: opponent,
      row: target.row,
      cardUid: target.card.uid,
      discardCardUid: lowValueDiscard.uid,
    };
    const preview = previewBattleAction(state, action);
    const afterWinner = getBattleWinner(preview.state, {
      player: scoreBattleSide(preview.state, 'player', { includeDzik: true }),
      ai: scoreBattleSide(preview.state, 'ai', { includeDzik: true }),
    });
    const flipsOutcome = beforeWinner !== actor && afterWinner === actor;
    const securesLead =
      state.sides[opponent].passed &&
      beforeWinner !== actor &&
      afterWinner === actor;
    if (flipsOutcome || securesLead) {
      return action;
    }
  }

  return undefined;
}

export function chooseAiAction(
  rawState: BattleState | BattleView,
  actor: PlayerId,
): BattleAction {
  // Project into branded BattleView: strips opponent hand/deck/reserve/hiddenOrder & PRNG state
  const state: BattleView = createBattleView(rawState, actor);
  if (
    state.activePlayer !== actor ||
    (state.phase !== 'PLAYER_TURN' && state.phase !== 'AI_TURN')
  ) {
    throw new RangeError(`${actor} is not the active player`);
  }

  if (state.pendingHiddenOrderActivation?.owner === actor) {
    return chooseHiddenOrderResolution(state, actor);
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

  // Counter enemy face-down order with Zwiad i podsłuch when counter is 1 (unrevealed)
  const reconCard = side.hand.find(
    (card) => definitionFor(card.definitionId).hiddenOrderCounter === true,
  );
  if (
    reconCard &&
    opponentSide.hiddenOrder &&
    !opponentSide.hiddenOrder.revealedToOpponent &&
    opponentSide.hiddenOrder.counter <= 1
  ) {
    return playAction(state, actor, reconCard.uid);
  }

  // Play own hidden order if it can trigger before end of battle
  const playableHiddenOrder = side.hand.find((card) => {
    const def = definitionFor(card.definitionId);
    return (
      def.hiddenOrder === true &&
      getHiddenOrderPlayBlockReason(state, actor, def) === null
    );
  });
  if (playableHiddenOrder && canHiddenOrderTriggerBeforeEnd(state, actor)) {
    return playAction(state, actor, playableHiddenOrder.uid);
  }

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

  const candidateActions: Array<{
    action: BattleAction;
    value: number;
    tieStr: number;
    tieId: string;
  }> = side.hand
    .filter((card) => {
      const def = definitionFor(card.definitionId);
      if (getFortificationPlayBlockReason(state, actor, def) !== null) return false;
      if (getHiddenOrderPlayBlockReason(state, actor, def) !== null) return false;
      if (def.hiddenOrder && !canHiddenOrderTriggerBeforeEnd(state, actor)) return false;
      if (getMercenaryPlayBlockReason(card) !== null) return false;
      return true;
    })
    .map((card) => {
      const action = playAction(state, actor, card.uid);
      const definition = definitionFor(card.definitionId);
      return {
        action,
        value: rateAction(state, actor, action),
        tieStr: definition.str,
        tieId: action.cardUid,
      };
    });

  const bluffAction = chooseBluffAction(state, actor);
  if (bluffAction) {
    candidateActions.push({
      action: bluffAction,
      value: 5,
      tieStr: 2,
      tieId: `${bluffAction.cardUid}-bluff`,
    });
  }

  const bribeAction = chooseBribeAction(state, actor);
  if (bribeAction) {
    candidateActions.push({
      action: bribeAction,
      value: rateAction(state, actor, bribeAction) + 1,
      tieStr: 8,
      tieId: bribeAction.cardUid,
    });
  }

  if (canUseLeader(state, actor)) {
    const leaderAction: BattleAction = { type: 'USE_LEADER', actor };
    const leaderPreview = previewBattleAction(state, leaderAction);
    const causesEnemyMercFlee = leaderPreview.events.some(
      (event) =>
        event.type === 'mercenary-loyalty-tested' &&
        event.owner === opponent &&
        event.outcome === 'fled',
    );
    if (causesEnemyMercFlee) {
      candidateActions.push({
        action: leaderAction,
        value:
          leaderPreview.scores.delta[actor] -
          leaderPreview.scores.delta[opponent],
        tieStr: 10,
        tieId: 'leader',
      });
    }
  }

  const selected = candidateActions
    .sort(
      (left, right) =>
        right.value - left.value ||
        right.tieStr - left.tieStr ||
        left.tieId.localeCompare(right.tieId),
    )[0];
  if (!selected) return { type: 'PASS', actor };
  if (selected.value <= -500) {
    const nonMercExists = candidateActions.some((c) => c.value > -500);
    if (!nonMercExists && candidateActions.length === 1) {
      return selected.action;
    }
  }
  return selected.action;
}

export function chooseReconCardUid(
  state: BattleState | BattleView,
  actor: PlayerId,
): string {
  const hand = state.sides[actor].hand;
  if (hand.length === 0) {
    throw new RangeError(`Cannot choose recon card from empty ${actor} hand`);
  }
  const artilleryCount = hand.filter(
    (c) => definitionFor(c.definitionId).artillery === true,
  ).length;
  const fortCount = hand.filter(
    (c) => definitionFor(c.definitionId).fortification === true,
  ).length;
  const hiddenOrderCount = hand.filter(
    (c) => definitionFor(c.definitionId).hiddenOrder === true,
  ).length;
  const medicCount = hand.filter(
    (c) => definitionFor(c.definitionId).ability === 'medic',
  ).length;
  const spyCount = hand.filter(
    (c) => definitionFor(c.definitionId).ability === 'spy',
  ).length;

  const isProtected = (def: CardDefinition): boolean =>
    def.hero === true ||
    (def.artillery === true && artilleryCount === 1) ||
    (def.fortification === true && fortCount === 1) ||
    (def.hiddenOrder === true && hiddenOrderCount === 1) ||
    (def.ability === 'medic' && medicCount === 1) ||
    (def.ability === 'spy' && spyCount === 1);

  const hasSafeAlt4Plus = hand.some((card) => {
    const def = definitionFor(card.definitionId);
    return !isProtected(def) && getReconCardProfile(def).strength >= 4;
  });

  const pool = hasSafeAlt4Plus
    ? hand.filter((card) => !isProtected(definitionFor(card.definitionId)))
    : hand;

  const bondCounts = new Map<string, number>();
  for (const card of hand) {
    const def = definitionFor(card.definitionId);
    if (def.ability === 'bond' && def.bondKey) {
      bondCounts.set(def.bondKey, (bondCounts.get(def.bondKey) ?? 0) + 1);
    }
  }

  const ranked = pool
    .map((card) => {
      const def = definitionFor(card.definitionId);
      const profile = getReconCardProfile(def);
      const typeRank = RECON_TYPE_RANK[profile.cardType];
      let score = 0;

      if (profile.strength >= 5 && profile.strength <= 7) {
        score += 42 + (profile.strength - 4) * 3;
        if (profile.cardType === 'close') score += 14;
      } else if (profile.strength === 8) {
        score += 26;
      } else if (profile.strength === 4) {
        score += 20;
      } else if (profile.strength >= 1 && profile.strength <= 3) {
        score += 8 + profile.strength * 2;
      } else if (profile.strength >= 9) {
        score -= 18 + (profile.strength - 8) * 5;
      } else {
        score -= 32;
      }

      score += typeRank * 4;

      if (def.hero) score -= 80;
      if (def.artillery) score -= 45;
      if (def.fortification || def.hiddenOrder) score -= 35;
      if (def.ability === 'spy') score -= 40;
      if (def.ability === 'medic') score -= 35;
      if (def.logistics) score -= 20;
      if (
        def.ability === 'bond' &&
        def.bondKey &&
        (bondCounts.get(def.bondKey) ?? 0) >= 2
      ) {
        score -= 22;
      }
      if (def.mercenary) score -= 8;
      if (
        !def.hero &&
        !def.special &&
        !def.traitor &&
        !def.artillery &&
        !def.logistics &&
        !def.mercenary &&
        (def.ability === 'none' || def.ability === '')
      ) {
        score += 6;
      }

      return { card, score, strength: profile.strength, typeRank };
    })
    .sort(
      (left, right) =>
        right.score - left.score ||
        right.strength - left.strength ||
        right.typeRank - left.typeRank ||
        left.card.uid.localeCompare(right.card.uid),
    );

  return ranked[0]!.card.uid;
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
    if (state.phase === 'RECON') {
      if (state.reconResult === null) {
        if (!state.reconPendingBids.player) {
          state = applyBattleAction(state, {
            type: 'SUBMIT_RECON',
            actor: 'player',
            cardUid: chooseReconCardUid(createBattleView(state, 'player'), 'player'),
          }).state;
          actions += 1;
          continue;
        }
        if (!state.reconPendingBids.ai) {
          state = applyBattleAction(state, {
            type: 'SUBMIT_RECON',
            actor: 'ai',
            cardUid: chooseReconCardUid(createBattleView(state, 'ai'), 'ai'),
          }).state;
          actions += 1;
          continue;
        }
      }
      state = applyBattleAction(state, { type: 'FINISH_RECON' }).state;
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
