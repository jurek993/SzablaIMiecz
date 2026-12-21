import { CARD_DEFINITIONS } from '../content/cards';
import { FACTION_DEFINITIONS } from '../content/factions';
import { TERRAIN_DEFINITIONS } from '../content/terrains';
import { resolveCardEffect } from './effects';
import { nextRandom } from './rng';
import {
  getBattleWinner,
  scoreBattleCard,
  scoreBattleSide,
} from './scoring';

export type PlayerId = 'player' | 'ai';
export type BattleRow = 'close' | 'ranged' | 'siege';
export type BattleSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type BattleOrder = 'natarcie' | 'salwa' | 'manewr';
export type DamageSource = 'artillery' | 'ranged' | 'melee' | 'explosion' | 'other';
export type BattlePhase =
  | 'MULLIGAN'
  | 'PLAYER_TURN'
  | 'AI_TURN'
  | 'ROUND_PENDING'
  | 'ROUND_END'
  | 'MATCH_END';

export interface ActiveFortification {
  uid: string;
  definitionId: string;
  defense: number;
  maxDefense: number;
  playedRound: number;
}

export interface PendingFortificationRetaliation {
  owner: PlayerId;
  chooser: PlayerId;
  targetSide: PlayerId;
  row: 'close';
  damage: number;
  candidateUids: string[];
  resumeActivePlayer: PlayerId;
}

export interface CardInstance {
  uid: string;
  definitionId: string;
  damage: number;
  bonus: number;
  terrainPenalty?: number;
  charges?: number;
}

export interface BattleSideState {
  factionId: string;
  leaderId: string;
  leaderUsed: boolean;
  gems: number;
  passed: boolean;
  firstCloseDone: boolean;
  firstSiegeDmgReduced: boolean;
  vaubanShieldUsed: boolean;
  playedSiegeThisRound: boolean;
  unitDiedThisRound: boolean;
  horn: Record<BattleRow, boolean>;
  fireTokens: number;
  powder: number;
  artilleryShotUsedRound: boolean;
  ordersUsed: Record<BattleOrder, boolean>;
  activeOrder: BattleOrder | null;
  orderTriggered: boolean;
  morale: Record<BattleRow, number>;
  rowDebuff: Record<BattleRow, number>;
  deck: CardInstance[];
  hand: CardInstance[];
  grave: CardInstance[];
  board: Record<BattleRow, CardInstance[]>;
  reserve: { card: CardInstance; row: 'close' | 'ranged' } | null;
  fortification: ActiveFortification | null;
  fortificationDestroyed: boolean;
}

export interface BattleRoundResult {
  round: number;
  scores: Record<PlayerId, number>;
  winner: PlayerId | 'draw';
}

export interface BattleState {
  seed: number;
  rngState: number;
  round: number;
  phase: BattlePhase;
  activePlayer: PlayerId | null;
  nextStarter: PlayerId;
  terrainId: string;
  season: BattleSeason | null;
  roundResult: BattleRoundResult | null;
  weather: {
    frost: boolean;
    fog: boolean;
    rain: boolean;
  };
  pendingFortificationRetaliation: PendingFortificationRetaliation | null;
  sides: Record<PlayerId, BattleSideState>;
}

export interface BattleSideSetup {
  factionId: string;
  leaderId: string;
  deck?: readonly CardInstance[];
  hand?: readonly CardInstance[];
}

export interface CreateBattleStateInput {
  seed: number;
  terrainId: string;
  season?: BattleSeason | null;
  starter?: PlayerId;
  player: BattleSideSetup;
  ai: BattleSideSetup;
}

export type BattleAction = {
  type: 'FINISH_MULLIGAN';
  actor: 'player';
  swapHandCardUids: readonly string[];
} | {
  type: 'PASS';
  actor: PlayerId;
} | {
  type: 'USE_LEADER';
  actor: PlayerId;
} | {
  type: 'CHOOSE_ORDER';
  actor: PlayerId;
  order: BattleOrder;
} | {
  type: 'USE_MANEUVER';
  actor: PlayerId;
  operation: {
    type: 'move';
    cardUid: string;
    toRow: BattleRow;
  } | {
    type: 'exchange';
    handCardUid: string;
    deckCardUid: string;
  };
} | {
  type: 'ADJUST_MORALE';
  actor: PlayerId;
  target: PlayerId;
  row: BattleRow;
  delta: number;
} | {
  type: 'DEAL_DAMAGE';
  actor: PlayerId;
  target: PlayerId;
  row: BattleRow;
  cardUid: string;
  amount: number;
  source?: DamageSource;
  fromSiegeEffect?: boolean;
  fromArtillery?: boolean;
  fromExplosion?: boolean;
  bypassFortification?: boolean;
  retaliationTargetUid?: string;
} | {
  type: 'DEAL_ROW_DAMAGE';
  actor: PlayerId;
  target: PlayerId;
  row: BattleRow;
  cardUids: readonly string[];
  amount: number;
  source?: DamageSource;
  fromSiegeEffect?: boolean;
  fromExplosion?: boolean;
  bypassFortification?: boolean;
  retaliationTargetUid?: string;
} | {
  type: 'GAIN_POWDER';
  actor: PlayerId;
  sourceCardUid: string;
} | {
  type: 'FIRE_ARTILLERY';
  actor: PlayerId;
  sourceCardUid: string;
  target: PlayerId;
  row?: BattleRow;
  cardUid?: string;
  targetFortification?: boolean;
  retaliationTargetUid?: string;
} | {
  type: 'RESOLVE_FORTIFICATION_RETALIATION';
  actor: PlayerId;
  targetCardUid: string;
} | {
  type: 'PLAY_CARD';
  actor: PlayerId;
  cardUid: string;
  row: BattleRow;
  spendFireBoost?: boolean;
  salwaTargetUid?: string;
  targetCardUid?: string;
  targetCardUids?: string[];
  targetPosition?: number;
  targetPositions?: number[];
  discardCardUid?: string;
  swapHandCardUid?: string;
  marketChoice?: 'powder' | 'scout';
  portChoice?: 'powder' | 'exchange' | 'skip';
  retaliationTargetUid?: string;
} | {
  type: 'END_ROUND';
} | {
  type: 'START_NEXT_ROUND';
};

export type BattleEvent =
  | { type: 'mulligan-finished'; actor: 'player'; swapped: number }
  | { type: 'side-passed'; actor: PlayerId; round: number }
  | {
      type: 'card-played';
      actor: PlayerId;
      cardUid: string;
      definitionId: string;
      row: BattleRow;
    }
  | {
      type: 'morale-changed';
      actor: PlayerId;
      target: PlayerId;
      row: BattleRow;
      delta: number;
      morale: number;
    }
  | {
      type: 'damage-applied';
      actor: PlayerId;
      target: PlayerId;
      row: BattleRow;
      cardUid: string;
      amount: number;
    }
  | {
      type: 'unit-died';
      target: PlayerId;
      row: BattleRow;
      cardUid: string;
    }
  | { type: 'logistics-exploded'; actor: PlayerId; cardUid: string; damage: number; targets: string[]; fireReset: boolean }
  | {
      type: 'fire-changed';
      actor: PlayerId;
      delta: number;
      fireTokens: number;
      reason:
        | 'close-boost'
        | 'unit-played'
        | 'hist-conde'
        | 'hist-cabinet-noir'
        | 'logistics';
    }
  | {
      type: 'powder-changed';
      actor: PlayerId;
      delta: number;
      powder: number;
      overflow?: boolean;
      reason?: 'round-start' | 'salwa' | 'shot' | 'logistics' | 'fortification';
    }
  | {
      type: 'fortification-played';
      actor: PlayerId;
      cardUid: string;
      definitionId: string;
      defense: number;
    }
  | {
      type: 'fortification-damaged';
      actor: PlayerId;
      target: PlayerId;
      cardUid: string;
      definitionId: string;
      amount: number;
      defenseBefore: number;
      defenseAfter: number;
      maxDefense: number;
      intercepted: boolean;
      areaEffect?: boolean;
      targetCardUid?: string;
      targetRow?: BattleRow;
    }
  | {
      type: 'fortification-destroyed';
      actor: PlayerId;
      target: PlayerId;
      cardUid: string;
      definitionId: string;
      intercepted: boolean;
      targetCardUid?: string;
      targetRow?: BattleRow;
    }
  | {
      type: 'fortification-regenerated';
      actor: PlayerId;
      cardUid: string;
      definitionId: string;
      defense: number;
      maxDefense: number;
    }
  | {
      type: 'fortification-retaliation-missed';
      owner: PlayerId;
      definitionId: string;
    }
  | {
      type: 'fortification-retaliation-pending';
      owner: PlayerId;
      chooser: PlayerId;
      candidateUids: string[];
    }
  | {
      type: 'card-swapped-with-deck';
      actor: PlayerId;
      returnedCardUid: string;
      drawnCardUid: string;
    }
  | {
      type: 'order-selected';
      actor: PlayerId;
      order: BattleOrder;
    }
  | {
      type: 'leader-used';
      actor: PlayerId;
      leaderId: string;
    }
  | {
      type: 'order-triggered';
      actor: PlayerId;
      order: BattleOrder;
    }
  | {
      type: 'card-moved';
      actor: PlayerId;
      cardUid: string;
      fromRow: BattleRow;
      toRow: BattleRow;
    }
  | {
      type: 'cards-exchanged';
      actor: PlayerId;
      handCardUid: string;
      deckCardUid: string;
    }
  | {
      type: 'reserve-set';
      actor: PlayerId;
      row: 'close' | 'ranged';
    }
  | {
      type: 'reserve-revealed';
      actor: PlayerId;
      row: 'close' | 'ranged';
      cardUid: string;
    }
  | {
      type: 'weather-changed';
      actor: PlayerId;
      weather: BattleState['weather'];
    }
  | {
      type: 'horn-activated';
      actor: PlayerId;
      row: BattleRow;
    }
  | {
      type: 'horn-broken';
      actor: PlayerId;
      target: PlayerId;
      row: BattleRow;
    }
  | {
      type: 'row-debuff-changed';
      actor: PlayerId;
      target: PlayerId;
      row: BattleRow;
      delta: number;
      rowDebuff: number;
    }
  | {
      type: 'card-returned';
      actor: PlayerId;
      cardUid: string;
    }
  | {
      type: 'card-discarded';
      actor: PlayerId;
      cardUid: string;
    }
  | {
      type: 'card-boosted';
      actor: PlayerId;
      row: BattleRow;
      cardUid: string;
      delta: number;
    }
  | {
      type: 'cards-drawn';
      actor: PlayerId;
      count: number;
      cardUids: string[];
    }
  | {
      type: 'hand-card-revealed';
      actor: PlayerId;
      target: PlayerId;
      cardUid: string;
    }
  | {
      type: 'scout-revealed';
      actor: PlayerId;
      target: PlayerId;
      handCardUids: string[];
      reserve: { cardUid: string; row: 'close' | 'ranged' } | null;
    }
  | {
      type: 'spy-placed';
      actor: PlayerId;
      target: PlayerId;
      row: BattleRow;
      cardUid: string;
    }
  | {
      type: 'unit-captured';
      actor: PlayerId;
      from: PlayerId;
      row: BattleRow;
      cardUid: string;
    }
  | {
      type: 'unit-revived';
      actor: PlayerId;
      row: BattleRow;
      cardUid: string;
    }
  | { type: 'round-pending'; round: number }
  | {
      type: 'boar-helped';
      actor: PlayerId;
      cardUid: string;
      points: number;
    }
  | { type: 'boar-fled'; actor: PlayerId; cardUid: string }
  | {
      type: 'round-resolved';
      round: number;
      scores: Record<PlayerId, number>;
      winner: PlayerId | 'draw';
      gems: Record<PlayerId, number>;
      matchOver: boolean;
    }
  | { type: 'round-ended'; round: number }
  | {
      type: 'round-started';
      round: number;
      starter: PlayerId;
      drawnCardUids: Record<PlayerId, string | null>;
    };

export interface BattleActionResult {
  state: BattleState;
  events: BattleEvent[];
}

export type BattleActionErrorCode =
  | 'INVALID_SETUP'
  | 'INVALID_PHASE'
  | 'NOT_ACTIVE_PLAYER'
  | 'ALREADY_PASSED'
  | 'CARD_NOT_IN_HAND'
  | 'CARD_EFFECT_REQUIRED'
  | 'INVALID_ROW'
  | 'INVALID_MORALE_DELTA'
  | 'CARD_NOT_ON_BOARD'
  | 'INVALID_DAMAGE_AMOUNT'
  | 'INVALID_FIRE_SPEND'
  | 'INVALID_POWDER_SOURCE'
  | 'INSUFFICIENT_POWDER'
  | 'INVALID_POWDER_TARGET'
  | 'ORDER_ALREADY_USED'
  | 'ORDER_ALREADY_SELECTED'
  | 'ORDER_SELECTION_CLOSED'
  | 'INVALID_ORDER_TARGET'
  | 'ORDER_NOT_AVAILABLE'
  | 'LEADER_NOT_AVAILABLE'
  | 'INVALID_MANEUVER'
  | 'CARD_NOT_IN_DECK'
  | 'FORTIFICATION_ALREADY_ACTIVE'
  | 'FORTIFICATION_ALREADY_DESTROYED'
  | 'INVALID_RETALIATION_TARGET';

export class BattleActionError extends Error {
  constructor(
    public readonly code: BattleActionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BattleActionError';
  }
}

const cardDefinitionIds = new Set(CARD_DEFINITIONS.map((card) => card.id));
const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);
const factionDefinitions = new Map(
  FACTION_DEFINITIONS.map((faction) => [faction.id, faction]),
);
const terrainIds = new Set(TERRAIN_DEFINITIONS.map((terrain) => terrain.id));
const leaderHornRows: Partial<Record<string, BattleRow>> = {
  pl_l1: 'close',
  fr_l2: 'ranged',
  es_l1: 'ranged',
  os_l1: 'siege',
};
const supportedLeaderIds = new Set([
  ...Object.keys(leaderHornRows),
  'pl_l2',
  'fr_l1',
  'es_l2',
  'os_l2',
  'br_l1',
  'br_l2',
  'br_l3',
  'br_l4',
  'br_l5',
]);

function assertSeed(seed: number): void {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError('Battle seed must be an unsigned 32-bit integer');
  }
}

function copyInstances(instances: readonly CardInstance[]): CardInstance[] {
  return instances.map((instance) => ({ ...instance }));
}

function createSideState(
  setup: BattleSideSetup,
  seenUids: Set<string>,
  startingPowder: number,
): BattleSideState {
  const faction = factionDefinitions.get(setup.factionId);
  if (!faction || !faction.leaders.some((leader) => leader.id === setup.leaderId)) {
    throw new BattleActionError(
      'INVALID_SETUP',
      `Invalid faction or commander: ${setup.factionId}/${setup.leaderId}`,
    );
  }

  const deck = setup.deck ?? [];
  const hand = setup.hand ?? [];
  for (const instance of [...deck, ...hand]) {
    if (
      !instance.uid ||
      !cardDefinitionIds.has(instance.definitionId) ||
      !Number.isFinite(instance.damage) ||
      !Number.isFinite(instance.bonus) ||
      (instance.terrainPenalty !== undefined &&
        !Number.isFinite(instance.terrainPenalty)) ||
      seenUids.has(instance.uid)
    ) {
      throw new BattleActionError(
        'INVALID_SETUP',
        `Invalid or duplicate card instance: ${instance.uid}`,
      );
    }

    seenUids.add(instance.uid);
  }

  return {
    factionId: setup.factionId,
    leaderId: setup.leaderId,
    leaderUsed: false,
    gems: 2,
    passed: false,
    firstCloseDone: false,
    firstSiegeDmgReduced: false,
    vaubanShieldUsed: false,
    playedSiegeThisRound: false,
    unitDiedThisRound: false,
    horn: { close: false, ranged: false, siege: false },
    fireTokens: 0,
    powder: startingPowder,
    artilleryShotUsedRound: false,
    ordersUsed: { natarcie: false, salwa: false, manewr: false },
    activeOrder: null,
    orderTriggered: false,
    morale: { close: 0, ranged: 0, siege: 0 },
    rowDebuff: { close: 0, ranged: 0, siege: 0 },
    deck: copyInstances(deck).map((instance) => {
      const definition = cardDefinitions.get(instance.definitionId);
      return definition?.artillery
        ? { ...instance, charges: instance.charges ?? definition.charges }
        : instance;
    }),
    hand: copyInstances(hand).map((instance) => {
      const definition = cardDefinitions.get(instance.definitionId);
      return definition?.artillery
        ? { ...instance, charges: instance.charges ?? definition.charges }
        : instance;
    }),
    grave: [],
    board: { close: [], ranged: [], siege: [] },
    reserve: null,
    fortification: null,
    fortificationDestroyed: false,
  };
}

export function canFortificationIntercept(
  fortificationId: string,
  source: DamageSource,
  row: BattleRow,
  bypassFortification = false,
): boolean {
  if (bypassFortification) return false;
  if (source === 'melee') {
    return fortificationId === 'hist_es_tercio_szyk' && row === 'close';
  }
  return true;
}

export function createBattleState(input: CreateBattleStateInput): BattleState {
  assertSeed(input.seed);
  const starter = input.starter ?? 'player';
  if (!terrainIds.has(input.terrainId)) {
    throw new BattleActionError(
      'INVALID_SETUP',
      `Unknown battle terrain: ${input.terrainId}`,
    );
  }

  const seenUids = new Set<string>();
  const startingPowder = 1;
  const player = createSideState(input.player, seenUids, startingPowder);
  const ai = createSideState(input.ai, seenUids, startingPowder);

  return {
    seed: input.seed,
    rngState: input.seed,
    round: 1,
    phase: starter === 'player' ? 'PLAYER_TURN' : 'AI_TURN',
    activePlayer: starter,
    nextStarter: starter,
    terrainId: input.terrainId,
    season: input.season ?? null,
    roundResult: null,
    weather: { frost: false, fog: false, rain: false },
    pendingFortificationRetaliation: null,
    sides: { player, ai },
  };
}

export function getMulliganLimit(state: BattleState): number {
  return Math.min(2, state.sides.player.hand.length, state.sides.player.deck.length);
}

function turnPhase(actor: PlayerId): BattlePhase {
  return actor === 'player' ? 'PLAYER_TURN' : 'AI_TURN';
}

export function canUseLeader(state: BattleState, actor: PlayerId): boolean {
  const side = state.sides[actor];
  if (
    state.activePlayer !== actor ||
    state.phase !== turnPhase(actor) ||
    side.passed ||
    side.leaderUsed ||
    !supportedLeaderIds.has(side.leaderId)
  ) {
    return false;
  }

  return true;
}

export function availableManeuverActions(
  state: BattleState,
  actor: PlayerId,
): Extract<BattleAction, { type: 'USE_MANEUVER' }>[] {
  const side = state.sides[actor];
  if (
    state.activePlayer !== actor ||
    state.phase !== turnPhase(actor) ||
    side.passed ||
    side.activeOrder !== 'manewr' ||
    side.orderTriggered
  ) {
    return [];
  }

  const actions: Extract<BattleAction, { type: 'USE_MANEUVER' }>[] = [];
  const boardRows = ['close', 'ranged', 'siege'] as const;
  for (const fromRow of boardRows) {
    for (const card of side.board[fromRow]) {
      const definition = cardDefinitions.get(card.definitionId);
      if (
        !definition ||
        definition.hero ||
        definition.special ||
        definition.traitor ||
        definition.immovable ||
        definition.ability === 'spy'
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
        actions.push({
          type: 'USE_MANEUVER',
          actor,
          operation: { type: 'move', cardUid: card.uid, toRow },
        });
      }
    }
  }

  const deckCard = side.deck.at(-1);
  if (deckCard) {
    for (const card of side.hand) {
      actions.push({
        type: 'USE_MANEUVER',
        actor,
        operation: {
          type: 'exchange',
          handCardUid: card.uid,
          deckCardUid: deckCard.uid,
        },
      });
    }
  }
  return actions;
}

function findOwnedCard(
  side: BattleSideState,
  cardUid: string,
): CardInstance | undefined {
  return (
    side.hand.find((instance) => instance.uid === cardUid) ??
    Object.values(side.board)
      .flat()
      .find((instance) => instance.uid === cardUid)
  );
}

function prepareSideForNextRound(
  side: BattleSideState,
  nextRound: number,
): {
  side: BattleSideState;
  drawnCardUid: string | null;
  regeneratedFortification: ActiveFortification | null;
} {
  const discarded = Object.values(side.board)
    .flat()
    .map((instance) => ({ ...instance, damage: 0, bonus: 0 }));
  const deck = [...side.deck];
  const nextCard = deck.pop();
  let fortification = side.fortification ? { ...side.fortification } : null;
  let regeneratedFortification: ActiveFortification | null = null;
  if (
    fortification &&
    fortification.definitionId === 'hist_fr_linie_vaubana' &&
    fortification.playedRound < nextRound &&
    fortification.defense < fortification.maxDefense
  ) {
    fortification = {
      ...fortification,
      defense: Math.min(fortification.maxDefense, fortification.defense + 1),
    };
    regeneratedFortification = fortification;
  }

  return {
    side: {
      ...side,
      passed: false,
      firstCloseDone: false,
      firstSiegeDmgReduced: false,
      vaubanShieldUsed: false,
      playedSiegeThisRound: false,
      unitDiedThisRound: false,
      horn: { close: false, ranged: false, siege: false },
      fireTokens: 0,
      activeOrder: null,
      orderTriggered: false,
      powder: Math.min(3, side.powder + 1),
      artilleryShotUsedRound: false,
      morale: { close: 0, ranged: 0, siege: 0 },
      rowDebuff: { close: 0, ranged: 0, siege: 0 },
      deck,
      hand: nextCard ? [...side.hand, { ...nextCard }] : [...side.hand],
      grave: [...side.grave, ...discarded],
      board: { close: [], ranged: [], siege: [] },
      reserve: null,
      fortification,
    },
    drawnCardUid: nextCard?.uid ?? null,
    regeneratedFortification,
  };
}

function resolveDamageSource(action: {
  source?: DamageSource;
  fromArtillery?: boolean;
  fromExplosion?: boolean;
  fromSiegeEffect?: boolean;
}): DamageSource {
  if (action.source) return action.source;
  if (action.fromArtillery || action.fromSiegeEffect) return 'artillery';
  if (action.fromExplosion) return 'explosion';
  return 'other';
}

function applyDamageToFortification(
  state: BattleState,
  actor: PlayerId,
  target: PlayerId,
  amount: number,
  options: {
    intercepted: boolean;
    areaEffect?: boolean;
    targetCardUid?: string;
    targetRow?: BattleRow;
    retaliationTargetUid?: string;
    resumeActivePlayer?: PlayerId;
  },
): BattleActionResult {
  const targetSide = state.sides[target];
  const fort = targetSide.fortification;
  if (!fort || amount <= 0) return { state, events: [] };

  const defenseBefore = fort.defense;
  const defenseAfter = Math.max(0, defenseBefore - amount);
  const destroyed = defenseAfter <= 0;
  const reportedAmount = options.areaEffect && defenseBefore < amount ? defenseBefore : amount;
  const events: BattleEvent[] = [
    {
      type: 'fortification-damaged',
      actor,
      target,
      cardUid: fort.uid,
      definitionId: fort.definitionId,
      amount: reportedAmount,
      defenseBefore,
      defenseAfter,
      maxDefense: fort.maxDefense,
      intercepted: options.intercepted,
      ...(options.areaEffect ? { areaEffect: true } : {}),
      ...(options.targetCardUid ? { targetCardUid: options.targetCardUid } : {}),
      ...(options.targetRow ? { targetRow: options.targetRow } : {}),
    },
  ];

  let nextState: BattleState = {
    ...state,
    sides: {
      ...state.sides,
      [target]: {
        ...targetSide,
        fortification: destroyed ? null : { ...fort, defense: defenseAfter },
        fortificationDestroyed: targetSide.fortificationDestroyed || destroyed,
        grave: destroyed
          ? [
              ...targetSide.grave,
              { uid: fort.uid, definitionId: fort.definitionId, damage: 0, bonus: 0 },
            ]
          : targetSide.grave,
      },
    },
  };

  if (!destroyed) {
    return { state: nextState, events };
  }

  events.push({
    type: 'fortification-destroyed',
    actor,
    target,
    cardUid: fort.uid,
    definitionId: fort.definitionId,
    intercepted: options.intercepted,
    ...(options.targetCardUid ? { targetCardUid: options.targetCardUid } : {}),
    ...(options.targetRow ? { targetRow: options.targetRow } : {}),
  });

  if (fort.definitionId === 'hist_pl_jasna_gora') {
    const ownerSide = nextState.sides[target];
    const before = ownerSide.morale.close;
    const morale = Math.max(-2, Math.min(2, before + 1));
    const delta = morale - before;
    if (delta !== 0) {
      nextState = {
        ...nextState,
        sides: {
          ...nextState.sides,
          [target]: {
            ...ownerSide,
            morale: { ...ownerSide.morale, close: morale },
          },
        },
      };
      events.push({
        type: 'morale-changed',
        actor: target,
        target,
        row: 'close',
        delta,
        morale,
      });
    }
  } else if (fort.definitionId === 'hist_os_tabor_janczarski') {
    const enemy: PlayerId = target === 'player' ? 'ai' : 'player';
    const closeCandidates = nextState.sides[enemy].board.close.filter((instance) => {
      const def = cardDefinitions.get(instance.definitionId);
      return def && !def.hero && !def.special && !def.traitor;
    });
    if (closeCandidates.length === 0) {
      events.push({
        type: 'fortification-retaliation-missed',
        owner: target,
        definitionId: fort.definitionId,
      });
    } else {
      const maxStr = Math.max(
        ...closeCandidates.map((card) =>
          scoreBattleCard(nextState, enemy, 'close', card),
        ),
      );
      const tied = closeCandidates.filter(
        (card) => scoreBattleCard(nextState, enemy, 'close', card) === maxStr,
      );
      const chosen =
        tied.length === 1
          ? tied[0]
          : options.retaliationTargetUid
            ? tied.find((card) => card.uid === options.retaliationTargetUid)
            : undefined;
      if (chosen) {
        const retaliation = applyUnitDamageInternal(nextState, {
          actor: target,
          target: enemy,
          row: 'close',
          cardUid: chosen.uid,
          amount: 2,
          source: 'ranged',
        });
        nextState = retaliation.state;
        events.push(...retaliation.events);
      } else {
        const candidateUids = tied.map((card) => card.uid);
        const chooser = actor;
        nextState = {
          ...nextState,
          pendingFortificationRetaliation: {
            owner: target,
            chooser,
            targetSide: enemy,
            row: 'close',
            damage: 2,
            candidateUids,
            resumeActivePlayer: options.resumeActivePlayer ?? state.activePlayer ?? chooser,
          },
        };
        events.push({
          type: 'fortification-retaliation-pending',
          owner: target,
          chooser,
          candidateUids,
        });
      }
    }
  }

  return { state: nextState, events };
}

function applyUnitDamageInternal(
  state: BattleState,
  params: {
    actor: PlayerId;
    target: PlayerId;
    row: BattleRow;
    cardUid: string;
    amount: number;
    source?: DamageSource;
    fromSiegeEffect?: boolean;
    fromArtillery?: boolean;
    fromExplosion?: boolean;
    bypassFortification?: boolean;
    retaliationTargetUid?: string;
    resumeActivePlayer?: PlayerId;
  },
): BattleActionResult {
  if (!Number.isFinite(params.amount)) {
    throw new BattleActionError(
      'INVALID_DAMAGE_AMOUNT',
      `Damage amount must be finite: ${params.amount}`,
    );
  }
  if (params.amount <= 0) return { state, events: [] };

  const sides = { ...state.sides };
  let targetState = sides[params.target];
  const rowCards = targetState.board[params.row];
  const cardIndex = rowCards.findIndex(
    (instance) => instance.uid === params.cardUid,
  );
  if (cardIndex < 0) {
    throw new BattleActionError(
      'CARD_NOT_ON_BOARD',
      `Card instance ${params.cardUid} is not in ${params.target}'s ${params.row} row`,
    );
  }

  const targetCard = rowCards[cardIndex];
  const definition = cardDefinitions.get(targetCard.definitionId);
  if (!definition) {
    throw new BattleActionError(
      'INVALID_SETUP',
      `Unknown card definition: ${targetCard.definitionId}`,
    );
  }
  if (
    (definition.hero && !params.fromArtillery && !params.fromExplosion) ||
    definition.special ||
    definition.traitor
  ) {
    return { state, events: [] };
  }

  const source = resolveDamageSource(params);
  if (
    targetState.fortification &&
    canFortificationIntercept(
      targetState.fortification.definitionId,
      source,
      params.row,
      params.bypassFortification === true,
    )
  ) {
    return applyDamageToFortification(state, params.actor, params.target, params.amount, {
      intercepted: true,
      targetCardUid: params.cardUid,
      targetRow: params.row,
      retaliationTargetUid: params.retaliationTargetUid,
      resumeActivePlayer: params.resumeActivePlayer,
    });
  }

  let amount = params.amount;
  if (
    params.fromSiegeEffect &&
    state.terrainId === 'fortress' &&
    !sides[params.actor].firstSiegeDmgReduced
  ) {
    amount = Math.max(0, amount - 1);
    sides[params.actor] = {
      ...sides[params.actor],
      firstSiegeDmgReduced: true,
    };
  }

  targetState = sides[params.target];
  if (params.row === 'ranged') {
    const hasScreen = targetState.board.close.some((instance) => {
      const screenDefinition = cardDefinitions.get(instance.definitionId);
      return screenDefinition?.subTags?.some((tag) =>
        ['piechota', 'pikinierzy', 'oslona'].includes(tag),
      );
    });
    if (hasScreen) amount = Math.max(0, amount - 1);
    if (state.terrainId === 'forest') amount = Math.max(0, amount - 1);
  }

  if (
    params.row === 'siege' &&
    !targetState.vaubanShieldUsed &&
    targetState.board.siege.some(
      (instance) =>
        cardDefinitions.get(instance.definitionId)?.ability === 'hist_vauban',
    )
  ) {
    amount = Math.max(0, amount - 2);
    targetState = { ...targetState, vaubanShieldUsed: true };
    sides[params.target] = targetState;
  }

  const damage = targetCard.damage + amount;
  if (!Number.isFinite(damage)) {
    throw new BattleActionError(
      'INVALID_DAMAGE_AMOUNT',
      `Damage exceeds the supported range for ${params.cardUid}`,
    );
  }
  const damagedCard = { ...targetCard, damage };
  const bondCount =
    definition.ability === 'bond' && definition.bondKey
      ? rowCards.filter((instance) => {
          const bondedDefinition = cardDefinitions.get(instance.definitionId);
          return (
            bondedDefinition?.ability === 'bond' &&
            bondedDefinition.bondKey === definition.bondKey
          );
        }).length
      : 0;
  const baseStrength = definition.str * (bondCount > 1 ? bondCount : 1);
  const killed =
    baseStrength +
      damagedCard.bonus +
      (damagedCard.terrainPenalty ?? 0) -
      damagedCard.damage <=
    0;
  const events: BattleEvent[] = [
    {
      type: 'damage-applied',
      actor: params.actor,
      target: params.target,
      row: params.row,
      cardUid: params.cardUid,
      amount,
    },
  ];
  let updatedRow: CardInstance[];
  let grave = targetState.grave;

  if (killed) {
    targetState = { ...targetState, unitDiedThisRound: true };
    const deceased = {
      ...damagedCard,
      damage: 0,
      bonus: 0,
      terrainPenalty: 0,
    };
    updatedRow = rowCards.filter((_, index) => index !== cardIndex);
    grave = [...grave, deceased];
    events.push({
      type: 'unit-died',
      target: params.target,
      row: params.row,
      cardUid: params.cardUid,
    });
    if (definition.ability === 'hist_kociol') {
      let morale = targetState.morale;
      for (const row of ['close', 'ranged'] as const) {
        const current = morale[row];
        const next = Math.max(-2, current - 1);
        if (next === current) continue;

        morale = { ...morale, [row]: next };
        events.push({
          type: 'morale-changed',
          actor: params.actor,
          target: params.target,
          row,
          delta: next - current,
          morale: next,
        });
      }
      targetState = { ...targetState, morale };
    }
  } else {
    updatedRow = rowCards.map((instance, index) =>
      index === cardIndex ? damagedCard : instance,
    );
  }

  const damageState: BattleState = {
    ...state,
    sides: {
      ...sides,
      [params.target]: {
        ...targetState,
        grave,
        board: { ...targetState.board, [params.row]: updatedRow },
      },
    },
  };
  if (killed && definition.logistics && definition.explosionDamage && !params.fromExplosion) {
    const targets = damageState.sides[params.target].board[params.row]
      .filter((candidate) => candidate.uid !== params.cardUid)
      .map((candidate) => candidate.uid);
    const explosionResult = applyRowDamageInternal(damageState, {
      actor: params.actor,
      target: params.target,
      row: params.row,
      cardUids: targets,
      amount: definition.explosionDamage,
      source: 'explosion',
      fromExplosion: true,
      retaliationTargetUid: params.retaliationTargetUid,
      resumeActivePlayer: params.resumeActivePlayer,
    });
    let explodedState = explosionResult.state;
    const explosionEvents = explosionResult.events;
    const damagedTargets = explosionEvents
      .filter((event): event is Extract<BattleEvent, { type: 'damage-applied' }> => event.type === 'damage-applied')
      .map((event) => event.cardUid);
    const owner = explodedState.sides[params.target];
    const fireReset = definition.id === 'hist_os_cebeci' && owner.fireTokens > 0;
    if (fireReset) {
      explodedState = {
        ...explodedState,
        sides: {
          ...explodedState.sides,
          [params.target]: { ...owner, fireTokens: 0 },
        },
      };
    }
    return {
      state: explodedState,
      events: [
        ...events,
        {
          type: 'logistics-exploded',
          actor: params.target,
          cardUid: params.cardUid,
          damage: definition.explosionDamage,
          targets: damagedTargets,
          fireReset,
        },
        ...explosionEvents,
        ...(fireReset
          ? [
              {
                type: 'fire-changed' as const,
                actor: params.target,
                delta: -owner.fireTokens,
                fireTokens: 0,
                reason: 'logistics' as const,
              },
            ]
          : []),
      ],
    };
  }
  return { state: damageState, events };
}

function applyRowDamageInternal(
  state: BattleState,
  params: {
    actor: PlayerId;
    target: PlayerId;
    row: BattleRow;
    cardUids: readonly string[];
    amount: number;
    source?: DamageSource;
    fromSiegeEffect?: boolean;
    fromExplosion?: boolean;
    bypassFortification?: boolean;
    retaliationTargetUid?: string;
    resumeActivePlayer?: PlayerId;
  },
): BattleActionResult {
  if (!Number.isFinite(params.amount)) {
    throw new BattleActionError(
      'INVALID_DAMAGE_AMOUNT',
      `Damage amount must be finite: ${params.amount}`,
    );
  }
  if (params.amount <= 0 || params.cardUids.length === 0) {
    return { state, events: [] };
  }

  const validTargets = params.cardUids.filter((uid) => {
    const card = state.sides[params.target].board[params.row].find(
      (instance) => instance.uid === uid,
    );
    if (!card) return false;
    const def = cardDefinitions.get(card.definitionId);
    if (!def || def.special || def.traitor) return false;
    if (def.hero && !params.fromExplosion) return false;
    return true;
  });
  if (validTargets.length === 0) return { state, events: [] };

  let nextState = state;
  const events: BattleEvent[] = [];
  const source = resolveDamageSource(params);
  const targetSide = nextState.sides[params.target];

  if (
    targetSide.fortification &&
    canFortificationIntercept(
      targetSide.fortification.definitionId,
      source,
      params.row,
      params.bypassFortification === true,
    )
  ) {
    const wallAbsorbedAll = targetSide.fortification.defense >= params.amount;
    const fortResult = applyDamageToFortification(
      nextState,
      params.actor,
      params.target,
      params.amount,
      {
        intercepted: true,
        areaEffect: true,
        targetRow: params.row,
        retaliationTargetUid: params.retaliationTargetUid,
        resumeActivePlayer: params.resumeActivePlayer,
      },
    );
    nextState = fortResult.state;
    events.push(...fortResult.events);
    if (wallAbsorbedAll) {
      return { state: nextState, events };
    }
  }

  for (const uid of validTargets) {
    if (
      !nextState.sides[params.target].board[params.row].some(
        (instance) => instance.uid === uid,
      )
    ) {
      continue;
    }
    const result = applyUnitDamageInternal(nextState, {
      actor: params.actor,
      target: params.target,
      row: params.row,
      cardUid: uid,
      amount: params.amount,
      source: params.source,
      fromSiegeEffect: params.fromSiegeEffect,
      fromExplosion: params.fromExplosion,
      bypassFortification: params.bypassFortification,
      retaliationTargetUid: params.retaliationTargetUid,
      resumeActivePlayer: params.resumeActivePlayer,
    });
    nextState = result.state;
    events.push(...result.events);
  }

  return { state: nextState, events };
}

export function applyBattleAction(
  state: BattleState,
  action: BattleAction,
): BattleActionResult {
  if (action.type === 'FINISH_MULLIGAN') {
    if (state.phase !== 'MULLIGAN' || state.activePlayer !== 'player') {
      throw new BattleActionError(
        'INVALID_PHASE',
        `Cannot finish mulligan during phase ${state.phase}`,
      );
    }
    const side = state.sides.player;
    const uids = [...action.swapHandCardUids];
    if (new Set(uids).size !== uids.length || uids.length > getMulliganLimit(state)) {
      throw new BattleActionError('INVALID_MANEUVER', 'Invalid mulligan selection');
    }
    const deck = [...side.deck];
    const hand = [...side.hand];
    const returned: CardInstance[] = [];
    const events: BattleEvent[] = [];
    for (const uid of uids) {
      const index = hand.findIndex((card) => card.uid === uid);
      const replacement = deck.pop();
      if (index < 0 || !replacement) {
        throw new BattleActionError('INVALID_MANEUVER', 'Mulligan cards must come from the player hand and deck');
      }
      const [oldCard] = hand.splice(index, 1);
      if (!oldCard) throw new BattleActionError('INVALID_MANEUVER', 'Mulligan hand card was not found');
      returned.push(oldCard);
      hand.splice(index, 0, replacement);
      events.push({
        type: 'card-swapped-with-deck',
        actor: 'player',
        returnedCardUid: oldCard.uid,
        drawnCardUid: replacement.uid,
      });
    }
    if (returned.length > 0) {
      deck.unshift(...returned);
      for (let index = deck.length - 1; index > 0; index--) {
        const random = nextRandom(state.rngState);
        state = { ...state, rngState: random.nextState };
        const swapIndex = Math.floor(random.value * (index + 1));
        [deck[index], deck[swapIndex]] = [deck[swapIndex]!, deck[index]!];
      }
    }
    return {
      state: {
        ...state,
        phase: state.nextStarter === 'player' ? 'PLAYER_TURN' : 'AI_TURN',
        activePlayer: state.nextStarter,
        sides: { ...state.sides, player: { ...side, hand, deck } },
      },
      events: [...events, { type: 'mulligan-finished', actor: 'player', swapped: uids.length }],
    };
  }
  if (action.type === 'END_ROUND') {
    if (state.phase !== 'ROUND_PENDING') {
      throw new BattleActionError(
        'INVALID_PHASE',
        `Cannot end the round during phase ${state.phase}`,
      );
    }

    const sides = { ...state.sides };
    const events: BattleEvent[] = [];
    for (const actor of ['player', 'ai'] as const) {
      const side = sides[actor];
      if (!side.reserve) continue;
      const { card, row } = side.reserve;
      const definition = cardDefinitions.get(card.definitionId);
      const marksFirstClose =
        row === 'close' && !side.firstCloseDone && definition?.hero !== true;
      const revealedCard =
        marksFirstClose &&
        state.terrainId === 'river' &&
        definition?.hero !== true
          ? { ...card, terrainPenalty: -2 }
          : card;
      sides[actor] = {
        ...side,
        reserve: null,
        firstCloseDone: side.firstCloseDone || marksFirstClose,
        board: {
          ...side.board,
          [row]: [...side.board[row], revealedCard],
        },
      };
      events.push({
        type: 'reserve-revealed',
        actor,
        row,
        cardUid: card.uid,
      });
    }

    let resolvedState: BattleState = {
      ...state,
      phase: 'ROUND_END',
      activePlayer: null,
      roundResult: null,
      sides,
    };
    const baseScores = {
      player: scoreBattleSide(resolvedState, 'player'),
      ai: scoreBattleSide(resolvedState, 'ai'),
    };
    const countedDzikUids = new Set<string>();

    for (const actor of ['player', 'ai'] as const) {
      const side = resolvedState.sides[actor];
      const boar = side.board.close.find(
        (instance) =>
          cardDefinitions.get(instance.definitionId)?.ability === 'hist_dzik',
      );
      if (!boar) continue;

      const opponent = actor === 'player' ? 'ai' : 'player';
      const difference = baseScores[actor] - baseScores[opponent];
      if (difference < 0 && difference >= -5) {
        countedDzikUids.add(boar.uid);
        events.push({
          type: 'boar-helped',
          actor,
          cardUid: boar.uid,
          points: scoreBattleCard(
            resolvedState,
            actor,
            'close',
            boar,
            { includeDzik: true },
          ),
        });
      } else if (difference > 0) {
        resolvedState = {
          ...resolvedState,
          sides: {
            ...resolvedState.sides,
            [actor]: {
              ...side,
              board: {
                ...side.board,
                close: side.board.close.filter(
                  (instance) => instance.uid !== boar.uid,
                ),
              },
              grave: [
                ...side.grave,
                { ...boar, damage: 0, bonus: 0, terrainPenalty: 0 },
              ],
            },
          },
        };
        events.push({ type: 'boar-fled', actor, cardUid: boar.uid });
      } else if (difference === 0) {
        const updatedSides = { ...resolvedState.sides };
        for (const target of ['player', 'ai'] as const) {
          const targetSide = updatedSides[target];
          const morale = Math.max(-2, targetSide.morale.close - 1);
          if (morale === targetSide.morale.close) continue;
          updatedSides[target] = {
            ...targetSide,
            morale: { ...targetSide.morale, close: morale },
          };
          events.push({
            type: 'morale-changed',
            actor,
            target,
            row: 'close',
            delta: morale - targetSide.morale.close,
            morale,
          });
        }
        resolvedState = { ...resolvedState, sides: updatedSides };
      }
    }

    const scores = {
      player: scoreBattleSide(resolvedState, 'player', {
        includeDzikUids: countedDzikUids,
      }),
      ai: scoreBattleSide(resolvedState, 'ai', {
        includeDzikUids: countedDzikUids,
      }),
    };
    const winner = getBattleWinner(resolvedState, scores);
    const resolvedSides = { ...resolvedState.sides };
    if (winner === 'player') {
      resolvedSides.ai = { ...resolvedSides.ai, gems: resolvedSides.ai.gems - 1 };
    } else if (winner === 'ai') {
      resolvedSides.player = {
        ...resolvedSides.player,
        gems: resolvedSides.player.gems - 1,
      };
    } else {
      resolvedSides.player = {
        ...resolvedSides.player,
        gems: resolvedSides.player.gems - 1,
      };
      resolvedSides.ai = { ...resolvedSides.ai, gems: resolvedSides.ai.gems - 1 };
    }

    if (winner !== 'draw') {
      const winningSide = resolvedSides[winner];
      if (winningSide.factionId === 'poland') {
        const deck = [...winningSide.deck];
        const card = deck.pop();
        if (card) {
          resolvedSides[winner] = {
            ...winningSide,
            deck,
            hand: [...winningSide.hand, card],
          };
          events.push({
            type: 'cards-drawn',
            actor: winner,
            count: 1,
            cardUids: [card.uid],
          });
        }
      }
    }

    const gems = {
      player: resolvedSides.player.gems,
      ai: resolvedSides.ai.gems,
    };
    const matchOver = gems.player <= 0 || gems.ai <= 0;
    const roundResult = { round: state.round, scores, winner };
    events.push(
      { type: 'round-resolved', round: state.round, scores, winner, gems, matchOver },
      { type: 'round-ended', round: state.round },
    );

    return {
      state: {
        ...resolvedState,
        phase: matchOver ? 'MATCH_END' : 'ROUND_END',
        roundResult,
        sides: resolvedSides,
      },
      events,
    };
  }

  if (action.type === 'START_NEXT_ROUND') {
    if (state.phase !== 'ROUND_END' || !state.roundResult) {
      throw new BattleActionError(
        'INVALID_PHASE',
        `Cannot start a round during phase ${state.phase}`,
      );
    }

    const starter: PlayerId =
      state.roundResult.winner === 'ai' ? 'ai' : 'player';
    const round = state.round + 1;
    const playerReset = prepareSideForNextRound(state.sides.player, round);
    const aiReset = prepareSideForNextRound(state.sides.ai, round);
    const sides: Record<PlayerId, BattleSideState> = {
      player: playerReset.side,
      ai: aiReset.side,
    };

    const regenEvents: BattleEvent[] = [];
    for (const [actor, regen] of [
      ['player', playerReset.regeneratedFortification],
      ['ai', aiReset.regeneratedFortification],
    ] as const) {
      if (!regen) continue;
      regenEvents.push({
        type: 'fortification-regenerated',
        actor,
        cardUid: regen.uid,
        definitionId: regen.definitionId,
        defense: regen.defense,
        maxDefense: regen.maxDefense,
      });
    }

    return {
      state: {
        ...state,
        round,
        phase: turnPhase(starter),
        activePlayer: starter,
        nextStarter: starter,
        roundResult: null,
        weather: { frost: false, fog: false, rain: false },
        pendingFortificationRetaliation: null,
        sides,
      },
      events: [
        {
          type: 'round-started',
          round,
          starter,
          drawnCardUids: {
            player: playerReset.drawnCardUid,
            ai: aiReset.drawnCardUid,
          },
        },
        ...(['player', 'ai'] as const).flatMap((actor) => {
          const delta = sides[actor].powder - state.sides[actor].powder;
          return delta > 0 ? [{ type: 'powder-changed' as const, actor, delta, powder: sides[actor].powder, reason: 'round-start' as const }] : [];
        }),
        ...regenEvents,
      ],
    };
  }

  if (action.type === 'RESOLVE_FORTIFICATION_RETALIATION') {
    const pending = state.pendingFortificationRetaliation;
    if (!pending) {
      throw new BattleActionError(
        'INVALID_PHASE',
        'No pending fortification retaliation to resolve',
      );
    }
    if (action.actor !== pending.chooser) {
      throw new BattleActionError(
        'NOT_ACTIVE_PLAYER',
        `${action.actor} cannot resolve retaliation for ${pending.chooser}`,
      );
    }
    if (!pending.candidateUids.includes(action.targetCardUid)) {
      throw new BattleActionError(
        'INVALID_RETALIATION_TARGET',
        `Card ${action.targetCardUid} is not a tied retaliation target`,
      );
    }
    const clearedState: BattleState = {
      ...state,
      pendingFortificationRetaliation: null,
    };
    const damageResult = applyUnitDamageInternal(clearedState, {
      actor: pending.owner,
      target: pending.targetSide,
      row: pending.row,
      cardUid: action.targetCardUid,
      amount: pending.damage,
      source: 'ranged',
      resumeActivePlayer: pending.resumeActivePlayer,
    });
    const nextPending = damageResult.state.pendingFortificationRetaliation;
    const nextActor = nextPending ? nextPending.chooser : pending.resumeActivePlayer;
    return {
      state: {
        ...damageResult.state,
        activePlayer: nextActor,
        phase: turnPhase(nextActor),
      },
      events: damageResult.events,
    };
  }

  if (state.pendingFortificationRetaliation) {
    throw new BattleActionError(
      'INVALID_PHASE',
      'Pending fortification retaliation target must be selected first',
    );
  }

  if (state.phase !== 'PLAYER_TURN' && state.phase !== 'AI_TURN') {
    throw new BattleActionError(
      'INVALID_PHASE',
      `Cannot act during phase ${state.phase}`,
    );
  }
  if (state.activePlayer !== action.actor || state.phase !== turnPhase(action.actor)) {
    throw new BattleActionError(
      'NOT_ACTIVE_PLAYER',
      `${action.actor} cannot act while ${state.activePlayer} is active`,
    );
  }

  const actorState = state.sides[action.actor];
  if (actorState.passed) {
    throw new BattleActionError(
      'ALREADY_PASSED',
      `${action.actor} has already passed this round`,
    );
  }

  if (action.type === 'USE_LEADER') {
    if (!canUseLeader(state, action.actor)) {
      throw new BattleActionError(
        'LEADER_NOT_AVAILABLE',
        `Commander ${actorState.leaderId} cannot be used now`,
      );
    }

    const opponent: PlayerId = action.actor === 'player' ? 'ai' : 'player';
    const leaderId = actorState.leaderId;
    let nextState: BattleState = {
      ...state,
      sides: {
        ...state.sides,
        [action.actor]: { ...actorState, leaderUsed: true },
      },
    };
    const events: BattleEvent[] = [
      { type: 'leader-used', actor: action.actor, leaderId },
    ];
    const appendAction = (result: BattleActionResult): void => {
      nextState = result.state;
      events.push(...result.events);
    };
    const changeWeather = (weather: BattleState['weather']): void => {
      nextState = { ...nextState, weather };
      events.push({ type: 'weather-changed', actor: action.actor, weather });
    };
    const boostRow = (row: BattleRow): void => {
      const currentSide = nextState.sides[action.actor];
      const boosted = currentSide.board[row].map((instance) => {
        const definition = cardDefinitions.get(instance.definitionId);
        if (!definition || definition.hero) return instance;
        events.push({
          type: 'card-boosted',
          actor: action.actor,
          row,
          cardUid: instance.uid,
          delta: 2,
        });
        return { ...instance, bonus: instance.bonus + 2 };
      });
      nextState = {
        ...nextState,
        sides: {
          ...nextState.sides,
          [action.actor]: {
            ...currentSide,
            board: { ...currentSide.board, [row]: boosted },
          },
        },
      };
    };
    const damageTop = (count: number, amount: number, onlyRow?: BattleRow): void => {
      const targets = (['close', 'ranged', 'siege'] as const)
        .filter((row) => onlyRow === undefined || row === onlyRow)
        .flatMap((row) =>
          nextState.sides[opponent].board[row]
            .filter((instance) => {
              const definition = cardDefinitions.get(instance.definitionId);
              return definition && !definition.hero;
            })
            .map((instance) => ({ row, instance })),
        )
        .sort(
          (left, right) =>
            scoreBattleCard(
              nextState,
              opponent,
              right.row,
              right.instance,
            ) -
            scoreBattleCard(
              nextState,
              opponent,
              left.row,
              left.instance,
            ),
        )
        .slice(0, count);
      for (const { row, instance } of targets) {
        appendAction(
          applyUnitDamageInternal(nextState, {
            actor: action.actor,
            target: opponent,
            row,
            cardUid: instance.uid,
            amount,
            source: onlyRow === 'close' ? 'melee' : 'ranged',
          }),
        );
      }
    };
    const drawOne = (): void => {
      const currentSide = nextState.sides[action.actor];
      const deck = [...currentSide.deck];
      const card = deck.pop();
      if (!card) return;
      const hand = [...currentSide.hand, card];
      nextState = {
        ...nextState,
        sides: {
          ...nextState.sides,
          [action.actor]: { ...currentSide, deck, hand },
        },
      };
      events.push({
        type: 'cards-drawn',
        actor: action.actor,
        count: 1,
        cardUids: [card.uid],
      });
    };

    const hornRow = leaderHornRows[leaderId];
    if (hornRow) {
      const currentSide = nextState.sides[action.actor];
      nextState = {
        ...nextState,
        sides: {
          ...nextState.sides,
          [action.actor]: {
            ...currentSide,
            horn: { ...currentSide.horn, [hornRow]: true },
          },
        },
      };
      events.push({ type: 'horn-activated', actor: action.actor, row: hornRow });
    } else {
      switch (leaderId) {
        case 'pl_l2':
          changeWeather({ frost: false, fog: false, rain: false });
          boostRow('close');
          break;
        case 'fr_l1':
        case 'br_l4':
          drawOne();
          damageTop(2, 2);
          break;
        case 'es_l2':
          changeWeather({ ...nextState.weather, frost: true });
          damageTop(2, 2);
          break;
        case 'os_l2':
          changeWeather({ ...nextState.weather, rain: false });
          damageTop(2, 3);
          break;
        case 'br_l1':
          boostRow('close');
          damageTop(1, 2, 'close');
          break;
        case 'br_l2':
          boostRow('ranged');
          damageTop(1, 2);
          break;
        case 'br_l3':
          changeWeather({ ...nextState.weather, rain: false });
          boostRow('siege');
          break;
        case 'br_l5':
          changeWeather({ ...nextState.weather, fog: true });
          for (const row of ['close', 'ranged', 'siege'] as const) {
            const currentSide = nextState.sides[action.actor];
            const allies = currentSide.board[row].filter((instance) => {
              const definition = cardDefinitions.get(instance.definitionId);
              return definition && !definition.hero;
            });
            if (allies.length === 0) continue;
            const random = nextRandom(nextState.rngState);
            nextState = { ...nextState, rngState: random.nextState };
            const target = allies[Math.floor(random.value * allies.length)];
            if (!target) throw new RangeError('Could not select commander target');
            const board = currentSide.board[row].map((instance) =>
              instance.uid === target.uid
                ? { ...instance, bonus: instance.bonus + 2 }
                : instance,
            );
            nextState = {
              ...nextState,
              sides: {
                ...nextState.sides,
                [action.actor]: {
                  ...currentSide,
                  board: { ...currentSide.board, [row]: board },
                },
              },
            };
            events.push({
              type: 'card-boosted',
              actor: action.actor,
              row,
              cardUid: target.uid,
              delta: 2,
            });
          }
          break;
      }
    }

    const nextActor: PlayerId = state.sides[opponent].passed
      ? action.actor
      : opponent;
    if (nextState.pendingFortificationRetaliation) {
      const pending = {
        ...nextState.pendingFortificationRetaliation,
        resumeActivePlayer: nextActor,
      };
      return {
        state: {
          ...nextState,
          pendingFortificationRetaliation: pending,
          activePlayer: pending.chooser,
          phase: turnPhase(pending.chooser),
        },
        events,
      };
    }
    return {
      state: {
        ...nextState,
        activePlayer: nextActor,
        phase: turnPhase(nextActor),
      },
      events,
    };
  }

  if (action.type === 'CHOOSE_ORDER') {
    if (actorState.ordersUsed[action.order]) {
      throw new BattleActionError(
        'ORDER_ALREADY_USED',
        `${action.order} has already been used this battle`,
      );
    }
    if (actorState.activeOrder !== null) {
      throw new BattleActionError(
        'ORDER_ALREADY_SELECTED',
        `${actorState.activeOrder} is already active this round`,
      );
    }
    if (Object.values(actorState.board).some((row) => row.length > 0)) {
      throw new BattleActionError(
        'ORDER_SELECTION_CLOSED',
        'Orders must be selected before playing a card this round',
      );
    }

    const powder = action.order === 'salwa'
      ? Math.min(3, actorState.powder + 1)
      : actorState.powder;
    return {
      state: {
        ...state,
        sides: {
          ...state.sides,
          [action.actor]: {
            ...actorState,
            ordersUsed: { ...actorState.ordersUsed, [action.order]: true },
            activeOrder: action.order,
            orderTriggered: false,
            powder,
          },
        },
      },
      events: [
        { type: 'order-selected', actor: action.actor, order: action.order },
        ...(powder > actorState.powder
          ? [{ type: 'powder-changed' as const, actor: action.actor, delta: powder - actorState.powder, powder, reason: 'salwa' as const }]
          : []),
      ],
    };
  }

  if (action.type === 'USE_MANEUVER') {
    const operation = action.operation;
    if (actorState.activeOrder !== 'manewr' || actorState.orderTriggered) {
      throw new BattleActionError(
        'ORDER_NOT_AVAILABLE',
        'Manewr is not available this round',
      );
    }

    if (operation.type === 'move') {
      let fromRow: BattleRow | undefined;
      let cardIndex = -1;
      for (const row of ['close', 'ranged', 'siege'] as const) {
        const index = actorState.board[row].findIndex(
          (instance) => instance.uid === operation.cardUid,
        );
        if (index >= 0) {
          fromRow = row;
          cardIndex = index;
          break;
        }
      }

      const card = fromRow
        ? actorState.board[fromRow][cardIndex]
        : undefined;
      const definition = card && cardDefinitions.get(card.definitionId);
      if (
        !fromRow ||
        !card ||
        !definition ||
        definition.hero ||
        definition.special ||
        definition.traitor ||
        definition.immovable ||
        definition.ability === 'spy'
      ) {
        throw new BattleActionError(
          'INVALID_MANEUVER',
          `Card ${operation.cardUid} cannot be moved`,
        );
      }

      const validRows =
        definition.row === 'agile'
          ? (fromRow === 'close' && operation.toRow === 'ranged') ||
            (fromRow === 'ranged' && operation.toRow === 'close')
          : Math.abs(
              ['close', 'ranged', 'siege'].indexOf(fromRow) -
                ['close', 'ranged', 'siege'].indexOf(operation.toRow),
            ) === 1;
      if (!validRows) {
        throw new BattleActionError(
          'INVALID_MANEUVER',
          `Card ${operation.cardUid} cannot move from ${fromRow} to ${operation.toRow}`,
        );
      }

      const board = {
        ...actorState.board,
        [fromRow]: actorState.board[fromRow].filter(
          (_, index) => index !== cardIndex,
        ),
        [operation.toRow]: [
          ...actorState.board[operation.toRow],
          card,
        ],
      };
      return {
        state: {
          ...state,
          sides: {
            ...state.sides,
            [action.actor]: { ...actorState, board, orderTriggered: true },
          },
        },
        events: [
          {
            type: 'card-moved',
            actor: action.actor,
            cardUid: card.uid,
            fromRow,
            toRow: operation.toRow,
          },
          { type: 'order-triggered', actor: action.actor, order: 'manewr' },
        ],
      };
    }

    const handIndex = actorState.hand.findIndex(
      (instance) => instance.uid === operation.handCardUid,
    );
    const deckIndex = actorState.deck.findIndex(
      (instance) => instance.uid === operation.deckCardUid,
    );
    if (handIndex < 0) {
      throw new BattleActionError(
        'CARD_NOT_IN_HAND',
        `Card ${operation.handCardUid} is not in ${action.actor}'s hand`,
      );
    }
    if (deckIndex < 0) {
      throw new BattleActionError(
        'CARD_NOT_IN_DECK',
        `Card ${operation.deckCardUid} is not in ${action.actor}'s deck`,
      );
    }

    const hand = [...actorState.hand];
    const deck = [...actorState.deck];
    [hand[handIndex], deck[deckIndex]] = [deck[deckIndex], hand[handIndex]];
    return {
      state: {
        ...state,
        sides: {
          ...state.sides,
          [action.actor]: { ...actorState, hand, deck, orderTriggered: true },
        },
      },
      events: [
        {
          type: 'cards-exchanged',
          actor: action.actor,
          handCardUid: operation.handCardUid,
          deckCardUid: operation.deckCardUid,
        },
        { type: 'order-triggered', actor: action.actor, order: 'manewr' },
      ],
    };
  }

  if (action.type === 'ADJUST_MORALE') {
    if (!Number.isInteger(action.delta)) {
      throw new BattleActionError(
        'INVALID_MORALE_DELTA',
        `Morale change must be an integer: ${action.delta}`,
      );
    }

    const targetState = state.sides[action.target];
    const before = targetState.morale[action.row];
    const morale = Math.max(-2, Math.min(2, before + action.delta));
    const delta = morale - before;
    if (delta === 0) return { state, events: [] };

    return {
      state: {
        ...state,
        sides: {
          ...state.sides,
          [action.target]: {
            ...targetState,
            morale: { ...targetState.morale, [action.row]: morale },
          },
        },
      },
      events: [
        {
          type: 'morale-changed',
          actor: action.actor,
          target: action.target,
          row: action.row,
          delta,
          morale,
        },
      ],
    };
  }

  if (action.type === 'GAIN_POWDER') {
    const source = findOwnedCard(actorState, action.sourceCardUid);
    const definition = source && cardDefinitions.get(source.definitionId);
    if (!definition?.givesPowder) {
      throw new BattleActionError(
        'INVALID_POWDER_SOURCE',
        `Card ${action.sourceCardUid} cannot generate Powder`,
      );
    }

    const powder = Math.min(3, actorState.powder + 1);
    const delta = powder - actorState.powder;
    if (delta === 0) return { state, events: [] };
    return {
      state: {
        ...state,
        sides: {
          ...state.sides,
          [action.actor]: { ...actorState, powder },
        },
      },
      events: [
        {
          type: 'powder-changed',
          actor: action.actor,
          delta,
          powder,
        },
      ],
    };
  }

  if (action.type === 'FIRE_ARTILLERY') {
    if (actorState.artilleryShotUsedRound) {
      throw new BattleActionError('ORDER_NOT_AVAILABLE', 'Artillery already fired this round');
    }
    const source = findOwnedCard(actorState, action.sourceCardUid);
    const sourceDefinition = source && cardDefinitions.get(source.definitionId);
    if (!source || !sourceDefinition?.artillery || sourceDefinition.shotCost === undefined || sourceDefinition.shotDamage === undefined || (source.charges ?? 0) <= 0) {
      throw new BattleActionError('INVALID_POWDER_SOURCE', `Card ${action.sourceCardUid} cannot fire artillery`);
    }
    if (!actorState.board.siege.some((card) => card.uid === source.uid)) {
      throw new BattleActionError('INVALID_POWDER_SOURCE', 'Artillery must be on the battlefield');
    }
    if (actorState.powder < sourceDefinition.shotCost) {
      throw new BattleActionError('INSUFFICIENT_POWDER', `${action.actor} has insufficient Powder`);
    }
    if (action.target === action.actor) {
      throw new BattleActionError('INVALID_POWDER_TARGET', 'Artillery must target the opposing side');
    }
    const closeSupport = sourceDefinition.id === 'hist_pl_dziala_koronne' && actorState.board.close.length > 0;
    const shot = sourceDefinition.shotDamage + (closeSupport ? 1 : 0);

    let damageResult: BattleActionResult;
    if (action.targetFortification) {
      if (!state.sides[action.target].fortification) {
        throw new BattleActionError('INVALID_POWDER_TARGET', 'Target side has no active fortification');
      }
      damageResult = applyDamageToFortification(state, action.actor, action.target, shot, {
        intercepted: false,
        retaliationTargetUid: action.retaliationTargetUid,
        resumeActivePlayer: action.actor,
      });
    } else {
      if (!action.row || !action.cardUid) {
        throw new BattleActionError('INVALID_POWDER_TARGET', 'Artillery target row and cardUid are required');
      }
      const target = state.sides[action.target].board[action.row].find((card) => card.uid === action.cardUid);
      const targetDefinition = target && cardDefinitions.get(target.definitionId);
      if (!target || !targetDefinition || targetDefinition.special || targetDefinition.traitor) {
        throw new BattleActionError('INVALID_POWDER_TARGET', `Card ${action.cardUid} is not a valid artillery target`);
      }
      const targetFort = state.sides[action.target].fortification;
      const interceptedByWall =
        targetFort !== null &&
        canFortificationIntercept(targetFort.definitionId, 'artillery', action.row);
      damageResult = applyUnitDamageInternal(state, {
        actor: action.actor,
        target: action.target,
        row: action.row,
        cardUid: action.cardUid,
        amount: targetDefinition.hero && !interceptedByWall ? Math.max(0, shot - 1) : shot,
        source: 'artillery',
        fromSiegeEffect: true,
        fromArtillery: true,
        retaliationTargetUid: action.retaliationTargetUid,
        resumeActivePlayer: action.actor,
      });
    }

    const damagedActor = damageResult.state.sides[action.actor];
    const board = Object.fromEntries(Object.entries(damagedActor.board).map(([row, cards]) => [row, cards.map((card) => card.uid === source.uid ? { ...card, charges: (card.charges ?? 1) - 1 } : card)])) as BattleSideState['board'];
    const powder = damagedActor.powder - sourceDefinition.shotCost;
    const moralePenalty = sourceDefinition.id === 'hist_os_wielka_bombarda';
    const morale = moralePenalty
      ? Math.max(-2, damagedActor.morale.siege - 1)
      : damagedActor.morale.siege;
    const moraleDelta = morale - damagedActor.morale.siege;
    const pending = damageResult.state.pendingFortificationRetaliation;
    const nextActor = pending ? pending.chooser : action.actor;
    return {
      state: {
        ...damageResult.state,
        activePlayer: nextActor,
        phase: turnPhase(nextActor),
        sides: {
          ...damageResult.state.sides,
          [action.actor]: {
            ...damagedActor,
            board,
            powder,
            morale: { ...damagedActor.morale, siege: morale },
            artilleryShotUsedRound: true,
          },
        },
      },
      events: [
        { type: 'powder-changed', actor: action.actor, delta: -sourceDefinition.shotCost, powder, reason: 'shot' },
        ...(moraleDelta ? [{ type: 'morale-changed' as const, actor: action.actor, target: action.actor, row: 'siege' as const, delta: moraleDelta, morale }] : []),
        ...damageResult.events,
      ],
    };
  }

  if (action.type === 'DEAL_DAMAGE') {
    const result = applyUnitDamageInternal(state, action);
    if (result.state.pendingFortificationRetaliation) {
      const pending = result.state.pendingFortificationRetaliation;
      return {
        state: {
          ...result.state,
          activePlayer: pending.chooser,
          phase: turnPhase(pending.chooser),
        },
        events: result.events,
      };
    }
    return result;
  }

  if (action.type === 'DEAL_ROW_DAMAGE') {
    const result = applyRowDamageInternal(state, action);
    if (result.state.pendingFortificationRetaliation) {
      const pending = result.state.pendingFortificationRetaliation;
      return {
        state: {
          ...result.state,
          activePlayer: pending.chooser,
          phase: turnPhase(pending.chooser),
        },
        events: result.events,
      };
    }
    return result;
  }

  const opponent: PlayerId = action.actor === 'player' ? 'ai' : 'player';
  if (action.type === 'PLAY_CARD') {
    const handIndex = actorState.hand.findIndex(
      (instance) => instance.uid === action.cardUid,
    );
    if (handIndex < 0) {
      throw new BattleActionError(
        'CARD_NOT_IN_HAND',
        `Card instance ${action.cardUid} is not in ${action.actor}'s hand`,
      );
    }

    const instance = actorState.hand[handIndex];
    const definition = cardDefinitions.get(instance.definitionId);
    if (!definition) {
      throw new BattleActionError(
        'INVALID_SETUP',
        `Unknown card definition: ${instance.definitionId}`,
      );
    }
    if (definition.fortification) {
      if (actorState.fortification) {
        throw new BattleActionError(
          'FORTIFICATION_ALREADY_ACTIVE',
          'Umocnienie już stoi',
        );
      }
      if (actorState.fortificationDestroyed) {
        throw new BattleActionError(
          'FORTIFICATION_ALREADY_DESTROYED',
          'Umocnienie zniszczone w tej bitwie',
        );
      }
      const defense = definition.defense ?? 4;
      const hand = [...actorState.hand];
      hand.splice(handIndex, 1);
      const powderGain = definition.powderOnPlay ?? 0;
      const powderAfter = Math.min(3, actorState.powder + powderGain);
      const powderDelta = powderAfter - actorState.powder;
      const powderOverflow = powderGain > 0 && actorState.powder + powderGain > 3;
      const remainsActive = state.sides[opponent].passed;
      const nextActor = remainsActive ? action.actor : opponent;
      const events: BattleEvent[] = [
        {
          type: 'fortification-played',
          actor: action.actor,
          cardUid: instance.uid,
          definitionId: definition.id,
          defense,
        },
        ...(powderGain > 0
          ? [
              {
                type: 'powder-changed' as const,
                actor: action.actor,
                delta: powderDelta,
                powder: powderAfter,
                ...(powderOverflow ? { overflow: true } : {}),
                reason: 'fortification' as const,
              },
            ]
          : []),
      ];
      return {
        state: {
          ...state,
          phase: turnPhase(nextActor),
          activePlayer: nextActor,
          sides: {
            ...state.sides,
            [action.actor]: {
              ...actorState,
              hand,
              powder: powderAfter,
              fortification: {
                uid: instance.uid,
                definitionId: definition.id,
                defense,
                maxDefense: defense,
                playedRound: state.round,
              },
            },
          },
        },
        events,
      };
    }

    if (definition.special || definition.traitor || definition.ability === 'spy') {
      if (definition.ability === 'spy' && definition.row !== action.row) {
        throw new BattleActionError(
          'INVALID_ROW',
          `Spy ${instance.definitionId} must be played in ${definition.row}`,
        );
      }

      const remainsActive = state.sides[opponent].passed;
      const resumeActivePlayer = remainsActive ? action.actor : opponent;
      const effectResult = resolveCardEffect(definition.ability, {
        state,
        actor: action.actor,
        card: instance,
        definition,
        row: action.row,
        targetCardUid: action.targetCardUid,
        targetCardUids: action.targetCardUids,
        targetPosition: action.targetPosition,
        targetPositions: action.targetPositions,
        discardCardUid: action.discardCardUid,
        swapHandCardUid: action.swapHandCardUid,
        marketChoice: action.marketChoice,
        portChoice: action.portChoice,
        retaliationTargetUid: action.retaliationTargetUid,
        dealDamage: (
          currentState,
          target,
          row,
          cardUid,
          amount,
          fromSiegeEffect,
          options,
        ) =>
          applyUnitDamageInternal(currentState, {
            actor: action.actor,
            target,
            row,
            cardUid,
            amount,
            fromSiegeEffect,
            source: options?.source,
            bypassFortification: options?.bypassFortification,
            retaliationTargetUid: action.retaliationTargetUid,
            resumeActivePlayer,
          }),
        dealRowDamage: (
          currentState,
          target,
          row,
          cardUids,
          amount,
          options,
        ) =>
          applyRowDamageInternal(currentState, {
            actor: action.actor,
            target,
            row,
            cardUids,
            amount,
            source: options?.source,
            fromSiegeEffect: options?.fromSiegeEffect,
            bypassFortification: options?.bypassFortification,
            retaliationTargetUid: action.retaliationTargetUid,
            resumeActivePlayer,
          }),
        adjustMorale: (currentState, target, row, delta) =>
          applyBattleAction(currentState, {
            type: 'ADJUST_MORALE',
            actor: action.actor,
            target,
            row,
            delta,
          }),
      });
      if (!effectResult) {
        throw new BattleActionError(
          'CARD_EFFECT_REQUIRED',
          `Card ${instance.definitionId} requires its registered effect`,
        );
      }

      const pending = effectResult.state.pendingFortificationRetaliation;
      const nextActor = pending ? pending.chooser : resumeActivePlayer;
      return {
        state: {
          ...effectResult.state,
          ...(pending
            ? {
                pendingFortificationRetaliation: {
                  ...pending,
                  resumeActivePlayer,
                },
              }
            : {}),
          phase: turnPhase(nextActor),
          activePlayer: nextActor,
        },
        events: effectResult.events,
      };
    }

    const validRow =
      definition.row === 'agile'
        ? action.row === 'close' || action.row === 'ranged'
        : definition.row === action.row;
    if (!validRow) {
      throw new BattleActionError(
        'INVALID_ROW',
        `Card ${instance.definitionId} cannot be played in ${action.row}`,
      );
    }

    const spendFireBoost = action.spendFireBoost ?? false;
    if (
      spendFireBoost &&
      (action.row !== 'close' ||
        definition.hero ||
        definition.special ||
        definition.traitor ||
        definition.ability === 'spy' ||
        definition.ability === 'hist_conde' ||
        actorState.fireTokens < 1)
    ) {
      throw new BattleActionError(
        'INVALID_FIRE_SPEND',
        `Cannot spend Fire to boost card ${instance.definitionId}`,
      );
    }

    const triggersNatarcie =
      actorState.activeOrder === 'natarcie' &&
      !actorState.orderTriggered &&
      action.row === 'close' &&
      !definition.hero;
    const triggersSalwa =
      actorState.activeOrder === 'salwa' &&
      !actorState.orderTriggered &&
      (action.row === 'ranged' || action.row === 'siege');
    let salwaDamageResult: BattleActionResult | undefined;
    if (triggersSalwa) {
      const candidates = (['close', 'ranged', 'siege'] as const).flatMap(
        (row) =>
          state.sides[opponent].board[row]
            .filter((target) => {
              const targetDefinition = cardDefinitions.get(target.definitionId);
              return (
                targetDefinition &&
                !targetDefinition.hero &&
                !targetDefinition.special &&
                !targetDefinition.traitor
              );
            })
            .map((target) => ({ row, target })),
      );
      if (candidates.length > 1 && !action.salwaTargetUid) {
        throw new BattleActionError(
          'INVALID_ORDER_TARGET',
          'Salwa requires a selected enemy when multiple targets are available',
        );
      }

      const selectedTarget = action.salwaTargetUid
        ? candidates.find(({ target }) => target.uid === action.salwaTargetUid)
        : candidates[0];
      if (action.salwaTargetUid && !selectedTarget) {
        throw new BattleActionError(
          'INVALID_ORDER_TARGET',
          `Card ${action.salwaTargetUid} is not a valid Salwa target`,
        );
      }
      if (selectedTarget) {
        salwaDamageResult = applyUnitDamageInternal(state, {
          actor: action.actor,
          target: opponent,
          row: selectedTarget.row,
          cardUid: selectedTarget.target.uid,
          amount: 2,
          source: 'ranged',
          retaliationTargetUid: action.retaliationTargetUid,
          resumeActivePlayer: state.sides[opponent].passed ? action.actor : opponent,
        });
      }
    }
    const hand = [...actorState.hand];
    hand.splice(handIndex, 1);
    let fireTokens = actorState.fireTokens;
    const fireEvents: BattleEvent[] = [];
    if (spendFireBoost) {
      fireTokens -= 1;
      fireEvents.push({
        type: 'fire-changed',
        actor: action.actor,
        delta: -1,
        fireTokens,
        reason: 'close-boost',
      });
    }
    if (
      (action.row === 'ranged' || action.row === 'siege') &&
      state.terrainId !== 'forest'
    ) {
      const afterGain = Math.min(3, fireTokens + 1);
      if (afterGain > fireTokens) {
        fireTokens = afterGain;
        fireEvents.push({
          type: 'fire-changed',
          actor: action.actor,
          delta: 1,
          fireTokens,
          reason: 'unit-played',
        });
      }
    }
    const firstClosePlayed =
      action.row === 'close' && !actorState.firstCloseDone;
    const playedInstance = {
      ...instance,
      ...(firstClosePlayed &&
      state.terrainId === 'river' &&
      !definition.hero
        ? { terrainPenalty: -2 }
        : {}),
      bonus:
        instance.bonus +
        (spendFireBoost ? 2 : 0) +
        (triggersNatarcie ? 3 : 0),
    };
    const actorStateAfterPlay: BattleSideState = {
      ...actorState,
      hand,
      fireTokens,
      firstCloseDone: actorState.firstCloseDone || firstClosePlayed,
      playedSiegeThisRound:
        actorState.playedSiegeThisRound || action.row === 'siege',
      orderTriggered:
        actorState.orderTriggered || triggersNatarcie || triggersSalwa,
      board: {
        ...actorState.board,
        [action.row]: [
          ...actorState.board[action.row],
          playedInstance,
        ],
      },
    };
    const remainsActive = state.sides[opponent].passed;
    const resultState = salwaDamageResult?.state ?? state;
    const stateBeforeNextTurn: BattleState = {
      ...resultState,
      phase: turnPhase(action.actor),
      activePlayer: action.actor,
      sides: {
        ...resultState.sides,
        [action.actor]: actorStateAfterPlay,
      },
    };
    const resumeActivePlayer = remainsActive ? action.actor : opponent;
    const effectResult = resolveCardEffect(definition.ability, {
      state: stateBeforeNextTurn,
      actor: action.actor,
      card: playedInstance,
      definition,
      row: action.row,
      targetCardUid: action.targetCardUid,
      targetCardUids: action.targetCardUids,
      targetPosition: action.targetPosition,
      targetPositions: action.targetPositions,
      discardCardUid: action.discardCardUid,
      swapHandCardUid: action.swapHandCardUid,
      marketChoice: action.marketChoice,
      portChoice: action.portChoice,
      retaliationTargetUid: action.retaliationTargetUid,
      dealDamage: (
        currentState,
        target,
        row,
        cardUid,
        amount,
        fromSiegeEffect,
        options,
      ) =>
        applyUnitDamageInternal(currentState, {
          actor: action.actor,
          target,
          row,
          cardUid,
          amount,
          fromSiegeEffect,
          source: options?.source,
          bypassFortification: options?.bypassFortification,
          retaliationTargetUid: action.retaliationTargetUid,
          resumeActivePlayer,
        }),
      dealRowDamage: (
        currentState,
        target,
        row,
        cardUids,
        amount,
        options,
      ) =>
        applyRowDamageInternal(currentState, {
          actor: action.actor,
          target,
          row,
          cardUids,
          amount,
          source: options?.source,
          fromSiegeEffect: options?.fromSiegeEffect,
          bypassFortification: options?.bypassFortification,
          retaliationTargetUid: action.retaliationTargetUid,
          resumeActivePlayer,
        }),
      adjustMorale: (currentState, target, row, delta) =>
        applyBattleAction(currentState, {
          type: 'ADJUST_MORALE',
          actor: action.actor,
          target,
          row,
          delta,
        }),
    });
    const finalState = effectResult?.state ?? stateBeforeNextTurn;
    const pending = finalState.pendingFortificationRetaliation;
    const nextActor = pending ? pending.chooser : resumeActivePlayer;
    return {
      state: {
        ...finalState,
        ...(pending
          ? {
              pendingFortificationRetaliation: {
                ...pending,
                resumeActivePlayer,
              },
            }
          : {}),
        phase: turnPhase(nextActor),
        activePlayer: nextActor,
      },
      events: [
        {
          type: 'card-played',
          actor: action.actor,
          cardUid: instance.uid,
          definitionId: instance.definitionId,
          row: action.row,
        },
        ...fireEvents,
        ...(triggersNatarcie
          ? [{ type: 'order-triggered' as const, actor: action.actor, order: 'natarcie' as const }]
          : []),
        ...(triggersSalwa
          ? [{ type: 'order-triggered' as const, actor: action.actor, order: 'salwa' as const }]
          : []),
        ...(salwaDamageResult?.events ?? []),
        ...(effectResult?.events ?? []),
      ],
    };
  }

  const sides = {
    ...state.sides,
    [action.actor]: { ...actorState, passed: true },
  };
  const events: BattleEvent[] = [
    { type: 'side-passed', actor: action.actor, round: state.round },
  ];

  if (state.sides[opponent].passed) {
    events.push({ type: 'round-pending', round: state.round });
    return {
      state: {
        ...state,
        phase: 'ROUND_PENDING',
        activePlayer: null,
        sides,
      },
      events,
    };
  }

  return {
    state: {
      ...state,
      phase: turnPhase(opponent),
      activePlayer: opponent,
      sides,
    },
    events,
  };
}

export function getMatchWinner(state: BattleState): PlayerId | 'draw' {
  const playerGems = state.sides.player.gems;
  const aiGems = state.sides.ai.gems;
  if (playerGems > 0 && aiGems <= 0) return 'player';
  if (aiGems > 0 && playerGems <= 0) return 'ai';
  return 'draw';
}
