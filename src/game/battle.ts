import { CARD_DEFINITIONS, type CardDefinition } from '../content/cards';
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
  | 'RECON'
  | 'PLAYER_TURN'
  | 'AI_TURN'
  | 'ROUND_PENDING'
  | 'ROUND_END'
  | 'MATCH_END';

export type ReconCardType = 'close' | 'ranged' | 'siege' | 'special';
export type ReconResolutionReason = 'strength' | 'type' | 'coin';
export type RoundStartReason =
  | 'default'
  | 'recon'
  | 'defender'
  | 'prev-winner'
  | 'prev-draw';

export const RECON_TYPE_RANK: Record<ReconCardType, number> = {
  close: 4,
  ranged: 3,
  siege: 2,
  special: 1,
};

export interface ReconBidInfo {
  cardUid: string;
  definitionId: string;
  strength: number;
  cardType: ReconCardType;
}

export interface ReconResult {
  bids: Record<PlayerId, ReconBidInfo>;
  winner: PlayerId;
  reason: ReconResolutionReason;
  coinWinner: PlayerId | null;
  returnedToHand: boolean;
}

export function getReconCardProfile(definition: CardDefinition): {
  strength: number;
  cardType: ReconCardType;
} {
  if (
    definition.special ||
    definition.traitor ||
    definition.row === 'special' ||
    definition.row === 'traitor'
  ) {
    return { strength: 0, cardType: 'special' };
  }
  const cardType: ReconCardType =
    definition.row === 'close' || definition.row === 'agile'
      ? 'close'
      : definition.row === 'ranged'
        ? 'ranged'
        : definition.row === 'siege'
          ? 'siege'
          : 'special';
  return {
    strength: Math.max(0, definition.str),
    cardType,
  };
}

export interface ActiveFortification {
  uid: string;
  definitionId: string;
  defense: number;
  maxDefense: number;
  playedRound: number;
}

export const HIDDEN_ORDER_UNKNOWN_ID = '__hidden_order_unknown__';
export const HIDDEN_CARD_UNKNOWN_ID = '__hidden_card_unknown__';

export interface ActiveHiddenOrder {
  uid: string;
  definitionId: string;
  isBluff: boolean;
  counter: number;
  durability: number;
  maxDurability: number;
  revealedToOpponent: boolean;
  sourceCard: CardInstance;
}

export interface PendingHiddenOrderActivation {
  owner: PlayerId;
  cardUid: string;
  definitionId: string;
  resumeActivePlayer: PlayerId;
  pendingNextTurnTick?: PlayerId;
}

export interface PendingFortificationRetaliation {
  owner: PlayerId;
  chooser: PlayerId;
  targetSide: PlayerId;
  row: 'close';
  damage: number;
  candidateUids: string[];
  resumeActivePlayer: PlayerId;
  endsTurn?: boolean;
  turnEndedBy?: PlayerId;
  pendingNextTurnTick?: PlayerId;
}

export interface CardInstance {
  uid: string;
  definitionId: string;
  damage: number;
  bonus: number;
  terrainPenalty?: number;
  charges?: number;
  loyaltyTestedThisRound?: boolean;
  wavering?: boolean;
  fledThisRound?: boolean;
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
  rowBonus: Record<BattleRow, number>;
  deck: CardInstance[];
  hand: CardInstance[];
  grave: CardInstance[];
  board: Record<BattleRow, CardInstance[]>;
  reserve: { card: CardInstance; row: 'close' | 'ranged' } | null;
  fortification: ActiveFortification | null;
  fortificationDestroyed: boolean;
  hiddenOrder: ActiveHiddenOrder | null;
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
  recon: boolean;
  reconPendingBids: Partial<Record<PlayerId, string>>;
  reconResult: ReconResult | null;
  roundStarters: Partial<Record<number, PlayerId>>;
  roundStartReason: RoundStartReason;
  terrainId: string;
  season: BattleSeason | null;
  roundResult: BattleRoundResult | null;
  weather: {
    frost: boolean;
    fog: boolean;
    rain: boolean;
  };
  pendingFortificationRetaliation: PendingFortificationRetaliation | null;
  pendingHiddenOrderActivation: PendingHiddenOrderActivation | null;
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
  recon?: boolean;
  roundStartReason?: RoundStartReason;
  player: BattleSideSetup;
  ai: BattleSideSetup;
}

export type BattleAction = {
  type: 'FINISH_MULLIGAN';
  actor: 'player';
  swapHandCardUids: readonly string[];
} | {
  type: 'SUBMIT_RECON';
  actor: PlayerId;
  cardUid: string;
} | {
  type: 'FINISH_RECON';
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
  targetHiddenOrder?: boolean;
  retaliationTargetUid?: string;
} | {
  type: 'RESOLVE_FORTIFICATION_RETALIATION';
  actor: PlayerId;
  targetCardUid: string;
} | {
  type: 'RESOLVE_HIDDEN_ORDER';
  actor: PlayerId;
  targetRow?: BattleRow;
  targetCardUid?: string;
  retaliationTargetUid?: string;
} | {
  type: 'BRIBE_MERCENARY';
  actor: PlayerId;
  target: PlayerId;
  row: BattleRow;
  cardUid: string;
  discardCardUid: string;
} | {
  type: 'PLAY_CARD';
  actor: PlayerId;
  cardUid: string;
  row: BattleRow;
  playAsBluff?: boolean;
  spendFireBoost?: boolean;
  salwaTargetUid?: string;
  targetCardUid?: string;
  targetCardUids?: string[];
  volleyMode?: 'split' | 'single';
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
  | { type: 'recon-bid-submitted'; actor: PlayerId }
  | { type: 'recon-resolved'; result: ReconResult }
  | { type: 'side-passed'; actor: PlayerId; round: number }
  | {
      type: 'card-played';
      actor: PlayerId;
      cardUid: string;
      definitionId: string;
      row: BattleRow;
    }
  | {
      type: 'effect-no-target';
      actor: PlayerId;
      cardUid: string;
      definitionId: string;
      reason: 'no-target' | 'no-revive';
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
      reason?: 'round-start' | 'salwa' | 'shot' | 'logistics' | 'fortification' | 'mercenary' | 'hidden-order' | 'recon';
    }
  | {
      type: 'mercenary-loyalty-tested';
      owner: PlayerId;
      row: BattleRow;
      cardUid: string;
      definitionId: string;
      trigger: 'hero-or-leader' | 'morale-drop' | 'strong-unit';
      outcome: 'stood' | 'wavered' | 'fled';
      morale: number;
    }
  | {
      type: 'mercenary-bribed';
      actor: PlayerId;
      target: PlayerId;
      row: BattleRow;
      cardUid: string;
      definitionId: string;
      discardedCardUid: string;
      discardedDefinitionId: string;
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
      targetHiddenOrderUid?: string;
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
      targetHiddenOrderUid?: string;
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
      type: 'row-bonus-changed';
      actor: PlayerId;
      target: PlayerId;
      row: BattleRow;
      delta: number;
      rowBonus: number;
    }
  | {
      type: 'hidden-order-played';
      actor: PlayerId;
      cardUid: string;
      counter: number;
      durability: number;
    }
  | {
      type: 'hidden-order-ticked';
      owner: PlayerId;
      cardUid: string;
      counter: number;
    }
  | {
      type: 'hidden-order-pending';
      owner: PlayerId;
      cardUid: string;
      definitionId: string;
    }
  | {
      type: 'hidden-order-activated';
      owner: PlayerId;
      cardUid: string;
      definitionId: string;
      targetRow?: BattleRow;
      targetCardUid?: string;
    }
  | {
      type: 'hidden-order-fizzled';
      owner: PlayerId;
      cardUid: string;
      definitionId: string;
    }
  | {
      type: 'hidden-order-bluff-returned';
      owner: PlayerId;
      cardUid: string;
    }
  | {
      type: 'hidden-order-expired';
      owner: PlayerId;
      cardUid: string;
    }
  | {
      type: 'hidden-order-damaged';
      actor: PlayerId;
      target: PlayerId;
      cardUid: string;
      amount: number;
      durabilityBefore: number;
      durabilityAfter: number;
      maxDurability: number;
    }
  | {
      type: 'hidden-order-destroyed';
      actor: PlayerId;
      target: PlayerId;
      cardUid: string;
      definitionId: string;
      isBluff: boolean;
      reason: 'artillery' | 'recon';
    }
  | {
      type: 'hidden-order-recon';
      actor: PlayerId;
      target: PlayerId;
      outcome: 'bluff-destroyed' | 'order-revealed' | 'no-order';
      cardUid?: string;
      definitionId?: string;
      newCounter?: number;
      row?: BattleRow;
      drawnCardUid?: string | null;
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
  | 'INVALID_RETALIATION_TARGET'
  | 'MERCENARY_FLED_THIS_ROUND'
  | 'INVALID_BRIBE_TARGET'
  | 'BRIBE_BLOCKED_BY_MORALE'
  | 'HIDDEN_ORDER_ALREADY_ACTIVE'
  | 'INVALID_HIDDEN_ORDER_TARGET';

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
  'pl_l3',
  'fr_l3',
  'es_l3',
  'os_l3',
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
    rowBonus: { close: 0, ranged: 0, siege: 0 },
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
    hiddenOrder: null,
  };
}

export function sanitizeBattleStateForViewer(
  state: BattleState,
  viewer: PlayerId,
): BattleState {
  const opponent: PlayerId = viewer === 'player' ? 'ai' : 'player';
  const viewerSide = state.sides[viewer];
  const oppSide = state.sides[opponent];
  const oppOrder = oppSide.hiddenOrder;

  const redactedViewerDeck: CardInstance[] = viewerSide.deck.map((card) => ({
    uid: card.uid,
    definitionId: HIDDEN_CARD_UNKNOWN_ID,
    damage: 0,
    bonus: 0,
  }));

  const redactedOppHand: CardInstance[] = oppSide.hand.map((_, index) => ({
    uid: `__hidden_hand_${index + 1}__`,
    definitionId: HIDDEN_CARD_UNKNOWN_ID,
    damage: 0,
    bonus: 0,
  }));

  const redactedOppDeck: CardInstance[] = oppSide.deck.map((_, index) => ({
    uid: `__hidden_deck_${index + 1}__`,
    definitionId: HIDDEN_CARD_UNKNOWN_ID,
    damage: 0,
    bonus: 0,
  }));

  const redactedOppReserve = oppSide.reserve
    ? {
        card: {
          uid: '__hidden_reserve__',
          definitionId: HIDDEN_CARD_UNKNOWN_ID,
          damage: 0,
          bonus: 0,
        },
        row: 'close' as const,
      }
    : null;

  const redactedOppOrder: ActiveHiddenOrder | null = !oppOrder
    ? null
    : oppOrder.revealedToOpponent
      ? {
          ...oppOrder,
          isBluff: false,
          sourceCard: { ...oppOrder.sourceCard },
        }
      : {
          ...oppOrder,
          definitionId: HIDDEN_ORDER_UNKNOWN_ID,
          isBluff: false,
          sourceCard: {
            uid: oppOrder.uid,
            definitionId: HIDDEN_ORDER_UNKNOWN_ID,
            damage: 0,
            bonus: 0,
          },
        };

  return {
    ...structuredClone(state),
    rngState: state.seed,
    reconPendingBids:
      state.reconPendingBids[viewer] !== undefined
        ? { [viewer]: state.reconPendingBids[viewer] }
        : {},
    sides: {
      ...state.sides,
      [viewer]: {
        ...structuredClone(viewerSide),
        deck: redactedViewerDeck,
      },
      [opponent]: {
        ...structuredClone(oppSide),
        hand: redactedOppHand,
        deck: redactedOppDeck,
        reserve: redactedOppReserve,
        hiddenOrder: redactedOppOrder,
      },
    } as Record<PlayerId, BattleSideState>,
  };
}

export type HiddenOrderActivationSpec =
  | { kind: 'fizzle' }
  | { kind: 'auto-powder-only'; stolenPowder: number }
  | { kind: 'choose-row'; targetSide: PlayerId; rows: BattleRow[] }
  | {
      kind: 'choose-unit';
      targetSide: PlayerId;
      candidates: Array<{ row: BattleRow; cardUid: string }>;
      fallbackUsed: boolean;
      damage: number;
      heroMaxDamage?: number;
    };

export function getHiddenOrderActivationSpec(
  state: BattleState,
  owner: PlayerId,
  definitionId: string,
): HiddenOrderActivationSpec {
  const opponent: PlayerId = owner === 'player' ? 'ai' : 'player';
  const oppBoard = state.sides[opponent].board;
  const rows: readonly BattleRow[] = ['close', 'ranged', 'siege'];

  const unitCandidates = (
    allowedRows: readonly BattleRow[],
    includeHeroes: boolean,
  ): Array<{ row: BattleRow; cardUid: string }> =>
    allowedRows.flatMap((row) =>
      oppBoard[row].flatMap((card) => {
        const def = cardDefinitions.get(card.definitionId);
        if (!def || def.special || def.traitor) return [];
        if (def.hero && !includeHeroes) return [];
        return [{ row, cardUid: card.uid }];
      }),
    );

  switch (definitionId) {
    case 'hist_pl_zasadzka_las': {
      const candidates = unitCandidates(rows, true);
      if (candidates.length === 0) return { kind: 'fizzle' };
      const isForest = state.terrainId === 'forest';
      return {
        kind: 'choose-unit',
        targetSide: opponent,
        candidates,
        fallbackUsed: false,
        damage: isForest ? 7 : 5,
        heroMaxDamage: isForest ? 5 : 4,
      };
    }
    case 'hist_fr_pajeczyna_richelieu':
      return {
        kind: 'choose-row',
        targetSide: opponent,
        rows: ['close', 'ranged', 'siege'],
      };
    case 'hist_es_emboscada': {
      const primary = unitCandidates(['ranged', 'siege'], false);
      if (primary.length > 0) {
        return {
          kind: 'choose-unit',
          targetSide: opponent,
          candidates: primary,
          fallbackUsed: false,
          damage: 4,
        };
      }
      const fallback = unitCandidates(['close'], false);
      if (fallback.length > 0) {
        return {
          kind: 'choose-unit',
          targetSide: opponent,
          candidates: fallback,
          fallbackUsed: true,
          damage: 4,
        };
      }
      return { kind: 'fizzle' };
    }
    case 'hist_os_rajd_akinci': {
      const enemyPowder = state.sides[opponent].powder;
      if (enemyPowder > 0) {
        const primary = unitCandidates(['siege', 'ranged'], false);
        if (primary.length > 0) {
          return {
            kind: 'choose-unit',
            targetSide: opponent,
            candidates: primary,
            fallbackUsed: false,
            damage: 3,
          };
        }
        return {
          kind: 'auto-powder-only',
          stolenPowder: Math.min(2, enemyPowder),
        };
      }
      const fallback = unitCandidates(rows, false);
      if (fallback.length > 0) {
        return {
          kind: 'choose-unit',
          targetSide: opponent,
          candidates: fallback,
          fallbackUsed: true,
          damage: 5,
        };
      }
      return { kind: 'fizzle' };
    }
    case 'hist_nt_falszywy_odwrot':
      return {
        kind: 'choose-row',
        targetSide: owner,
        rows: ['close', 'ranged', 'siege'],
      };
    default:
      return { kind: 'fizzle' };
  }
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
  const recon = input.recon ?? false;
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
    phase: recon ? 'RECON' : starter === 'player' ? 'PLAYER_TURN' : 'AI_TURN',
    activePlayer: recon ? 'player' : starter,
    nextStarter: starter,
    recon,
    reconPendingBids: {},
    reconResult: null,
    roundStarters: recon ? {} : { 1: starter },
    roundStartReason: input.roundStartReason ?? 'default',
    terrainId: input.terrainId,
    season: input.season ?? null,
    roundResult: null,
    weather: { frost: false, fog: false, rain: false },
    pendingFortificationRetaliation: null,
    pendingHiddenOrderActivation: null,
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
    state.pendingFortificationRetaliation !== null ||
    state.pendingHiddenOrderActivation !== null ||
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
    state.pendingFortificationRetaliation !== null ||
    state.pendingHiddenOrderActivation !== null ||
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

function cleanCardForNextRound(instance: CardInstance): CardInstance {
  return {
    uid: instance.uid,
    definitionId: instance.definitionId,
    damage: 0,
    bonus: 0,
    ...(instance.charges !== undefined ? { charges: instance.charges } : {}),
  };
}

function fleeMercenaryToHand(
  state: BattleState,
  owner: PlayerId,
  row: BattleRow,
  cardUid: string,
): { state: BattleState; events: BattleEvent[] } {
  const side = state.sides[owner];
  const card = side.board[row].find((instance) => instance.uid === cardUid);
  if (!card) return { state, events: [] };

  const escapedCard: CardInstance = {
    uid: card.uid,
    definitionId: card.definitionId,
    damage: 0,
    bonus: 0,
    ...(card.charges !== undefined ? { charges: card.charges } : {}),
    loyaltyTestedThisRound: true,
    wavering: false,
    fledThisRound: true,
  };

  let powder = side.powder;
  const events: BattleEvent[] = [];
  if (card.definitionId === 'hist_os_wolosi_hospodarscy') {
    const before = powder;
    powder = Math.min(3, before + 1);
    const delta = powder - before;
    const overflow = before + 1 > 3;
    events.push({
      type: 'powder-changed',
      actor: owner,
      delta,
      powder,
      ...(overflow ? { overflow: true } : {}),
      reason: 'mercenary',
    });
  }

  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [owner]: {
          ...side,
          powder,
          board: {
            ...side.board,
            [row]: side.board[row].filter((instance) => instance.uid !== cardUid),
          },
          hand: [...side.hand, escapedCard],
        },
      },
    },
    events,
  };
}

interface LoyaltyTriggerContext {
  heroOrLeaderOpponent?: PlayerId;
  strongUnitOpponent?: { side: PlayerId; row: BattleRow };
}

function resolveMercenaryLoyaltyTests(
  state: BattleState,
  priorEvents: readonly BattleEvent[],
  triggers: LoyaltyTriggerContext = {},
): BattleActionResult {
  const moraleDropRows = new Set<string>();
  for (const event of priorEvents) {
    if (
      event.type === 'morale-changed' &&
      event.delta < 0 &&
      event.morale <= -1
    ) {
      moraleDropRows.add(`${event.target}:${event.row}`);
    }
  }

  const rowOrder: readonly BattleRow[] = ['close', 'ranged', 'siege'];
  interface PendingLoyaltyCandidate {
    owner: PlayerId;
    row: BattleRow;
    cardUid: string;
    definitionId: string;
    strength: number;
    rowIndex: number;
    colIndex: number;
    trigger: 'hero-or-leader' | 'morale-drop' | 'strong-unit';
  }

  const candidates: PendingLoyaltyCandidate[] = [];
  for (const owner of ['player', 'ai'] as const) {
    const side = state.sides[owner];
    for (let rowIndex = 0; rowIndex < rowOrder.length; rowIndex++) {
      const row = rowOrder[rowIndex]!;
      const morale = side.morale[row];
      const hasMoraleDrop = moraleDropRows.has(`${owner}:${row}`);
      const hasHeroOrLeader = triggers.heroOrLeaderOpponent === owner;
      const hasStrongUnit =
        triggers.strongUnitOpponent?.side === owner &&
        triggers.strongUnitOpponent.row === row;

      if (!hasMoraleDrop && !hasHeroOrLeader && !hasStrongUnit) continue;

      side.board[row].forEach((card, colIndex) => {
        if (card.loyaltyTestedThisRound) return;
        const def = cardDefinitions.get(card.definitionId);
        if (!def?.mercenary) return;

        let trigger: 'hero-or-leader' | 'morale-drop' | 'strong-unit' | null =
          null;
        if (def.id === 'hist_pl_szkoci_koronne') {
          if (hasHeroOrLeader) trigger = 'hero-or-leader';
          else if (hasMoraleDrop && morale <= -2) trigger = 'morale-drop';
        } else if (def.id === 'hist_fr_pulk_niemiecki') {
          if (hasMoraleDrop && !hasHeroOrLeader) trigger = 'morale-drop';
          else if (hasHeroOrLeader) trigger = 'hero-or-leader';
          else if (hasStrongUnit) trigger = 'strong-unit';
        } else {
          if (hasHeroOrLeader) trigger = 'hero-or-leader';
          else if (hasMoraleDrop) trigger = 'morale-drop';
          else if (hasStrongUnit) trigger = 'strong-unit';
        }

        if (!trigger) return;

        candidates.push({
          owner,
          row,
          cardUid: card.uid,
          definitionId: card.definitionId,
          strength: scoreBattleCard(state, owner, row, card),
          rowIndex,
          colIndex,
          trigger,
        });
      });
    }
  }

  if (candidates.length === 0) return { state, events: [] };

  candidates.sort(
    (left, right) =>
      right.strength - left.strength ||
      left.rowIndex - right.rowIndex ||
      left.colIndex - right.colIndex,
  );

  let nextState = state;
  const events: BattleEvent[] = [];

  for (const candidate of candidates) {
    const ownerSide = nextState.sides[candidate.owner];
    const currentCard = ownerSide.board[candidate.row].find(
      (instance) => instance.uid === candidate.cardUid,
    );
    if (!currentCard || currentCard.loyaltyTestedThisRound) continue;

    const morale = ownerSide.morale[candidate.row];
    let outcome: 'stood' | 'wavered' | 'fled';

    if (candidate.definitionId === 'hist_pl_szkoci_koronne') {
      outcome = morale <= -2 ? 'fled' : 'stood';
    } else if (candidate.definitionId === 'hist_fr_pulk_niemiecki') {
      if (morale >= 0) outcome = 'stood';
      else if (morale === -1) outcome = 'wavered';
      else outcome = candidate.trigger === 'hero-or-leader' ? 'wavered' : 'fled';
    } else {
      if (morale >= 0) outcome = 'stood';
      else if (morale === -1) outcome = 'wavered';
      else outcome = 'fled';
    }

    events.push({
      type: 'mercenary-loyalty-tested',
      owner: candidate.owner,
      row: candidate.row,
      cardUid: candidate.cardUid,
      definitionId: candidate.definitionId,
      trigger: candidate.trigger,
      outcome,
      morale,
    });

    if (outcome === 'fled') {
      const fled = fleeMercenaryToHand(
        nextState,
        candidate.owner,
        candidate.row,
        candidate.cardUid,
      );
      nextState = fled.state;
      events.push(...fled.events);
    } else {
      nextState = {
        ...nextState,
        sides: {
          ...nextState.sides,
          [candidate.owner]: {
            ...ownerSide,
            board: {
              ...ownerSide.board,
              [candidate.row]: ownerSide.board[candidate.row].map((instance) =>
                instance.uid === candidate.cardUid
                  ? {
                      ...instance,
                      loyaltyTestedThisRound: true,
                      ...(outcome === 'wavered' ? { wavering: true } : {}),
                    }
                  : instance,
              ),
            },
          },
        },
      };
    }
  }

  return { state: nextState, events };
}

function applyMoraleChangeInternal(
  state: BattleState,
  actor: PlayerId,
  target: PlayerId,
  row: BattleRow,
  deltaAmount: number,
): BattleActionResult {
  if (!Number.isInteger(deltaAmount)) {
    throw new BattleActionError(
      'INVALID_MORALE_DELTA',
      `Morale change must be an integer: ${deltaAmount}`,
    );
  }
  const targetState = state.sides[target];
  const before = targetState.morale[row];
  const morale = Math.max(-2, Math.min(2, before + deltaAmount));
  const delta = morale - before;
  if (delta === 0) return { state, events: [] };

  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [target]: {
          ...targetState,
          morale: { ...targetState.morale, [row]: morale },
        },
      },
    },
    events: [
      {
        type: 'morale-changed',
        actor,
        target,
        row,
        delta,
        morale,
      },
    ],
  };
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
    .map(cleanCardForNextRound);
  const deck = [...side.deck];
  const nextCard = deck.pop();
  const refreshedHand = side.hand.map(cleanCardForNextRound);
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
      rowBonus: { close: 0, ranged: 0, siege: 0 },
      deck,
      hand: nextCard ? [...refreshedHand, cleanCardForNextRound(nextCard)] : refreshedHand,
      grave: [...side.grave, ...discarded],
      board: { close: [], ranged: [], siege: [] },
      reserve: null,
      fortification,
      hiddenOrder: side.hiddenOrder
        ? {
            ...side.hiddenOrder,
            sourceCard: { ...side.hiddenOrder.sourceCard },
          }
        : null,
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
    targetHiddenOrderUid?: string;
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
      ...(options.targetHiddenOrderUid
        ? { targetHiddenOrderUid: options.targetHiddenOrderUid }
        : {}),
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
    ...(options.targetHiddenOrderUid
      ? { targetHiddenOrderUid: options.targetHiddenOrderUid }
      : {}),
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
    allowHeroDamage?: boolean;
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
    (definition.hero &&
      !params.fromArtillery &&
      !params.fromExplosion &&
      !params.allowHeroDamage) ||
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

function stealPowderForHiddenOrder(
  state: BattleState,
  owner: PlayerId,
): BattleActionResult {
  const opponent: PlayerId = owner === 'player' ? 'ai' : 'player';
  const oppSide = state.sides[opponent];
  const ownerSide = state.sides[owner];
  const stolen = Math.min(2, oppSide.powder);
  if (stolen <= 0) return { state, events: [] };

  const oppPowderAfter = oppSide.powder - stolen;
  const ownerPowderAfter = Math.min(3, ownerSide.powder + stolen);
  const ownerDelta = ownerPowderAfter - ownerSide.powder;
  const ownerOverflow = ownerSide.powder + stolen > 3;

  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [opponent]: { ...oppSide, powder: oppPowderAfter },
        [owner]: { ...ownerSide, powder: ownerPowderAfter },
      },
    },
    events: [
      {
        type: 'powder-changed',
        actor: opponent,
        delta: -stolen,
        powder: oppPowderAfter,
        reason: 'hidden-order',
      },
      {
        type: 'powder-changed',
        actor: owner,
        delta: ownerDelta,
        powder: ownerPowderAfter,
        ...(ownerOverflow ? { overflow: true } : {}),
        reason: 'hidden-order',
      },
    ],
  };
}

function tickHiddenOrderForTurnStart(
  state: BattleState,
  owner: PlayerId,
  resumeActivePlayer: PlayerId,
  pendingNextTurnTick?: PlayerId,
): BattleActionResult {
  const side = state.sides[owner];
  const order = side.hiddenOrder;
  if (!order) {
    return {
      state: {
        ...state,
        activePlayer: resumeActivePlayer,
        phase: turnPhase(resumeActivePlayer),
      },
      events: [],
    };
  }

  const nextCounter = order.counter - 1;
  if (nextCounter > 0) {
    return {
      state: {
        ...state,
        activePlayer: resumeActivePlayer,
        phase: turnPhase(resumeActivePlayer),
        sides: {
          ...state.sides,
          [owner]: {
            ...side,
            hiddenOrder: { ...order, counter: nextCounter },
          },
        },
      },
      events: [
        {
          type: 'hidden-order-ticked',
          owner,
          cardUid: order.uid,
          counter: nextCounter,
        },
      ],
    };
  }

  // Hypothetical preview on an unrevealed opponent order: never guess bluff/fizzle/effect
  if (order.definitionId === HIDDEN_ORDER_UNKNOWN_ID) {
    return {
      state: {
        ...state,
        activePlayer: resumeActivePlayer,
        phase: turnPhase(resumeActivePlayer),
        sides: {
          ...state.sides,
          [owner]: {
            ...side,
            hiddenOrder: { ...order, counter: 0 },
          },
        },
      },
      events: [
        {
          type: 'hidden-order-ticked',
          owner,
          cardUid: order.uid,
          counter: 0,
        },
      ],
    };
  }

  // Counter reached 0 -> activate!
  if (order.isBluff) {
    const returnedCard = cleanCardForNextRound(order.sourceCard);
    return {
      state: {
        ...state,
        activePlayer: resumeActivePlayer,
        phase: turnPhase(resumeActivePlayer),
        sides: {
          ...state.sides,
          [owner]: {
            ...side,
            hiddenOrder: null,
            hand: [...side.hand, returnedCard],
          },
        },
      },
      events: [
        {
          type: 'hidden-order-bluff-returned',
          owner,
          cardUid: order.uid,
        },
      ],
    };
  }

  const spec = getHiddenOrderActivationSpec(state, owner, order.definitionId);
  if (spec.kind === 'fizzle') {
    const discarded = cleanCardForNextRound(order.sourceCard);
    return {
      state: {
        ...state,
        activePlayer: resumeActivePlayer,
        phase: turnPhase(resumeActivePlayer),
        sides: {
          ...state.sides,
          [owner]: {
            ...side,
            hiddenOrder: null,
            grave: [...side.grave, discarded],
          },
        },
      },
      events: [
        {
          type: 'hidden-order-fizzled',
          owner,
          cardUid: order.uid,
          definitionId: order.definitionId,
        },
      ],
    };
  }

  if (spec.kind === 'auto-powder-only') {
    const discarded = cleanCardForNextRound(order.sourceCard);
    const clearedState: BattleState = {
      ...state,
      sides: {
        ...state.sides,
        [owner]: {
          ...side,
          hiddenOrder: null,
          grave: [...side.grave, discarded],
        },
      },
    };
    const stolenResult = stealPowderForHiddenOrder(clearedState, owner);
    return {
      state: {
        ...stolenResult.state,
        activePlayer: resumeActivePlayer,
        phase: turnPhase(resumeActivePlayer),
      },
      events: [
        {
          type: 'hidden-order-activated',
          owner,
          cardUid: order.uid,
          definitionId: order.definitionId,
        },
        ...stolenResult.events,
      ],
    };
  }

  // Requires owner to pick a target at activation (before playing card / firing artillery)
  return {
    state: {
      ...state,
      activePlayer: owner,
      phase: turnPhase(owner),
      pendingHiddenOrderActivation: {
        owner,
        cardUid: order.uid,
        definitionId: order.definitionId,
        resumeActivePlayer,
        ...(pendingNextTurnTick ? { pendingNextTurnTick } : {}),
      },
      sides: {
        ...state.sides,
        [owner]: {
          ...side,
          hiddenOrder: { ...order, counter: 0 },
        },
      },
    },
    events: [
      {
        type: 'hidden-order-pending',
        owner,
        cardUid: order.uid,
        definitionId: order.definitionId,
      },
    ],
  };
}

function advanceTurnAfterAction(
  state: BattleState,
  actor: PlayerId,
): BattleActionResult {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const opponentPassed = state.sides[opponent].passed;

  if (!opponentPassed) {
    return tickHiddenOrderForTurnStart(state, opponent, opponent);
  }

  // Opponent has already passed: opponent's skipped turn ticks their hidden order first,
  // then actor's next turn starts and ticks actor's hidden order.
  const opponentTick = tickHiddenOrderForTurnStart(
    state,
    opponent,
    actor,
    actor,
  );
  if (opponentTick.state.pendingHiddenOrderActivation) {
    return opponentTick;
  }
  const actorTick = tickHiddenOrderForTurnStart(
    opponentTick.state,
    actor,
    actor,
  );
  return {
    state: actorTick.state,
    events: [...opponentTick.events, ...actorTick.events],
  };
}

function applyDamageToHiddenOrder(
  state: BattleState,
  actor: PlayerId,
  target: PlayerId,
  amount: number,
  options: {
    retaliationTargetUid?: string;
    resumeActivePlayer?: PlayerId;
  } = {},
): BattleActionResult {
  const targetSide = state.sides[target];
  const order = targetSide.hiddenOrder;
  if (!order || amount <= 0) return { state, events: [] };

  // Active fortification intercepts artillery shots aimed at the face-down order slot
  if (targetSide.fortification) {
    return applyDamageToFortification(state, actor, target, amount, {
      intercepted: true,
      targetHiddenOrderUid: order.uid,
      retaliationTargetUid: options.retaliationTargetUid,
      resumeActivePlayer: options.resumeActivePlayer,
    });
  }

  const durabilityBefore = order.durability;
  const durabilityAfter = Math.max(0, durabilityBefore - amount);
  const destroyed = durabilityAfter <= 0;
  const events: BattleEvent[] = [
    {
      type: 'hidden-order-damaged',
      actor,
      target,
      cardUid: order.uid,
      amount,
      durabilityBefore,
      durabilityAfter,
      maxDurability: order.maxDurability,
    },
  ];

  if (!destroyed) {
    return {
      state: {
        ...state,
        sides: {
          ...state.sides,
          [target]: {
            ...targetSide,
            hiddenOrder: { ...order, durability: durabilityAfter },
          },
        },
      },
      events,
    };
  }

  const discarded = cleanCardForNextRound(order.sourceCard);
  events.push({
    type: 'hidden-order-destroyed',
    actor,
    target,
    cardUid: order.uid,
    definitionId: order.definitionId,
    isBluff: order.isBluff,
    reason: 'artillery',
  });

  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [target]: {
          ...targetSide,
          hiddenOrder: null,
          grave: [...targetSide.grave, discarded],
        },
      },
    },
    events,
  };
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
    const enterRecon =
      state.recon && hand.length > 0 && state.sides.ai.hand.length > 0;
    return {
      state: {
        ...state,
        phase: enterRecon
          ? 'RECON'
          : state.nextStarter === 'player'
            ? 'PLAYER_TURN'
            : 'AI_TURN',
        activePlayer: enterRecon ? 'player' : state.nextStarter,
        roundStarters: enterRecon
          ? state.roundStarters
          : { ...state.roundStarters, 1: state.nextStarter },
        sides: { ...state.sides, player: { ...side, hand, deck } },
      },
      events: [...events, { type: 'mulligan-finished', actor: 'player', swapped: uids.length }],
    };
  }
  if (action.type === 'SUBMIT_RECON') {
    if (state.phase !== 'RECON' || state.reconResult !== null) {
      throw new BattleActionError(
        'INVALID_PHASE',
        `Cannot submit recon bid during phase ${state.phase}`,
      );
    }
    const side = state.sides[action.actor];
    const bidCard = side.hand.find((card) => card.uid === action.cardUid);
    if (!bidCard) {
      throw new BattleActionError(
        'CARD_NOT_IN_HAND',
        `Recon card ${action.cardUid} is not in ${action.actor}'s hand`,
      );
    }
    const nextPendingBids: Partial<Record<PlayerId, string>> = {
      ...state.reconPendingBids,
      [action.actor]: action.cardUid,
    };
    const playerBidUid = nextPendingBids.player;
    const aiBidUid = nextPendingBids.ai;
    if (!playerBidUid || !aiBidUid) {
      return {
        state: {
          ...state,
          reconPendingBids: nextPendingBids,
        },
        events: [{ type: 'recon-bid-submitted', actor: action.actor }],
      };
    }

    const playerCard = state.sides.player.hand.find((c) => c.uid === playerBidUid);
    const aiCard = state.sides.ai.hand.find((c) => c.uid === aiBidUid);
    if (!playerCard || !aiCard) {
      throw new BattleActionError(
        'CARD_NOT_IN_HAND',
        'Both recon bid cards must be in hand',
      );
    }
    const playerDef = cardDefinitions.get(playerCard.definitionId);
    const aiDef = cardDefinitions.get(aiCard.definitionId);
    if (!playerDef || !aiDef) {
      throw new BattleActionError(
        'INVALID_SETUP',
        'Unknown card definition in recon bid',
      );
    }
    const playerProfile = getReconCardProfile(playerDef);
    const aiProfile = getReconCardProfile(aiDef);

    let winner: PlayerId;
    let reason: ReconResolutionReason;
    let coinWinner: PlayerId | null = null;
    let returnedToHand = false;
    let rngState = state.rngState;

    if (playerProfile.strength !== aiProfile.strength) {
      winner = playerProfile.strength > aiProfile.strength ? 'player' : 'ai';
      reason = 'strength';
    } else if (
      RECON_TYPE_RANK[playerProfile.cardType] !==
      RECON_TYPE_RANK[aiProfile.cardType]
    ) {
      winner =
        RECON_TYPE_RANK[playerProfile.cardType] >
        RECON_TYPE_RANK[aiProfile.cardType]
          ? 'player'
          : 'ai';
      reason = 'type';
    } else {
      const coin = nextRandom(rngState);
      rngState = coin.nextState;
      coinWinner = coin.value < 0.5 ? 'player' : 'ai';
      winner = coinWinner;
      reason = 'coin';
      returnedToHand = true;
    }

    const reconResult: ReconResult = {
      bids: {
        player: {
          cardUid: playerCard.uid,
          definitionId: playerCard.definitionId,
          strength: playerProfile.strength,
          cardType: playerProfile.cardType,
        },
        ai: {
          cardUid: aiCard.uid,
          definitionId: aiCard.definitionId,
          strength: aiProfile.strength,
          cardType: aiProfile.cardType,
        },
      },
      winner,
      reason,
      coinWinner,
      returnedToHand,
    };

    const nextSides: Record<PlayerId, BattleSideState> = returnedToHand
      ? state.sides
      : {
          player: {
            ...state.sides.player,
            hand: state.sides.player.hand.filter((c) => c.uid !== playerCard.uid),
            grave: [
              ...state.sides.player.grave,
              cleanCardForNextRound(playerCard),
            ],
          },
          ai: {
            ...state.sides.ai,
            hand: state.sides.ai.hand.filter((c) => c.uid !== aiCard.uid),
            grave: [...state.sides.ai.grave, cleanCardForNextRound(aiCard)],
          },
        };

    return {
      state: {
        ...state,
        rngState,
        phase: 'RECON',
        activePlayer: 'player',
        nextStarter: winner,
        reconPendingBids: {},
        reconResult,
        roundStarters: { ...state.roundStarters, 1: winner },
        roundStartReason: 'recon',
        sides: nextSides,
      },
      events: [
        { type: 'recon-bid-submitted', actor: action.actor },
        { type: 'recon-resolved', result: reconResult },
      ],
    };
  }
  if (action.type === 'FINISH_RECON') {
    if (state.phase !== 'RECON' || state.reconResult === null) {
      throw new BattleActionError(
        'INVALID_PHASE',
        `Cannot finish recon during phase ${state.phase}`,
      );
    }
    const starter = state.reconResult.winner;
    return {
      state: {
        ...state,
        phase: turnPhase(starter),
        activePlayer: starter,
        nextStarter: starter,
      },
      events: [],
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
      if (card.definitionId === HIDDEN_CARD_UNKNOWN_ID) {
        sides[actor] = { ...side, reserve: null };
        continue;
      }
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

    const endRoundLoyalty = resolveMercenaryLoyaltyTests(resolvedState, events);
    resolvedState = endRoundLoyalty.state;
    events.push(...endRoundLoyalty.events);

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
    if (matchOver) {
      for (const owner of ['player', 'ai'] as const) {
        const order = resolvedSides[owner].hiddenOrder;
        if (!order) continue;
        resolvedSides[owner] = {
          ...resolvedSides[owner],
          hiddenOrder: null,
          grave: [
            ...resolvedSides[owner].grave,
            cleanCardForNextRound(order.sourceCard),
          ],
        };
        events.push({
          type: 'hidden-order-expired',
          owner,
          cardUid: order.uid,
        });
      }
    }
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
        pendingHiddenOrderActivation: null,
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

    const previousStarter: PlayerId =
      state.roundStarters[state.round] ?? state.nextStarter ?? 'player';
    const starter: PlayerId =
      state.roundResult.winner === 'draw'
        ? previousStarter === 'player'
          ? 'ai'
          : 'player'
        : state.roundResult.winner;
    const roundStartReason: RoundStartReason =
      state.roundResult.winner === 'draw' ? 'prev-draw' : 'prev-winner';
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

    const startedState: BattleState = {
      ...state,
      round,
      phase: turnPhase(starter),
      activePlayer: starter,
      nextStarter: starter,
      roundStarters: { ...state.roundStarters, [round]: starter },
      roundStartReason,
      roundResult: null,
      weather: { frost: false, fog: false, rain: false },
      pendingFortificationRetaliation: null,
      pendingHiddenOrderActivation: null,
      sides,
    };
    const starterTick = tickHiddenOrderForTurnStart(
      startedState,
      starter,
      starter,
    );

    return {
      state: starterTick.state,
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
        ...starterTick.events,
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
    const loyalty = resolveMercenaryLoyaltyTests(damageResult.state, damageResult.events);
    const nextPending = loyalty.state.pendingFortificationRetaliation;
    if (nextPending) {
      return {
        state: {
          ...loyalty.state,
          pendingFortificationRetaliation: {
            ...nextPending,
            resumeActivePlayer: pending.resumeActivePlayer,
            ...(pending.endsTurn ? { endsTurn: true, turnEndedBy: pending.turnEndedBy } : {}),
            ...(pending.pendingNextTurnTick ? { pendingNextTurnTick: pending.pendingNextTurnTick } : {}),
          },
          activePlayer: nextPending.chooser,
          phase: turnPhase(nextPending.chooser),
        },
        events: [...damageResult.events, ...loyalty.events],
      };
    }
    if (pending.endsTurn && pending.turnEndedBy) {
      const turnResult = advanceTurnAfterAction(loyalty.state, pending.turnEndedBy);
      return {
        state: turnResult.state,
        events: [...damageResult.events, ...loyalty.events, ...turnResult.events],
      };
    }
    if (pending.pendingNextTurnTick) {
      const tickResult = tickHiddenOrderForTurnStart(
        loyalty.state,
        pending.pendingNextTurnTick,
        pending.resumeActivePlayer,
      );
      return {
        state: tickResult.state,
        events: [...damageResult.events, ...loyalty.events, ...tickResult.events],
      };
    }
    return {
      state: {
        ...loyalty.state,
        activePlayer: pending.resumeActivePlayer,
        phase: turnPhase(pending.resumeActivePlayer),
      },
      events: [...damageResult.events, ...loyalty.events],
    };
  }

  if (action.type === 'RESOLVE_HIDDEN_ORDER') {
    const pending = state.pendingHiddenOrderActivation;
    if (!pending) {
      throw new BattleActionError(
        'INVALID_PHASE',
        'No pending hidden order activation to resolve',
      );
    }
    if (action.actor !== pending.owner) {
      throw new BattleActionError(
        'NOT_ACTIVE_PLAYER',
        `${action.actor} cannot resolve hidden order for ${pending.owner}`,
      );
    }
    const owner = pending.owner;
    const opponent: PlayerId = owner === 'player' ? 'ai' : 'player';
    const ownerSide = state.sides[owner];
    const order = ownerSide.hiddenOrder;
    if (!order || order.uid !== pending.cardUid) {
      throw new BattleActionError(
        'INVALID_PHASE',
        'Pending hidden order is no longer on the slot',
      );
    }

    const spec = getHiddenOrderActivationSpec(state, owner, order.definitionId);
    const discarded = cleanCardForNextRound(order.sourceCard);
    let nextState: BattleState = {
      ...state,
      pendingHiddenOrderActivation: null,
      sides: {
        ...state.sides,
        [owner]: {
          ...ownerSide,
          hiddenOrder: null,
          grave: [...ownerSide.grave, discarded],
        },
      },
    };
    const events: BattleEvent[] = [];

    if (spec.kind === 'choose-row') {
      const targetRow = action.targetRow;
      if (!targetRow || !spec.rows.includes(targetRow)) {
        throw new BattleActionError(
          'INVALID_HIDDEN_ORDER_TARGET',
          `Hidden order ${order.definitionId} requires a valid target row`,
        );
      }
      events.push({
        type: 'hidden-order-activated',
        owner,
        cardUid: order.uid,
        definitionId: order.definitionId,
        targetRow,
      });

      if (order.definitionId === 'hist_fr_pajeczyna_richelieu') {
        const moraleResult = applyMoraleChangeInternal(
          nextState,
          owner,
          opponent,
          targetRow,
          -2,
        );
        nextState = moraleResult.state;
        events.push(...moraleResult.events);
        const currentOwner = nextState.sides[owner];
        const deck = [...currentOwner.deck];
        const drawn = deck.pop();
        if (drawn) {
          nextState = {
            ...nextState,
            sides: {
              ...nextState.sides,
              [owner]: {
                ...currentOwner,
                deck,
                hand: [...currentOwner.hand, drawn],
              },
            },
          };
          events.push({
            type: 'cards-drawn',
            actor: owner,
            count: 1,
            cardUids: [drawn.uid],
          });
        }
      } else if (order.definitionId === 'hist_nt_falszywy_odwrot') {
        const currentOwner = nextState.sides[owner];
        const nextRowBonus = (currentOwner.rowBonus[targetRow] ?? 0) + 4;
        nextState = {
          ...nextState,
          sides: {
            ...nextState.sides,
            [owner]: {
              ...currentOwner,
              rowBonus: {
                ...currentOwner.rowBonus,
                [targetRow]: nextRowBonus,
              },
            },
          },
        };
        events.push({
          type: 'row-bonus-changed',
          actor: owner,
          target: owner,
          row: targetRow,
          delta: 4,
          rowBonus: nextRowBonus,
        });
        const moraleResult = applyMoraleChangeInternal(
          nextState,
          owner,
          owner,
          targetRow,
          1,
        );
        nextState = moraleResult.state;
        events.push(...moraleResult.events);
      }
    } else if (spec.kind === 'choose-unit') {
      const chosen = spec.candidates.find(
        (candidate) =>
          candidate.cardUid === action.targetCardUid &&
          (!action.targetRow || candidate.row === action.targetRow),
      );
      if (!chosen) {
        throw new BattleActionError(
          'INVALID_HIDDEN_ORDER_TARGET',
          `Card ${action.targetCardUid ?? 'none'} is not a legal target for ${order.definitionId}`,
        );
      }
      events.push({
        type: 'hidden-order-activated',
        owner,
        cardUid: order.uid,
        definitionId: order.definitionId,
        targetRow: chosen.row,
        targetCardUid: chosen.cardUid,
      });

      if (order.definitionId === 'hist_os_rajd_akinci' && !spec.fallbackUsed) {
        const stolen = stealPowderForHiddenOrder(nextState, owner);
        nextState = stolen.state;
        events.push(...stolen.events);
      }

      const targetCard = nextState.sides[opponent].board[chosen.row].find(
        (card) => card.uid === chosen.cardUid,
      );
      const targetDef = targetCard
        ? cardDefinitions.get(targetCard.definitionId)
        : undefined;
      const targetFort = nextState.sides[opponent].fortification;
      const interceptedByWall =
        targetFort !== null &&
        canFortificationIntercept(targetFort.definitionId, 'ranged', chosen.row);
      const amount =
        targetDef?.hero && spec.heroMaxDamage !== undefined && !interceptedByWall
          ? spec.heroMaxDamage
          : spec.damage;

      const dmgResult = applyUnitDamageInternal(nextState, {
        actor: owner,
        target: opponent,
        row: chosen.row,
        cardUid: chosen.cardUid,
        amount,
        source: 'ranged',
        allowHeroDamage: order.definitionId === 'hist_pl_zasadzka_las',
        retaliationTargetUid: action.retaliationTargetUid,
        resumeActivePlayer: pending.resumeActivePlayer,
      });
      nextState = dmgResult.state;
      events.push(...dmgResult.events);

      if (order.definitionId === 'hist_es_emboscada') {
        const moraleResult = applyMoraleChangeInternal(
          nextState,
          owner,
          opponent,
          chosen.row,
          -1,
        );
        nextState = moraleResult.state;
        events.push(...moraleResult.events);
      }
    } else if (spec.kind === 'auto-powder-only') {
      events.push({
        type: 'hidden-order-activated',
        owner,
        cardUid: order.uid,
        definitionId: order.definitionId,
      });
      const stolen = stealPowderForHiddenOrder(nextState, owner);
      nextState = stolen.state;
      events.push(...stolen.events);
    } else {
      events.push({
        type: 'hidden-order-fizzled',
        owner,
        cardUid: order.uid,
        definitionId: order.definitionId,
      });
    }

    const loyaltyResult = resolveMercenaryLoyaltyTests(nextState, events);
    nextState = loyaltyResult.state;
    events.push(...loyaltyResult.events);

    if (nextState.pendingFortificationRetaliation) {
      const retPending = nextState.pendingFortificationRetaliation;
      return {
        state: {
          ...nextState,
          pendingFortificationRetaliation: {
            ...retPending,
            resumeActivePlayer: pending.resumeActivePlayer,
            ...(pending.pendingNextTurnTick
              ? { pendingNextTurnTick: pending.pendingNextTurnTick }
              : {}),
          },
          activePlayer: retPending.chooser,
          phase: turnPhase(retPending.chooser),
        },
        events,
      };
    }

    if (pending.pendingNextTurnTick) {
      const tickResult = tickHiddenOrderForTurnStart(
        nextState,
        pending.pendingNextTurnTick,
        pending.resumeActivePlayer,
      );
      return {
        state: tickResult.state,
        events: [...events, ...tickResult.events],
      };
    }

    return {
      state: {
        ...nextState,
        activePlayer: pending.resumeActivePlayer,
        phase: turnPhase(pending.resumeActivePlayer),
      },
      events,
    };
  }

  if (state.pendingFortificationRetaliation) {
    throw new BattleActionError(
      'INVALID_PHASE',
      'Pending fortification retaliation target must be selected first',
    );
  }
  if (state.pendingHiddenOrderActivation) {
    throw new BattleActionError(
      'INVALID_PHASE',
      'Pending hidden order activation must be resolved first',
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
        case 'pl_l3':
          boostRow('ranged');
          damageTop(1, 2);
          break;
        case 'fr_l3':
          changeWeather({ frost: false, fog: false, rain: false });
          boostRow('ranged');
          break;
        case 'os_l3':
          drawOne();
          boostRow('close');
          break;
        case 'br_l3':
        case 'es_l3':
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

    const loyaltyResult = resolveMercenaryLoyaltyTests(nextState, events, {
      heroOrLeaderOpponent: opponent,
    });
    nextState = loyaltyResult.state;
    events.push(...loyaltyResult.events);

    const nextActor: PlayerId = state.sides[opponent].passed
      ? action.actor
      : opponent;
    if (nextState.pendingFortificationRetaliation) {
      const pending = {
        ...nextState.pendingFortificationRetaliation,
        resumeActivePlayer: nextActor,
        endsTurn: true,
        turnEndedBy: action.actor,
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
    const turnResult = advanceTurnAfterAction(nextState, action.actor);
    return {
      state: turnResult.state,
      events: [...events, ...turnResult.events],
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
    const moraleResult = applyMoraleChangeInternal(
      state,
      action.actor,
      action.target,
      action.row,
      action.delta,
    );
    if (moraleResult.events.length === 0) return moraleResult;
    const loyaltyResult = resolveMercenaryLoyaltyTests(
      moraleResult.state,
      moraleResult.events,
    );
    return {
      state: loyaltyResult.state,
      events: [...moraleResult.events, ...loyaltyResult.events],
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
    } else if (action.targetHiddenOrder) {
      if (!state.sides[action.target].hiddenOrder) {
        throw new BattleActionError('INVALID_POWDER_TARGET', 'Target side has no active hidden order');
      }
      damageResult = applyDamageToHiddenOrder(state, action.actor, action.target, shot, {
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
    const artilleryState: BattleState = {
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
    };
    const artilleryEvents: BattleEvent[] = [
      { type: 'powder-changed', actor: action.actor, delta: -sourceDefinition.shotCost, powder, reason: 'shot' },
      ...(moraleDelta ? [{ type: 'morale-changed' as const, actor: action.actor, target: action.actor, row: 'siege' as const, delta: moraleDelta, morale }] : []),
      ...damageResult.events,
    ];
    const artilleryLoyalty = resolveMercenaryLoyaltyTests(artilleryState, artilleryEvents);
    return {
      state: artilleryLoyalty.state,
      events: [...artilleryEvents, ...artilleryLoyalty.events],
    };
  }

  if (action.type === 'DEAL_DAMAGE') {
    const result = applyUnitDamageInternal(state, action);
    const loyalty = resolveMercenaryLoyaltyTests(result.state, result.events);
    const combinedState = loyalty.state;
    const combinedEvents = [...result.events, ...loyalty.events];
    if (combinedState.pendingFortificationRetaliation) {
      const pending = combinedState.pendingFortificationRetaliation;
      return {
        state: {
          ...combinedState,
          activePlayer: pending.chooser,
          phase: turnPhase(pending.chooser),
        },
        events: combinedEvents,
      };
    }
    return { state: combinedState, events: combinedEvents };
  }

  if (action.type === 'DEAL_ROW_DAMAGE') {
    const result = applyRowDamageInternal(state, action);
    const loyalty = resolveMercenaryLoyaltyTests(result.state, result.events);
    const combinedState = loyalty.state;
    const combinedEvents = [...result.events, ...loyalty.events];
    if (combinedState.pendingFortificationRetaliation) {
      const pending = combinedState.pendingFortificationRetaliation;
      return {
        state: {
          ...combinedState,
          activePlayer: pending.chooser,
          phase: turnPhase(pending.chooser),
        },
        events: combinedEvents,
      };
    }
    return { state: combinedState, events: combinedEvents };
  }

  const opponent: PlayerId = action.actor === 'player' ? 'ai' : 'player';
  if (action.type === 'BRIBE_MERCENARY') {
    if (action.target !== opponent) {
      throw new BattleActionError(
        'INVALID_BRIBE_TARGET',
        'Bribery must target an opposing mercenary',
      );
    }
    const discardIndex = actorState.hand.findIndex(
      (instance) => instance.uid === action.discardCardUid,
    );
    if (discardIndex < 0) {
      throw new BattleActionError(
        'CARD_NOT_IN_HAND',
        `Card instance ${action.discardCardUid} is not in ${action.actor}'s hand`,
      );
    }
    const targetSide = state.sides[opponent];
    const targetCard = targetSide.board[action.row].find(
      (instance) => instance.uid === action.cardUid,
    );
    const targetDef = targetCard
      ? cardDefinitions.get(targetCard.definitionId)
      : undefined;
    if (!targetCard || !targetDef?.mercenary) {
      throw new BattleActionError(
        'INVALID_BRIBE_TARGET',
        `Card ${action.cardUid} is not a valid mercenary bribe target`,
      );
    }
    if (targetSide.morale[action.row] >= 1) {
      throw new BattleActionError(
        'BRIBE_BLOCKED_BY_MORALE',
        'Dobrze prowadzeni najemnicy nie biorą łapówek',
      );
    }

    const discardedCard = actorState.hand[discardIndex]!;
    const actorHand = actorState.hand.filter((_, index) => index !== discardIndex);
    const actorGrave = [...actorState.grave, cleanCardForNextRound(discardedCard)];
    const afterDiscard: BattleState = {
      ...state,
      sides: {
        ...state.sides,
        [action.actor]: {
          ...actorState,
          hand: actorHand,
          grave: actorGrave,
        },
      },
    };
    const fled = fleeMercenaryToHand(
      afterDiscard,
      opponent,
      action.row,
      targetCard.uid,
    );
    const turnResult = advanceTurnAfterAction(fled.state, action.actor);
    return {
      state: turnResult.state,
      events: [
        {
          type: 'mercenary-bribed',
          actor: action.actor,
          target: opponent,
          row: action.row,
          cardUid: targetCard.uid,
          definitionId: targetCard.definitionId,
          discardedCardUid: discardedCard.uid,
          discardedDefinitionId: discardedCard.definitionId,
        },
        ...fled.events,
        ...turnResult.events,
      ],
    };
  }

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
    if (instance.fledThisRound) {
      throw new BattleActionError(
        'MERCENARY_FLED_THIS_ROUND',
        'Ten najemnik uciekł w tej rundzie i nie może wrócić na pole bitwy przed następną rundą',
      );
    }
    const definition = cardDefinitions.get(instance.definitionId);
    if (!definition) {
      throw new BattleActionError(
        'INVALID_SETUP',
        `Unknown card definition: ${instance.definitionId}`,
      );
    }
    if (action.playAsBluff || definition.hiddenOrder) {
      if (actorState.hiddenOrder) {
        throw new BattleActionError(
          'HIDDEN_ORDER_ALREADY_ACTIVE',
          'Zakryty rozkaz już czeka',
        );
      }
      const hand = [...actorState.hand];
      hand.splice(handIndex, 1);
      const isBluff = action.playAsBluff === true;
      const placedState: BattleState = {
        ...state,
        sides: {
          ...state.sides,
          [action.actor]: {
            ...actorState,
            hand,
            hiddenOrder: {
              uid: instance.uid,
              definitionId: definition.id,
              isBluff,
              counter: 2,
              durability: 3,
              maxDurability: 3,
              revealedToOpponent: false,
              sourceCard: cleanCardForNextRound(instance),
            },
          },
        },
      };
      const turnResult = advanceTurnAfterAction(placedState, action.actor);
      return {
        state: turnResult.state,
        events: [
          {
            type: 'hidden-order-played',
            actor: action.actor,
            cardUid: instance.uid,
            counter: 2,
            durability: 3,
          },
          ...turnResult.events,
        ],
      };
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
      const fortPlacedState: BattleState = {
        ...state,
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
      };
      const turnResult = advanceTurnAfterAction(fortPlacedState, action.actor);
      return {
        state: turnResult.state,
        events: [...events, ...turnResult.events],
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
        volleyMode: action.volleyMode,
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
          applyMoraleChangeInternal(
            currentState,
            action.actor,
            target,
            row,
            delta,
          ),
      });
      if (!effectResult) {
        throw new BattleActionError(
          'CARD_EFFECT_REQUIRED',
          `Card ${instance.definitionId} requires its registered effect`,
        );
      }

      const loyaltyResult = resolveMercenaryLoyaltyTests(
        effectResult.state,
        effectResult.events,
      );
      const afterLoyaltyState = loyaltyResult.state;
      const pending = afterLoyaltyState.pendingFortificationRetaliation;
      if (pending) {
        return {
          state: {
            ...afterLoyaltyState,
            pendingFortificationRetaliation: {
              ...pending,
              resumeActivePlayer,
              endsTurn: true,
              turnEndedBy: action.actor,
            },
            phase: turnPhase(pending.chooser),
            activePlayer: pending.chooser,
          },
          events: [...effectResult.events, ...loyaltyResult.events],
        };
      }
      const turnResult = advanceTurnAfterAction(afterLoyaltyState, action.actor);
      return {
        state: turnResult.state,
        events: [
          ...effectResult.events,
          ...loyaltyResult.events,
          ...turnResult.events,
        ],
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
          'Salwa wymaga wskazania celu przeciwnika.',
        );
      }

      const selectedTarget = action.salwaTargetUid
        ? candidates.find(({ target }) => target.uid === action.salwaTargetUid)
        : candidates[0];
      if (action.salwaTargetUid && !selectedTarget) {
        throw new BattleActionError(
          'INVALID_ORDER_TARGET',
          'Wybrana karta nie jest prawidłowym celem Salwy.',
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
      volleyMode: action.volleyMode,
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
        applyMoraleChangeInternal(
          currentState,
          action.actor,
          target,
          row,
          delta,
        ),
    });
    const postEffectState = effectResult?.state ?? stateBeforeNextTurn;
    const preLoyaltyEvents: BattleEvent[] = [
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
    ];
    const placedOnBoard = postEffectState.sides[action.actor].board[
      action.row
    ].find((candidate) => candidate.uid === instance.uid);
    const triggersStrongUnit =
      !definition.hero &&
      placedOnBoard !== undefined &&
      scoreBattleCard(
        postEffectState,
        action.actor,
        action.row,
        placedOnBoard,
      ) >= 9;
    const loyaltyResult = resolveMercenaryLoyaltyTests(
      postEffectState,
      preLoyaltyEvents,
      {
        ...(definition.hero ? { heroOrLeaderOpponent: opponent } : {}),
        ...(triggersStrongUnit
          ? { strongUnitOpponent: { side: opponent, row: action.row } }
          : {}),
      },
    );
    const finalState = loyaltyResult.state;
    const pending = finalState.pendingFortificationRetaliation;
    if (pending) {
      return {
        state: {
          ...finalState,
          pendingFortificationRetaliation: {
            ...pending,
            resumeActivePlayer,
            endsTurn: true,
            turnEndedBy: action.actor,
          },
          phase: turnPhase(pending.chooser),
          activePlayer: pending.chooser,
        },
        events: [...preLoyaltyEvents, ...loyaltyResult.events],
      };
    }
    const turnResult = advanceTurnAfterAction(finalState, action.actor);
    return {
      state: turnResult.state,
      events: [
        ...preLoyaltyEvents,
        ...loyaltyResult.events,
        ...turnResult.events,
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

  const passedState: BattleState = {
    ...state,
    phase: turnPhase(opponent),
    activePlayer: opponent,
    sides,
  };
  const turnResult = advanceTurnAfterAction(passedState, action.actor);
  return {
    state: turnResult.state,
    events: [...events, ...turnResult.events],
  };
}

export function getMatchWinner(state: BattleState): PlayerId | 'draw' {
  const playerGems = state.sides.player.gems;
  const aiGems = state.sides.ai.gems;
  if (playerGems > 0 && aiGems <= 0) return 'player';
  if (aiGems > 0 && playerGems <= 0) return 'ai';
  return 'draw';
}
