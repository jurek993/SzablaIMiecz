import { CARD_DEFINITIONS, type CardDefinition } from '../content/cards';
import {
  applyBattleAction,
  type BattleOrder,
  type BattlePhase,
  type BattleRow,
  type BattleState,
  type CardInstance,
  type PlayerId,
} from './battle';
import { scoreBattleCard } from './scoring';

const BATTLE_ROWS: readonly BattleRow[] = ['close', 'ranged', 'siege'];
const BATTLE_ORDERS: readonly BattleOrder[] = ['natarcie', 'salwa', 'manewr'];

const ROW_CHOICE_ABILITIES = new Set([
  'horn',
  'hist_tyfus',
  'hist_cabinet_noir',
  'hist_kontrmarsz',
]);

const MULTI_TARGET_ABILITIES = new Set([
  'sp_white_flag',
  'hist_kontrmarsz',
]);

const TARGET_ABILITIES = new Set([
  'decoy',
  'hist_conde',
  'hist_deliler',
  'hist_galeon',
  'hist_herreruelos',
  'hist_humbaraci',
  'hist_lisowczycy',
  'hist_potosi',
  'hist_tatarzy_kr',
  'hist_kontrmarsz',
  'sp_white_flag',
  'sp_aztec_gold',
]);

const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);

function getCardDefinition(instance: CardInstance): CardDefinition {
  const definition = cardDefinitions.get(instance.definitionId);
  if (!definition) {
    throw new RangeError(`Unknown card definition: ${instance.definitionId}`);
  }
  return definition;
}

function getOpponent(actor: PlayerId): PlayerId {
  return actor === 'player' ? 'ai' : 'player';
}

function getTurnPhase(actor: PlayerId): BattlePhase {
  return actor === 'player' ? 'PLAYER_TURN' : 'AI_TURN';
}

export interface TargetCandidateOptions {
  salwa?: boolean;
}

export interface BattleTargetCandidate {
  uid: string;
  owner: PlayerId;
  row: BattleRow;
  card: CardInstance;
  definition: CardDefinition;
}

export interface RowInsertionPosition {
  position: number;
  row: BattleRow;
  isCurrentPosition: boolean;
  leftNeighbor: CardInstance | null;
  rightNeighbor: CardInstance | null;
  leftNeighborDefinition: CardDefinition | null;
  rightNeighborDefinition: CardDefinition | null;
}

export type ArtilleryBlockReason =
  | 'invalid-source'
  | 'not-active-turn'
  | 'passed'
  | 'no-charges'
  | 'insufficient-powder'
  | 'already-fired'
  | 'no-target';

export interface ArtilleryTargetCandidate extends BattleTargetCandidate {
  shotDamage: number;
}

export interface ArtilleryFireStatus {
  canFire: boolean;
  reason: ArtilleryBlockReason | null;
  shotCost: number;
  baseShotDamage: number;
  ownSiegeMoraleDelta: number;
  targets: ArtilleryTargetCandidate[];
}

export interface BattlePlaySelection {
  row: BattleRow;
  targetCardUid?: string;
  targetCardUids?: readonly string[];
  targetPosition?: number;
  targetPositions?: readonly (number | undefined)[];
  salwaTargetUid?: string;
  discardCardUid?: string;
  swapHandCardUid?: string;
  marketChoice?: 'powder' | 'scout';
  portChoice?: 'powder' | 'exchange' | 'skip';
  spendFireBoost?: boolean;
}

export interface LogisticsExplosionTargetPreview {
  uid: string;
  name: string;
  beforeStrength: number;
  afterStrength: number;
}

export interface LogisticsPlayDescription {
  powderGain: number;
  powderAfter: number;
  powderOverflow: boolean;
  hasPlainBonusRule: boolean;
  plainBonusActive: boolean;
  fireGain: number;
  fireAfter: number;
  siegeMoraleDelta: number;
  explosionDamage: number;
  explosionTargets: LogisticsExplosionTargetPreview[];
  lines: string[];
}

export function getPlayableRows(definition: CardDefinition): BattleRow[] {
  if (definition.row === 'agile') return ['close', 'ranged'];
  if (ROW_CHOICE_ABILITIES.has(definition.ability)) {
    return ['close', 'ranged', 'siege'];
  }
  if (
    definition.row === 'close' ||
    definition.row === 'ranged' ||
    definition.row === 'siege'
  ) {
    return [definition.row];
  }
  return ['close'];
}

export function isMultiTargetCard(definition: CardDefinition): boolean {
  return MULTI_TARGET_ABILITIES.has(definition.ability);
}

export function doesPlayTriggerSalwa(
  state: BattleState,
  actor: PlayerId,
  definition: CardDefinition,
  row: BattleRow,
): boolean {
  const side = state.sides[actor];
  return (
    !definition.special &&
    !definition.traitor &&
    definition.ability !== 'spy' &&
    side.activeOrder === 'salwa' &&
    !side.orderTriggered &&
    (row === 'ranged' || row === 'siege')
  );
}

export function canSpendFireBoost(
  state: BattleState,
  actor: PlayerId,
  definition: CardDefinition,
  row: BattleRow,
  isReserve = false,
): boolean {
  return (
    row === 'close' &&
    !isReserve &&
    definition.row !== 'special' &&
    !definition.hero &&
    !definition.special &&
    !definition.traitor &&
    definition.ability !== 'spy' &&
    definition.ability !== 'hist_conde' &&
    state.sides[actor].fireTokens > 0
  );
}

export function canPlayToReserve(
  state: BattleState,
  actor: PlayerId,
  definition: CardDefinition,
): boolean {
  return Boolean(definition.canReserve && !state.sides[actor].reserve);
}

export function getAvailableOrders(
  state: BattleState,
  actor: PlayerId,
): BattleOrder[] {
  const side = state.sides[actor];
  if (
    state.activePlayer !== actor ||
    state.phase !== getTurnPhase(actor) ||
    side.passed ||
    side.activeOrder !== null ||
    Object.values(side.board).some((row) => row.length > 0)
  ) {
    return [];
  }
  return BATTLE_ORDERS.filter((order) => !side.ordersUsed[order]);
}

export function getHandExchangeCandidates(
  state: BattleState,
  actor: PlayerId,
  playedCardUid: string,
): CardInstance[] {
  const side = state.sides[actor];
  if (side.deck.length === 0) return [];
  return side.hand.filter((instance) => instance.uid !== playedCardUid);
}

export function getHandDiscardCandidates(
  state: BattleState,
  actor: PlayerId,
  playedCardUid: string,
): CardInstance[] {
  return state.sides[actor].hand.filter(
    (instance) => instance.uid !== playedCardUid,
  );
}

export function getGraveTargetCandidates(
  state: BattleState,
  actor: PlayerId,
  definition?: CardDefinition,
): BattleTargetCandidate[] {
  if (definition?.ability !== 'hist_chirurg') return [];
  return state.sides[actor].grave.flatMap((card) => {
    const targetDefinition = getCardDefinition(card);
    if (
      targetDefinition.hero ||
      targetDefinition.special ||
      targetDefinition.traitor ||
      targetDefinition.str > 6
    ) {
      return [];
    }
    const row: BattleRow =
      targetDefinition.row === 'ranged' || targetDefinition.row === 'siege'
        ? targetDefinition.row
        : 'close';
    return [
      {
        uid: card.uid,
        owner: actor,
        row,
        card,
        definition: targetDefinition,
      },
    ];
  });
}

export function getCardTargetCandidates(
  state: BattleState,
  actor: PlayerId,
  definition?: CardDefinition,
  options: TargetCandidateOptions = {},
): BattleTargetCandidate[] {
  const salwa = options.salwa === true;
  const ability = definition?.ability ?? '';
  if (!salwa && (!definition || !TARGET_ABILITIES.has(ability))) {
    return [];
  }

  const ownSide = state.sides[actor];
  const opponent = getOpponent(actor);
  const opposingSide = state.sides[opponent];

  if (!salwa && ability === 'hist_conde' && ownSide.fireTokens <= 0) {
    return [];
  }
  if (!salwa && ability === 'hist_deliler' && opposingSide.morale.close > 0) {
    return [];
  }

  const targetRows: readonly BattleRow[] = salwa
    ? BATTLE_ROWS
    : ability === 'hist_herreruelos'
      ? ['ranged']
      : ability === 'decoy' ||
          ability === 'sp_white_flag' ||
          ability === 'hist_kontrmarsz'
        ? BATTLE_ROWS
        : ability === 'hist_conde' || ability === 'hist_deliler'
          ? ['close']
          : ability === 'hist_lisowczycy' ||
              ability === 'hist_tatarzy_kr' ||
              ability === 'hist_potosi' ||
              ability === 'sp_aztec_gold'
            ? ['ranged']
            : BATTLE_ROWS;

  const owner: PlayerId =
    !salwa &&
    (ability === 'hist_herreruelos' ||
      ability === 'decoy' ||
      ability === 'sp_white_flag' ||
      ability === 'hist_kontrmarsz')
      ? actor
      : opponent;

  const ownerSide = state.sides[owner];

  return targetRows.flatMap((row) =>
    ownerSide.board[row].flatMap((card) => {
      const targetDefinition = getCardDefinition(card);
      if (targetDefinition.hero) return [];
      if (salwa && (targetDefinition.special || targetDefinition.traitor)) {
        return [];
      }
      if (
        !salwa &&
        (ability === 'hist_herreruelos' ||
          ability === 'decoy' ||
          ability === 'sp_white_flag' ||
          ability === 'hist_kontrmarsz') &&
        targetDefinition.immovable
      ) {
        return [];
      }
      if (
        !salwa &&
        (ability === 'hist_potosi' || ability === 'sp_aztec_gold') &&
        (row !== 'ranged' ||
          targetDefinition.immovable ||
          scoreBattleCard(state, opponent, row, card) > 6)
      ) {
        return [];
      }

      return [
        {
          uid: card.uid,
          owner,
          row,
          card,
          definition: targetDefinition,
        },
      ];
    }),
  );
}

function buildInsertionPositions(
  row: BattleRow,
  remainingCards: readonly CardInstance[],
  originalIndex: number,
): RowInsertionPosition[] {
  return Array.from({ length: remainingCards.length + 1 }, (_, position) => {
    const leftNeighbor =
      position > 0 ? (remainingCards[position - 1] ?? null) : null;
    const rightNeighbor =
      position < remainingCards.length
        ? (remainingCards[position] ?? null)
        : null;
    return {
      position,
      row,
      isCurrentPosition: position === originalIndex,
      leftNeighbor,
      rightNeighbor,
      leftNeighborDefinition: leftNeighbor
        ? getCardDefinition(leftNeighbor)
        : null,
      rightNeighborDefinition: rightNeighbor
        ? getCardDefinition(rightNeighbor)
        : null,
    };
  });
}

export function getCountermarchPositions(
  state: BattleState,
  actor: PlayerId,
  targetCardUids: readonly string[],
  targetPositions: readonly (number | undefined)[] = [],
): RowInsertionPosition[] {
  if (
    targetCardUids.length === 0 ||
    targetCardUids.length > 2 ||
    new Set(targetCardUids).size !== targetCardUids.length
  ) {
    return [];
  }

  const boards: Record<BattleRow, CardInstance[]> = {
    close: [...state.sides[actor].board.close],
    ranged: [...state.sides[actor].board.ranged],
    siege: [...state.sides[actor].board.siege],
  };

  for (const [index, targetUid] of targetCardUids.entries()) {
    const targetRow = BATTLE_ROWS.find((row) =>
      boards[row].some((instance) => instance.uid === targetUid),
    );
    if (!targetRow) return [];
    const rowCards = boards[targetRow];
    const targetIndex = rowCards.findIndex(
      (instance) => instance.uid === targetUid,
    );
    const [target] = rowCards.splice(targetIndex, 1);
    if (!target) return [];
    const targetDefinition = getCardDefinition(target);
    if (targetDefinition.hero || targetDefinition.immovable) return [];

    const chosenPosition = targetPositions[index];
    if (chosenPosition === undefined) {
      return buildInsertionPositions(targetRow, rowCards, targetIndex);
    }
    if (
      !Number.isInteger(chosenPosition) ||
      chosenPosition < 0 ||
      chosenPosition > rowCards.length
    ) {
      return [];
    }
    rowCards.splice(chosenPosition, 0, target);
  }

  return [];
}

export function getHerreruelosPositions(
  state: BattleState,
  actor: PlayerId,
  targetCardUid: string | undefined,
): RowInsertionPosition[] {
  if (!targetCardUid || targetCardUid === 'RESERVE') return [];
  const rowCards = [...state.sides[actor].board.ranged];
  const targetIndex = rowCards.findIndex(
    (instance) => instance.uid === targetCardUid,
  );
  if (targetIndex < 0) return [];
  const [target] = rowCards.splice(targetIndex, 1);
  if (!target) return [];
  const targetDefinition = getCardDefinition(target);
  if (targetDefinition.hero || targetDefinition.immovable) return [];

  return buildInsertionPositions('ranged', rowCards, targetIndex);
}

export function getArtilleryFireStatus(
  state: BattleState,
  actor: PlayerId,
  sourceCardUid: string,
): ArtilleryFireStatus {
  const side = state.sides[actor];
  const opponent = getOpponent(actor);
  const source = side.board.siege.find((card) => card.uid === sourceCardUid);
  const sourceDefinition = source
    ? cardDefinitions.get(source.definitionId)
    : undefined;

  if (
    !source ||
    !sourceDefinition?.artillery ||
    sourceDefinition.shotCost === undefined ||
    sourceDefinition.shotDamage === undefined
  ) {
    return {
      canFire: false,
      reason: 'invalid-source',
      shotCost: sourceDefinition?.shotCost ?? 1,
      baseShotDamage: 0,
      ownSiegeMoraleDelta: 0,
      targets: [],
    };
  }

  const closeSupport =
    sourceDefinition.id === 'hist_pl_dziala_koronne' &&
    side.board.close.length > 0;
  const baseShotDamage = sourceDefinition.shotDamage + (closeSupport ? 1 : 0);
  const ownSiegeMoraleDelta =
    sourceDefinition.id === 'hist_os_wielka_bombarda' ? -1 : 0;

  const targets: ArtilleryTargetCandidate[] = BATTLE_ROWS.flatMap((row) =>
    state.sides[opponent].board[row].flatMap((card) => {
      const targetDefinition = getCardDefinition(card);
      if (targetDefinition.special || targetDefinition.traitor) return [];
      return [
        {
          uid: card.uid,
          owner: opponent,
          row,
          card,
          definition: targetDefinition,
          shotDamage: targetDefinition.hero
            ? Math.max(0, baseShotDamage - 1)
            : baseShotDamage,
        },
      ];
    }),
  );

  let reason: ArtilleryBlockReason | null = null;
  if (
    state.activePlayer !== actor ||
    state.phase !== getTurnPhase(actor)
  ) {
    reason = 'not-active-turn';
  } else if (side.passed) {
    reason = 'passed';
  } else if ((source.charges ?? 0) <= 0) {
    reason = 'no-charges';
  } else if (side.powder < sourceDefinition.shotCost) {
    reason = 'insufficient-powder';
  } else if (side.artilleryShotUsedRound) {
    reason = 'already-fired';
  } else if (targets.length === 0) {
    reason = 'no-target';
  }

  return {
    canFire: reason === null,
    reason,
    shotCost: sourceDefinition.shotCost,
    baseShotDamage,
    ownSiegeMoraleDelta,
    targets,
  };
}

export function isPlaySelectionComplete(
  state: BattleState,
  actor: PlayerId,
  cardUid: string,
  selection: BattlePlaySelection,
): boolean {
  const side = state.sides[actor];
  const card = side.hand.find((instance) => instance.uid === cardUid);
  if (!card) return false;
  const definition = cardDefinitions.get(card.definitionId);
  if (!definition) return false;

  const isReserve = selection.targetCardUid === 'RESERVE';
  if (isReserve) {
    if (
      !canPlayToReserve(state, actor, definition) ||
      (selection.row !== 'close' && selection.row !== 'ranged')
    ) {
      return false;
    }
  } else if (!getPlayableRows(definition).includes(selection.row)) {
    return false;
  }

  if (
    selection.spendFireBoost &&
    !canSpendFireBoost(state, actor, definition, selection.row, isReserve)
  ) {
    return false;
  }

  const ability = definition.ability;

  if (
    ability === 'hist_markietanka' &&
    selection.marketChoice !== 'powder' &&
    selection.marketChoice !== 'scout'
  ) {
    return false;
  }

  const exchangeCandidates = getHandExchangeCandidates(state, actor, cardUid);
  const discardCandidates = getHandDiscardCandidates(state, actor, cardUid);
  const graveCandidates = getGraveTargetCandidates(state, actor, definition);

  if (
    ability === 'hist_pasek' &&
    discardCandidates.length > 0 &&
    (!selection.discardCardUid ||
      !discardCandidates.some(
        (candidate) => candidate.uid === selection.discardCardUid,
      ))
  ) {
    return false;
  }

  if (
    ability === 'hist_tatarzy_kr' &&
    selection.discardCardUid !== undefined &&
    !discardCandidates.some(
      (candidate) => candidate.uid === selection.discardCardUid,
    )
  ) {
    return false;
  }

  if (
    ability === 'hist_chirurg' &&
    graveCandidates.length > 0 &&
    (!selection.targetCardUid ||
      !graveCandidates.some(
        (candidate) => candidate.uid === selection.targetCardUid,
      ))
  ) {
    return false;
  }

  if (ability === 'hist_galeon') {
    if (state.terrainId === 'port') {
      if (
        selection.portChoice !== 'powder' &&
        selection.portChoice !== 'exchange' &&
        selection.portChoice !== 'skip'
      ) {
        return false;
      }
      if (
        selection.portChoice === 'exchange' &&
        exchangeCandidates.length > 0 &&
        (!selection.discardCardUid ||
          !exchangeCandidates.some(
            (candidate) => candidate.uid === selection.discardCardUid,
          ))
      ) {
        return false;
      }
    } else if (selection.portChoice !== undefined) {
      return false;
    }
  }

  if (
    ability === 'hist_cabinet_noir' &&
    exchangeCandidates.length > 0 &&
    (!selection.swapHandCardUid ||
      !exchangeCandidates.some(
        (candidate) => candidate.uid === selection.swapHandCardUid,
      ))
  ) {
    return false;
  }

  const effectTargets = getCardTargetCandidates(state, actor, definition);

  if (
    ability === 'decoy' &&
    effectTargets.length > 0 &&
    !selection.targetCardUid
  ) {
    return false;
  }

  if (
    !isMultiTargetCard(definition) &&
    TARGET_ABILITIES.has(ability) &&
    selection.targetCardUid !== undefined &&
    selection.targetCardUid !== 'RESERVE' &&
    !effectTargets.some((candidate) => candidate.uid === selection.targetCardUid)
  ) {
    return false;
  }

  if (ability === 'hist_herreruelos') {
    if (
      selection.targetCardUid !== undefined &&
      selection.targetCardUid !== 'RESERVE'
    ) {
      const positions = getHerreruelosPositions(
        state,
        actor,
        selection.targetCardUid,
      );
      if (
        positions.length === 0 ||
        selection.targetPosition === undefined ||
        !positions.some(
          (candidate) => candidate.position === selection.targetPosition,
        )
      ) {
        return false;
      }
    }
  }

  if (ability === 'sp_white_flag') {
    const selectedUids = selection.targetCardUids ?? [];
    if (effectTargets.length > 0 && selectedUids.length === 0) {
      return false;
    }
    if (
      selectedUids.length > 2 ||
      new Set(selectedUids).size !== selectedUids.length ||
      !selectedUids.every((uid) =>
        effectTargets.some((candidate) => candidate.uid === uid),
      )
    ) {
      return false;
    }
  }

  if (ability === 'hist_kontrmarsz') {
    const selectedUids = selection.targetCardUids ?? [];
    if (
      selectedUids.length > 2 ||
      new Set(selectedUids).size !== selectedUids.length
    ) {
      return false;
    }
    for (let index = 0; index < selectedUids.length; index += 1) {
      const chosenPosition = selection.targetPositions?.[index];
      if (chosenPosition === undefined) return false;
      const validPositions = getCountermarchPositions(
        state,
        actor,
        selectedUids.slice(0, index + 1),
        (selection.targetPositions ?? []).slice(0, index),
      );
      if (
        !validPositions.some(
          (candidate) => candidate.position === chosenPosition,
        )
      ) {
        return false;
      }
    }
  }

  if (doesPlayTriggerSalwa(state, actor, definition, selection.row)) {
    const salwaTargets = getCardTargetCandidates(state, actor, definition, {
      salwa: true,
    });
    if (salwaTargets.length > 1 && selection.salwaTargetUid === undefined) {
      return false;
    }
    if (
      selection.salwaTargetUid !== undefined &&
      !salwaTargets.some(
        (candidate) => candidate.uid === selection.salwaTargetUid,
      )
    ) {
      return false;
    }
  }

  return true;
}

export function describeLogisticsPlay(
  state: BattleState,
  actor: PlayerId,
  definition: CardDefinition,
): LogisticsPlayDescription | null {
  if (!definition.logistics) return null;

  const side = state.sides[actor];
  const hasPlainBonusRule = definition.id === 'hist_pl_wozy_amunicyjne';
  const plainBonusActive = hasPlainBonusRule && state.terrainId === 'plain';
  const powderGain =
    (definition.powderOnPlay ?? 0) + (plainBonusActive ? 1 : 0);
  const powderAfter = Math.min(3, side.powder + powderGain);
  const powderOverflow = side.powder + powderGain > 3;
  const fireGain = definition.fireOnPlay ?? 0;
  const fireAfter = Math.min(3, side.fireTokens + fireGain);
  const siegeMoraleDelta =
    definition.id === 'hist_es_magazyn_antwerpia' ? -1 : 0;
  const explosionDamage = definition.explosionDamage ?? 0;

  const normalizedBase: BattleState = {
    ...structuredClone(state),
    phase: getTurnPhase(actor),
    activePlayer: actor,
    sides: {
      ...structuredClone(state.sides),
      [actor]: {
        ...structuredClone(side),
        passed: false,
      },
    },
  };

  const explosionTargets: LogisticsExplosionTargetPreview[] =
    side.board.siege.map((target) => {
      const targetDefinition = getCardDefinition(target);
      const beforeStrength = scoreBattleCard(state, actor, 'siege', target);
      const damageResult = applyBattleAction(structuredClone(normalizedBase), {
        type: 'DEAL_DAMAGE',
        actor,
        target: actor,
        row: 'siege',
        cardUid: target.uid,
        amount: explosionDamage,
        fromExplosion: true,
      });
      const surviving = damageResult.state.sides[actor].board.siege.find(
        (candidate) => candidate.uid === target.uid,
      );
      const afterStrength = surviving
        ? scoreBattleCard(damageResult.state, actor, 'siege', surviving)
        : 0;
      return {
        uid: target.uid,
        name: targetDefinition.name,
        beforeStrength,
        afterStrength,
      };
    });

  const lines: string[] = [
    `+${powderGain} Proch, będziesz mieć ${powderAfter}/3`,
    ...(powderOverflow ? ['Uwaga: nadwyżka Prochu przepadnie'] : []),
  ];
  if (hasPlainBonusRule) {
    lines.push(
      plainBonusActive ? 'Równina: +2 Prochu' : 'Na Równinie +2 Prochu',
    );
  }
  if (siegeMoraleDelta < 0) {
    lines.push(`Morale Oblężenia ${siegeMoraleDelta}`);
  }
  if (fireGain > 0) {
    lines.push(`+${fireGain} Ogień, będziesz mieć ${fireAfter}/3`);
  }
  const affected = explosionTargets.map(
    (target) =>
      `${target.name} ${target.beforeStrength} → ${target.afterStrength}`,
  );
  lines.push(
    `Wybuch po zniszczeniu obrażeniami: ${explosionDamage} obrażeń Twoim jednostkom w tym rzędzie${
      affected.length > 0 ? ` (${affected.join(', ')})` : ''
    }`,
  );

  return {
    powderGain,
    powderAfter,
    powderOverflow,
    hasPlainBonusRule,
    plainBonusActive,
    fireGain,
    fireAfter,
    siegeMoraleDelta,
    explosionDamage,
    explosionTargets,
    lines,
  };
}
