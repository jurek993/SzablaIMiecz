import { CARD_DEFINITIONS } from '../content/cards';
import { FACTION_DEFINITIONS } from '../content/factions';
import { TERRAIN_DEFINITIONS } from '../content/terrains';
import { resolveCardEffect } from './effects';

export type PlayerId = 'player' | 'ai';
export type BattleRow = 'close' | 'ranged' | 'siege';
export type BattleOrder = 'natarcie' | 'salwa' | 'manewr';
export type BattlePhase =
  | 'PLAYER_TURN'
  | 'AI_TURN'
  | 'ROUND_PENDING'
  | 'ROUND_END'
  | 'MATCH_END';

export interface CardInstance {
  uid: string;
  definitionId: string;
  damage: number;
  bonus: number;
  terrainPenalty?: number;
}

export interface BattleSideState {
  factionId: string;
  leaderId: string;
  leaderUsed: boolean;
  gems: number;
  passed: boolean;
  firstSiegeDmgReduced: boolean;
  vaubanShieldUsed: boolean;
  playedSiegeThisRound: boolean;
  unitDiedThisRound: boolean;
  horn: Record<BattleRow, boolean>;
  fireTokens: number;
  powder: number;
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
}

export interface BattleState {
  seed: number;
  rngState: number;
  round: number;
  phase: BattlePhase;
  activePlayer: PlayerId | null;
  nextStarter: PlayerId;
  terrainId: string;
  weather: {
    frost: boolean;
    fog: boolean;
    rain: boolean;
  };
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
  starter?: PlayerId;
  player: BattleSideSetup;
  ai: BattleSideSetup;
}

export type BattleAction = {
  type: 'PASS';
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
  fromSiegeEffect?: boolean;
} | {
  type: 'GAIN_POWDER';
  actor: PlayerId;
  sourceCardUid: string;
} | {
  type: 'USE_POWDER';
  actor: PlayerId;
  sourceCardUid: string;
  target: PlayerId;
  row: BattleRow;
  cardUid: string;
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
  portChoice?: 'powder' | 'exchange';
} | {
  type: 'END_ROUND';
} | {
  type: 'START_NEXT_ROUND';
  winner: PlayerId | 'draw';
};

export type BattleEvent =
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
  | {
      type: 'fire-changed';
      actor: PlayerId;
      delta: number;
      fireTokens: number;
      reason:
        | 'close-boost'
        | 'unit-played'
        | 'hist-conde'
        | 'hist-cabinet-noir';
    }
  | {
      type: 'powder-changed';
      actor: PlayerId;
      delta: number;
      powder: number;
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
  | 'INVALID_MANEUVER'
  | 'CARD_NOT_IN_DECK';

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
    firstSiegeDmgReduced: false,
    vaubanShieldUsed: false,
    playedSiegeThisRound: false,
    unitDiedThisRound: false,
    horn: { close: false, ranged: false, siege: false },
    fireTokens: 0,
    powder: startingPowder,
    ordersUsed: { natarcie: false, salwa: false, manewr: false },
    activeOrder: null,
    orderTriggered: false,
    morale: { close: 0, ranged: 0, siege: 0 },
    rowDebuff: { close: 0, ranged: 0, siege: 0 },
    deck: copyInstances(deck),
    hand: copyInstances(hand),
    grave: [],
    board: { close: [], ranged: [], siege: [] },
    reserve: null,
  };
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
  const startingPowder = input.terrainId === 'port' ? 2 : 1;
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
    weather: { frost: false, fog: false, rain: false },
    sides: { player, ai },
  };
}

function turnPhase(actor: PlayerId): BattlePhase {
  return actor === 'player' ? 'PLAYER_TURN' : 'AI_TURN';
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
): { side: BattleSideState; drawnCardUid: string | null } {
  const discarded = Object.values(side.board)
    .flat()
    .map((instance) => ({ ...instance, damage: 0, bonus: 0 }));
  const deck = [...side.deck];
  const nextCard = deck.pop();

  return {
    side: {
      ...side,
      leaderUsed: false,
      passed: false,
      firstSiegeDmgReduced: false,
      vaubanShieldUsed: false,
      playedSiegeThisRound: false,
      unitDiedThisRound: false,
      horn: { close: false, ranged: false, siege: false },
      fireTokens: 0,
      activeOrder: null,
      orderTriggered: false,
      morale: { close: 0, ranged: 0, siege: 0 },
      rowDebuff: { close: 0, ranged: 0, siege: 0 },
      deck,
      hand: nextCard ? [...side.hand, { ...nextCard }] : [...side.hand],
      grave: [...side.grave, ...discarded],
      board: { close: [], ranged: [], siege: [] },
      reserve: null,
    },
    drawnCardUid: nextCard?.uid ?? null,
  };
}

export function applyBattleAction(
  state: BattleState,
  action: BattleAction,
): BattleActionResult {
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
      sides[actor] = {
        ...side,
        reserve: null,
        board: {
          ...side.board,
          [row]: [...side.board[row], card],
        },
      };
      events.push({
        type: 'reserve-revealed',
        actor,
        row,
        cardUid: card.uid,
      });
    }

    return {
      state: { ...state, phase: 'ROUND_END', activePlayer: null, sides },
      events: [...events, { type: 'round-ended', round: state.round }],
    };
  }

  if (action.type === 'START_NEXT_ROUND') {
    if (state.phase !== 'ROUND_END') {
      throw new BattleActionError(
        'INVALID_PHASE',
        `Cannot start a round during phase ${state.phase}`,
      );
    }

    const starter: PlayerId = action.winner === 'ai' ? 'ai' : 'player';
    const playerReset = prepareSideForNextRound(state.sides.player);
    const aiReset = prepareSideForNextRound(state.sides.ai);
    const sides: Record<PlayerId, BattleSideState> = {
      player: playerReset.side,
      ai: aiReset.side,
    };

    const round = state.round + 1;
    return {
      state: {
        ...state,
        round,
        phase: turnPhase(starter),
        activePlayer: starter,
        nextStarter: starter,
        weather: { frost: false, fog: false, rain: false },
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
      ],
    };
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
          },
        },
      },
      events: [{ type: 'order-selected', actor: action.actor, order: action.order }],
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
        definition.immovable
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

  if (action.type === 'USE_POWDER') {
    if (actorState.powder < 1) {
      throw new BattleActionError(
        'INSUFFICIENT_POWDER',
        `${action.actor} has no Powder to spend`,
      );
    }

    const source = findOwnedCard(actorState, action.sourceCardUid);
    const sourceDefinition = source && cardDefinitions.get(source.definitionId);
    if (!sourceDefinition?.usesPowder) {
      throw new BattleActionError(
        'INVALID_POWDER_SOURCE',
        `Card ${action.sourceCardUid} cannot use Powder`,
      );
    }
    if (action.target === action.actor) {
      throw new BattleActionError(
        'INVALID_POWDER_TARGET',
        'Powder damage must target the opposing side',
      );
    }

    const targetCard = state.sides[action.target].board[action.row].find(
      (instance) => instance.uid === action.cardUid,
    );
    const targetDefinition =
      targetCard && cardDefinitions.get(targetCard.definitionId);
    if (
      !targetCard ||
      !targetDefinition ||
      targetDefinition.hero ||
      targetDefinition.special ||
      targetDefinition.traitor
    ) {
      throw new BattleActionError(
        'INVALID_POWDER_TARGET',
        `Card ${action.cardUid} cannot be damaged by Powder`,
      );
    }

    const damageResult = applyBattleAction(state, {
      type: 'DEAL_DAMAGE',
      actor: action.actor,
      target: action.target,
      row: action.row,
      cardUid: action.cardUid,
      amount: 2,
      fromSiegeEffect: sourceDefinition.row === 'siege',
    });
    const updatedActor = damageResult.state.sides[action.actor];
    return {
      state: {
        ...damageResult.state,
        sides: {
          ...damageResult.state.sides,
          [action.actor]: { ...updatedActor, powder: updatedActor.powder - 1 },
        },
      },
      events: [
        {
          type: 'powder-changed',
          actor: action.actor,
          delta: -1,
          powder: updatedActor.powder - 1,
        },
        ...damageResult.events,
      ],
    };
  }

  if (action.type === 'DEAL_DAMAGE') {
    if (!Number.isFinite(action.amount)) {
      throw new BattleActionError(
        'INVALID_DAMAGE_AMOUNT',
        `Damage amount must be finite: ${action.amount}`,
      );
    }
    if (action.amount <= 0) return { state, events: [] };

    const sides = { ...state.sides };
    let targetState = sides[action.target];
    const rowCards = targetState.board[action.row];
    const cardIndex = rowCards.findIndex(
      (instance) => instance.uid === action.cardUid,
    );
    if (cardIndex < 0) {
      throw new BattleActionError(
        'CARD_NOT_ON_BOARD',
        `Card instance ${action.cardUid} is not in ${action.target}'s ${action.row} row`,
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
    if (definition.hero || definition.special || definition.traitor) {
      return { state, events: [] };
    }

    let amount = action.amount;
    if (
      action.fromSiegeEffect &&
      state.terrainId === 'fortress' &&
      !sides[action.actor].firstSiegeDmgReduced
    ) {
      amount = Math.max(0, amount - 1);
      sides[action.actor] = {
        ...sides[action.actor],
        firstSiegeDmgReduced: true,
      };
    }

    targetState = sides[action.target];
    if (action.row === 'ranged') {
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
      action.row === 'siege' &&
      !targetState.vaubanShieldUsed &&
      targetState.board.siege.some(
        (instance) =>
          cardDefinitions.get(instance.definitionId)?.ability === 'hist_vauban',
      )
    ) {
      amount = Math.max(0, amount - 2);
      targetState = { ...targetState, vaubanShieldUsed: true };
      sides[action.target] = targetState;
    }

    const damage = targetCard.damage + amount;
    if (!Number.isFinite(damage)) {
      throw new BattleActionError(
        'INVALID_DAMAGE_AMOUNT',
        `Damage exceeds the supported range for ${action.cardUid}`,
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
        actor: action.actor,
        target: action.target,
        row: action.row,
        cardUid: action.cardUid,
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
        target: action.target,
        row: action.row,
        cardUid: action.cardUid,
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
            actor: action.actor,
            target: action.target,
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

    return {
      state: {
        ...state,
        sides: {
          ...sides,
          [action.target]: {
            ...targetState,
            grave,
            board: { ...targetState.board, [action.row]: updatedRow },
          },
        },
      },
      events,
    };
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
    if (definition.special || definition.traitor || definition.ability === 'spy') {
      if (definition.ability === 'spy' && definition.row !== action.row) {
        throw new BattleActionError(
          'INVALID_ROW',
          `Spy ${instance.definitionId} must be played in ${definition.row}`,
        );
      }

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
        dealDamage: (
          currentState,
          target,
          row,
          cardUid,
          amount,
          fromSiegeEffect,
        ) =>
          applyBattleAction(currentState, {
            type: 'DEAL_DAMAGE',
            actor: action.actor,
            target,
            row,
            cardUid,
            amount,
            fromSiegeEffect,
          }),
        adjustMorale: (currentState, target, row, delta) =>
          applyBattleAction(currentState, {
            type: 'ADJUST_MORALE',
            actor: action.actor,
            target,
            row,
            delta,
          }),
        usePowder: (currentState, target, row, cardUid) =>
          applyBattleAction(currentState, {
            type: 'USE_POWDER',
            actor: action.actor,
            sourceCardUid: instance.uid,
            target,
            row,
            cardUid,
          }),
      });
      if (!effectResult) {
        throw new BattleActionError(
          'CARD_EFFECT_REQUIRED',
          `Card ${instance.definitionId} requires its registered effect`,
        );
      }

      const remainsActive = state.sides[opponent].passed;
      return {
        state: {
          ...effectResult.state,
          phase: turnPhase(remainsActive ? action.actor : opponent),
          activePlayer: remainsActive ? action.actor : opponent,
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
        salwaDamageResult = applyBattleAction(state, {
          type: 'DEAL_DAMAGE',
          actor: action.actor,
          target: opponent,
          row: selectedTarget.row,
          cardUid: selectedTarget.target.uid,
          amount: 2,
          fromSiegeEffect: action.row === 'siege',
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
    const playedInstance = {
      ...instance,
      bonus:
        instance.bonus +
        (spendFireBoost ? 2 : 0) +
        (triggersNatarcie ? 3 : 0),
    };
    const actorStateAfterPlay: BattleSideState = {
      ...actorState,
      hand,
      fireTokens,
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
      dealDamage: (
        currentState,
        target,
        row,
        cardUid,
        amount,
        fromSiegeEffect,
      ) =>
        applyBattleAction(currentState, {
          type: 'DEAL_DAMAGE',
          actor: action.actor,
          target,
          row,
          cardUid,
          amount,
          fromSiegeEffect,
        }),
      adjustMorale: (currentState, target, row, delta) =>
        applyBattleAction(currentState, {
          type: 'ADJUST_MORALE',
          actor: action.actor,
          target,
          row,
          delta,
        }),
      usePowder: (currentState, target, row, cardUid) =>
        applyBattleAction(currentState, {
          type: 'USE_POWDER',
          actor: action.actor,
          sourceCardUid: instance.uid,
          target,
          row,
          cardUid,
        }),
    });
    return {
      state: {
        ...(effectResult?.state ?? stateBeforeNextTurn),
        phase: turnPhase(remainsActive ? action.actor : opponent),
        activePlayer: remainsActive ? action.actor : opponent,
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
