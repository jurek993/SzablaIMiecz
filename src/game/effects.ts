import type { CardEffectContext, CardEffectHandler } from './effects-context';
import { agileBoostEffect, artilleryEffect, chargeEffect, heroOrderEffect, logisticsEffect, moraleEffect, unitBoostEffect, volleyEffect } from './unit-effects';
import type { CardDefinition } from '../content/cards';
import { CARD_DEFINITIONS } from '../content/cards';
import type {
  BattleActionResult,
  BattleRow,
  BattleSeason,
  BattleState,
  CardInstance,
  PlayerId,
} from './battle';
import { nextRandom, shuffleWithSeed } from './rng';
import { scoreBattleCard } from './scoring';

const UNKNOWN_CARD_DEFINITION: CardDefinition = {
  id: '__hidden_card_unknown__',
  name: 'Nieznana karta',
  str: 999,
  row: 'special',
  ability: '',
  faction: 'neutral',
  source: 'special',
  special: true,
};

const cardDefinitions = new Map(CARD_DEFINITIONS.map((definition) => [definition.id, definition]));
function getCardDefinition(instance: CardInstance): CardDefinition {
  if (
    instance.definitionId === '__hidden_card_unknown__' ||
    instance.definitionId === '__hidden_order_unknown__'
  ) {
    return UNKNOWN_CARD_DEFINITION;
  }
  const definition = cardDefinitions.get(instance.definitionId);
  if (!definition) throw new RangeError(`Unknown card definition: ${instance.definitionId}`);
  return definition;
}


function exchangeHandCardWithDeck(
  state: BattleState,
  actor: PlayerId,
  handCardUid: string,
): BattleActionResult {
  const side = state.sides[actor];
  const returnedCard = side.hand.find(
    (instance) => instance.uid === handCardUid,
  );
  if (!returnedCard || side.deck.length === 0) {
    throw new RangeError(`Card ${handCardUid} cannot be exchanged`);
  }

  const shuffledDeck = shuffleWithSeed(
    [...side.deck, returnedCard],
    state.rngState,
  );
  const deck = [...shuffledDeck.items];
  const drawnCard = deck.pop();
  if (!drawnCard) {
    throw new RangeError('Could not draw a replacement card');
  }

  return {
    state: {
      ...state,
      rngState: shuffledDeck.nextState,
      sides: {
        ...state.sides,
        [actor]: {
          ...side,
          deck,
          hand: [
            ...side.hand.filter((instance) => instance.uid !== returnedCard.uid),
            drawnCard,
          ],
        },
      },
    },
    events: [
      {
        type: 'card-swapped-with-deck',
        actor,
        returnedCardUid: returnedCard.uid,
        drawnCardUid: drawnCard.uid,
      },
    ],
  };
}

const galeonEffect: CardEffectHandler = (context) => {
  const {
    state,
    actor,
    definition,
    targetCardUid,
    discardCardUid,
    portChoice,
  } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  let nextState = state;
  const events: BattleActionResult['events'] = [];

  if (targetCardUid) {
    const targetRow = (['close', 'ranged', 'siege'] as const).find((row) =>
      nextState.sides[opponent].board[row].some(
        (instance) => instance.uid === targetCardUid,
      ),
    );
    if (!targetRow) {
      throw new RangeError(`Card ${targetCardUid} is not on the opposing board`);
    }
    const damageResult = context.dealDamage(
      nextState,
      opponent,
      targetRow,
      targetCardUid,
      2,
      definition.row === 'siege',
      { source: 'artillery' },
    );
    nextState = damageResult.state;
    events.push(...damageResult.events);
  }

  if (nextState.terrainId === 'port') {
    if (!portChoice) {
      throw new RangeError('Galeon requires a Port bonus choice');
    }
    if (portChoice === 'powder') {
      const side = nextState.sides[actor];
      const powder = Math.min(3, side.powder + 1);
      const delta = powder - side.powder;
      if (delta > 0) {
        nextState = {
          ...nextState,
          sides: {
            ...nextState.sides,
            [actor]: { ...side, powder },
          },
        };
        events.push({
          type: 'powder-changed',
          actor,
          delta,
          powder,
        });
      }
    } else if (portChoice === 'exchange') {
      const side = nextState.sides[actor];
      if (side.hand.length > 0 && side.deck.length > 0) {
        if (!discardCardUid) {
          throw new RangeError('Galeon exchange requires a hand card choice');
        }
        const exchangeResult = exchangeHandCardWithDeck(
          nextState,
          actor,
          discardCardUid,
        );
        nextState = exchangeResult.state;
        events.push(...exchangeResult.events);
      }
    } else if (portChoice !== 'skip') {
      throw new RangeError(`Unknown Galeon Port choice: ${String(portChoice)}`);
    }
  } else if (portChoice) {
    throw new RangeError('Galeon Port bonuses are only available at Port');
  }

  return { state: nextState, events };
};

const herreruelosEffect: CardEffectHandler = ({
  state,
  actor,
  targetCardUid,
  targetPosition,
}) => {
  if (!targetCardUid) return { state, events: [] };
  const side = state.sides[actor];
  const ranged = [...side.board.ranged];
  const targetIndex = ranged.findIndex(
    (instance) => instance.uid === targetCardUid,
  );
  const target = ranged[targetIndex];
  if (
    !target ||
    getCardDefinition(target).hero ||
    getCardDefinition(target).immovable
  ) {
    throw new RangeError(`Card ${targetCardUid} cannot be moved by Herreruelos`);
  }
  ranged.splice(targetIndex, 1);
  if (
    typeof targetPosition !== 'number' ||
    !Number.isInteger(targetPosition) ||
    targetPosition < 0 ||
    targetPosition > ranged.length
  ) {
    throw new RangeError('Herreruelos requires a valid Ranged position');
  }
  ranged.splice(targetPosition, 0, {
    ...target,
    bonus: target.bonus + 1,
  });

  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [actor]: {
          ...side,
          board: { ...side.board, ranged },
        },
      },
    },
    events: [
      {
        type: 'card-moved',
        actor,
        cardUid: target.uid,
        fromRow: 'ranged',
        toRow: 'ranged',
      },
      {
        type: 'card-boosted',
        actor,
        row: 'ranged',
        cardUid: target.uid,
        delta: 1,
      },
    ],
  };
};

const condeEffect: CardEffectHandler = ({
  state,
  actor,
  targetCardUid,
  dealDamage,
}) => {
  if (!targetCardUid || targetCardUid === 'SKIP_POWDER') {
    return { state, events: [] };
  }
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const target = state.sides[opponent].board.close.find(
    (instance) => instance.uid === targetCardUid,
  );
  if (!target || getCardDefinition(target).hero) {
    throw new RangeError(`Card ${targetCardUid} is not a valid Condé target`);
  }
  const side = state.sides[actor];
  if (side.fireTokens < 1) {
    throw new RangeError('Condé requires one Fire token');
  }
  const fireTokens = side.fireTokens - 1;
  const fireState: BattleState = {
    ...state,
    sides: {
      ...state.sides,
      [actor]: { ...side, fireTokens },
    },
  };
  const damageResult = dealDamage(
    fireState,
    opponent,
    'close',
    target.uid,
    2,
    false,
    { source: 'melee' },
  );
  return {
    state: damageResult.state,
    events: [
      {
        type: 'fire-changed',
        actor,
        delta: -1,
        fireTokens,
        reason: 'hist-conde',
      },
      ...damageResult.events,
    ],
  };
};

const cossackReserveEffect: CardEffectHandler = ({
  state,
  actor,
  card,
  definition,
  row,
  targetCardUid,
}) => {
  if (targetCardUid !== 'RESERVE') return { state, events: [] };
  if (!definition.canReserve || (row !== 'close' && row !== 'ranged')) {
    throw new RangeError('This card cannot enter the selected reserve row');
  }
  const side = state.sides[actor];
  if (side.reserve) {
    throw new RangeError('A card is already held in the Hidden Reserve');
  }
  const boardRow = side.board[row];
  if (!boardRow.some((instance) => instance.uid === card.uid)) {
    throw new RangeError(`Reserved card ${card.uid} is missing from ${row}`);
  }

  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [actor]: {
          ...side,
          board: {
            ...side.board,
            [row]: boardRow.filter((instance) => instance.uid !== card.uid),
          },
          reserve: { card, row },
        },
      },
    },
    events: [{ type: 'reserve-set', actor, row }],
  };
};

const markietankaEffect: CardEffectHandler = ({
  state,
  actor,
  marketChoice,
  adjustMorale,
}) => {
  if (!marketChoice) {
    throw new RangeError('Markietanka requires a support choice');
  }
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const moraleResult = adjustMorale(state, actor, 'ranged', 1);
  let nextState = moraleResult.state;
  const events = [...moraleResult.events];

  if (marketChoice === 'powder') {
    const side = nextState.sides[actor];
    const powder = Math.min(3, side.powder + 1);
    if (powder > side.powder) {
      nextState = {
        ...nextState,
        sides: {
          ...nextState.sides,
          [actor]: { ...side, powder },
        },
      };
      events.push({
        type: 'powder-changed',
        actor,
        delta: powder - side.powder,
        powder,
      });
    }
  } else {
    const enemy = nextState.sides[opponent];
    const shuffled = shuffleWithSeed(enemy.hand, nextState.rngState);
    nextState = {
      ...nextState,
      rngState: shuffled.nextState,
    };
    events.push({
      type: 'scout-revealed',
      actor,
      target: opponent,
      handCardUids: shuffled.items.slice(0, 1).map((instance) => instance.uid),
      reserve: enemy.reserve
        ? { cardUid: enemy.reserve.card.uid, row: enemy.reserve.row }
        : null,
    });
  }

  return { state: nextState, events };
};

const cabinetNoirEffect: CardEffectHandler = (context) => {
  const { state, actor, row, swapHandCardUid } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const consumed = consumeCard(context, state, []);
  let nextState = consumed.state;
  const events = [...consumed.events];

  const side = nextState.sides[actor];
  const fireTokens = Math.min(3, side.fireTokens + 1);
  if (fireTokens > side.fireTokens) {
    nextState = {
      ...nextState,
      sides: {
        ...nextState.sides,
        [actor]: { ...side, fireTokens },
      },
    };
    events.push({
      type: 'fire-changed',
      actor,
      delta: fireTokens - side.fireTokens,
      fireTokens,
      reason: 'hist-cabinet-noir',
    });
  }

  const morale = context.adjustMorale(nextState, actor, row, 1);
  nextState = morale.state;
  events.push(...morale.events);

  const enemy = nextState.sides[opponent];
  const intelligence = shuffleWithSeed(enemy.hand, nextState.rngState);
  nextState = { ...nextState, rngState: intelligence.nextState };
  events.push({
    type: 'scout-revealed',
    actor,
    target: opponent,
    handCardUids: intelligence.items.slice(0, 2).map((instance) => instance.uid),
    reserve: enemy.reserve
      ? { cardUid: enemy.reserve.card.uid, row: enemy.reserve.row }
      : null,
  });

  const sideAfterMorale = nextState.sides[actor];
  if (
    !swapHandCardUid &&
    sideAfterMorale.hand.length > 0 &&
    sideAfterMorale.deck.length > 0
  ) {
    throw new RangeError('Cabinet noir requires a hand card to exchange');
  }
  if (swapHandCardUid) {
    const exchangeResult = exchangeHandCardWithDeck(
      nextState,
      actor,
      swapHandCardUid,
    );
    nextState = exchangeResult.state;
    events.push(...exchangeResult.events);
  }

  return { state: nextState, events };
};


function drawAndDiscardCard(
  context: CardEffectContext,
  state: BattleState,
): BattleActionResult {
  const { actor, discardCardUid } = context;
  const drawResult = drawCards(state, actor, 1);
  const side = drawResult.state.sides[actor];
  let discarded: CardInstance | undefined;
  if (discardCardUid) {
    discarded = side.hand.find((instance) => instance.uid === discardCardUid);
    if (!discarded) {
      throw new RangeError(`Card ${discardCardUid} is not in ${actor}'s hand`);
    }
  } else {
    discarded = [...side.hand].sort(
      (left, right) =>
        getCardDefinition(left).str - getCardDefinition(right).str,
    )[0];
  }

  if (!discarded) return drawResult;
  return {
    state: {
      ...drawResult.state,
      sides: {
        ...drawResult.state.sides,
        [actor]: {
          ...side,
          hand: side.hand.filter((instance) => instance.uid !== discarded.uid),
          grave: [...side.grave, discarded],
        },
      },
    },
    events: [
      ...drawResult.events,
      { type: 'card-discarded', actor, cardUid: discarded.uid },
    ],
  };
}

function consumeCard(
  { actor, card, definition, row }: CardEffectContext,
  nextState: BattleState,
  events: BattleActionResult['events'],
): BattleActionResult {
  const side = nextState.sides[actor];
  const hand = side.hand.filter((instance) => instance.uid !== card.uid);
  if (hand.length === side.hand.length) {
    throw new RangeError(`Card ${card.uid} is not in ${actor}'s hand`);
  }

  return {
    state: {
      ...nextState,
      sides: {
        ...nextState.sides,
        [actor]: {
          ...side,
          hand,
          grave: [...side.grave, { ...card }],
        },
      },
    },
    events: [
      {
        type: 'card-played',
        actor,
        cardUid: card.uid,
        definitionId: definition.id,
        row,
      },
      ...events,
    ],
  };
}

function drawCards(
  state: BattleState,
  actor: PlayerId,
  count: number,
): BattleActionResult {
  const side = state.sides[actor];
  const deck = [...side.deck];
  const drawnCards: CardInstance[] = [];
  while (drawnCards.length < count && deck.length > 0) {
    const card = deck.pop();
    if (card) drawnCards.push({ ...card });
  }
  const nextState: BattleState = {
    ...state,
    sides: {
      ...state.sides,
      [actor]: {
        ...side,
        deck,
        hand: [...side.hand, ...drawnCards],
      },
    },
  };
  return {
    state: nextState,
    events:
      drawnCards.length > 0
        ? [
            {
              type: 'cards-drawn',
              actor,
              count: drawnCards.length,
              cardUids: drawnCards.map((card) => card.uid),
            },
          ]
        : [],
  };
}

function strongestRow(state: BattleState, playerId: PlayerId): BattleRow | null {
  let bestRow: BattleRow | null = null;
  let bestStrength = -1;

  for (const row of ['close', 'ranged', 'siege'] as const) {
    const cards = state.sides[playerId].board[row].filter(
      (instance) => !cardDefinitions.get(instance.definitionId)?.hero,
    );
    if (cards.length === 0) continue;

    const strength = cards.reduce(
      (total, card) => total + scoreBattleCard(state, playerId, row, card),
      0,
    );
    if (strength > bestStrength) {
      bestStrength = strength;
      bestRow = row;
    }
  }

  return bestRow;
}

function getBattleRow(row: string | undefined, fallback: BattleRow): BattleRow {
  if (row === 'close' || row === 'ranged' || row === 'siege') return row;
  return fallback;
}

function destroyUnit(
  context: CardEffectContext,
  state: BattleState,
  target: PlayerId,
  row: BattleRow,
  cardUid: string,
): BattleActionResult {
  const side = state.sides[target];
  const instance = side.board[row].find((card) => card.uid === cardUid);
  if (!instance) return { state, events: [] };
  const definition = cardDefinitions.get(instance.definitionId);
  if (!definition || definition.hero) return { state, events: [] };

  let nextState: BattleState = {
    ...state,
    sides: {
      ...state.sides,
      [target]: {
        ...side,
        unitDiedThisRound: true,
        board: {
          ...side.board,
          [row]: side.board[row].filter((card) => card.uid !== cardUid),
        },
        grave: [
          ...side.grave,
          {
            ...instance,
            damage: 0,
            bonus: 0,
            terrainPenalty: 0,
          },
        ],
      },
    },
  };
  const events: BattleActionResult['events'] = [
    { type: 'unit-died', target, row, cardUid },
  ];

  if (definition.ability === 'hist_kociol') {
    for (const moraleRow of ['close', 'ranged'] as const) {
      const moraleResult = context.adjustMorale(
        nextState,
        target,
        moraleRow,
        -1,
      );
      nextState = moraleResult.state;
      events.push(...moraleResult.events);
    }
  }

  return { state: nextState, events };
}

function weatherEffect(
  updateWeather: (current: BattleState['weather']) => BattleState['weather'],
  seasonalBoost?: { season: BattleSeason; row: BattleRow },
): CardEffectHandler {
  return (context) => {
    const { state, actor, dealDamage } = context;
    const weather = updateWeather(state.weather);
    const events: BattleActionResult['events'] = [
      { type: 'weather-changed', actor, weather },
    ];
    let updatedState: BattleState = { ...state, weather };
    const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
    if (seasonalBoost && state.season === seasonalBoost.season) {
      const opponentSide = updatedState.sides[opponent];
      if (opponentSide.horn[seasonalBoost.row]) {
        updatedState = {
          ...updatedState,
          sides: {
            ...updatedState.sides,
            [opponent]: {
              ...opponentSide,
              horn: {
                ...opponentSide.horn,
                [seasonalBoost.row]: false,
              },
            },
          },
        };
        events.push({
          type: 'horn-broken',
          actor,
          target: opponent,
          row: seasonalBoost.row,
        });
      }

      const targets = updatedState.sides[opponent].board[seasonalBoost.row]
        .filter((instance) => !getCardDefinition(instance).hero)
        .map((instance) => instance.uid);
      for (const cardUid of targets) {
        if (
          !updatedState.sides[opponent].board[seasonalBoost.row].some(
            (instance) => instance.uid === cardUid,
          )
        ) {
          continue;
        }
        const result = dealDamage(
          updatedState,
          opponent,
          seasonalBoost.row,
          cardUid,
          2,
          false,
          { source: 'other', bypassFortification: true },
        );
        updatedState = result.state;
        events.push(...result.events);
      }
    }

    return consumeCard(context, updatedState, events);
  };
}

function getRangedDamageTarget(
  state: BattleState,
  actor: PlayerId,
  targetCardUid: string | undefined,
): { opponent: PlayerId; target: CardInstance } | undefined {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const candidates = state.sides[opponent].board.ranged.filter(
    (instance) => !cardDefinitions.get(instance.definitionId)?.hero,
  );
  const target = candidates.find(
    (instance) => instance.uid === targetCardUid,
  ) ?? candidates[0];
  return target ? { opponent, target } : undefined;
}

const hornEffect: CardEffectHandler = (context) => {
  const { state, actor, row } = context;
  const side = state.sides[actor];
  return consumeCard(
    context,
    {
      ...state,
      sides: {
        ...state.sides,
        [actor]: {
          ...side,
          horn: { ...side.horn, [row]: true },
        },
      },
    },
    [{ type: 'horn-activated', actor, row }],
  );
};

const decoyEffect: CardEffectHandler = (context) => {
  const { state, actor, targetCardUid } = context;
  let nextState = state;
  const events: BattleActionResult['events'] = [];

  if (targetCardUid) {
    const side = state.sides[actor];
    for (const row of ['close', 'ranged', 'siege'] as const) {
      const target = side.board[row].find(
        (instance) => instance.uid === targetCardUid,
      );
      if (!target) continue;

      const definition = cardDefinitions.get(target.definitionId);
      if (!definition || definition.hero || definition.immovable) break;

      const returned: CardInstance = {
        uid: target.uid,
        definitionId: target.definitionId,
        bonus: 0,
        damage: 0,
        terrainPenalty: 0,
        ...(target.charges !== undefined ? { charges: target.charges } : {}),
        ...(target.loyaltyTestedThisRound ? { loyaltyTestedThisRound: true } : {}),
      };
      nextState = {
        ...state,
        sides: {
          ...state.sides,
          [actor]: {
            ...side,
            board: {
              ...side.board,
              [row]: side.board[row].filter(
                (instance) => instance.uid !== targetCardUid,
              ),
            },
            hand: [...side.hand, returned],
          },
        },
      };
      events.push({ type: 'card-returned', actor, cardUid: targetCardUid });
      break;
    }
  }

  return consumeCard(context, nextState, events);
};

const whiteFlagEffect: CardEffectHandler = (context) => {
  const { state, actor, targetCardUids } = context;
  let side = state.sides[actor];
  const events: BattleActionResult['events'] = [];

  for (const targetUid of targetCardUids?.slice(0, 2) ?? []) {
    let targetRow: BattleRow | undefined;
    const target = (['close', 'ranged', 'siege'] as const)
      .map((row) => {
        const card = side.board[row].find(
          (instance) => instance.uid === targetUid,
        );
        if (card) targetRow = row;
        return card;
      })
      .find(Boolean);
    if (!target || !targetRow) continue;

    const definition = cardDefinitions.get(target.definitionId);
    if (!definition || definition.hero || definition.immovable) continue;

    const returned: CardInstance = {
      uid: target.uid,
      definitionId: target.definitionId,
      bonus: 0,
      damage: 0,
      terrainPenalty: 0,
      ...(target.charges !== undefined ? { charges: target.charges } : {}),
      ...(target.loyaltyTestedThisRound ? { loyaltyTestedThisRound: true } : {}),
    };
    side = {
      ...side,
      board: {
        ...side.board,
        [targetRow]: side.board[targetRow].filter(
          (instance) => instance.uid !== targetUid,
        ),
      },
      hand: [...side.hand, returned],
    };
    events.push({ type: 'card-returned', actor, cardUid: targetUid });
  }

  const consumed = consumeCard(
    context,
    {
      ...state,
      sides: { ...state.sides, [actor]: side },
    },
    events,
  );
  const moraleResult = context.adjustMorale(
    consumed.state,
    actor,
    'close',
    1,
  );
  return {
    state: moraleResult.state,
    events: [...consumed.events, ...moraleResult.events],
  };
};

const aztecGoldEffect: CardEffectHandler = (context) => {
  const { state, actor, targetCardUid } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const opponentSide = state.sides[opponent];
  const candidates = opponentSide.board.ranged
    .filter((instance) => {
      const definition = cardDefinitions.get(instance.definitionId);
      return (
        definition &&
        !definition.hero &&
        !definition.immovable &&
        scoreBattleCard(state, opponent, 'ranged', instance) <= 6
      );
    })
    .sort(
      (left, right) =>
        scoreBattleCard(state, opponent, 'ranged', right) -
        scoreBattleCard(state, opponent, 'ranged', left),
    );
  const selected = targetCardUid
    ? candidates.find((instance) => instance.uid === targetCardUid) ??
      candidates[0]
    : candidates[0];
  const consumed = consumeCard(context, state, []);
  if (!selected) return consumed;

  const ownerSide = consumed.state.sides[actor];
  const captured = { ...selected, damage: 0 };
  return {
    state: {
      ...consumed.state,
      sides: {
        ...consumed.state.sides,
        [opponent]: {
          ...opponentSide,
          board: {
            ...opponentSide.board,
            ranged: opponentSide.board.ranged.filter(
              (instance) => instance.uid !== selected.uid,
            ),
          },
        },
        [actor]: {
          ...ownerSide,
          board: {
            ...ownerSide.board,
            ranged: [...ownerSide.board.ranged, captured],
          },
        },
      },
    },
    events: [
      ...consumed.events,
      {
        type: 'unit-captured',
        actor,
        from: opponent,
        row: 'ranged',
        cardUid: selected.uid,
      },
    ],
  };
};

const barbarianAmbushEffect: CardEffectHandler = (context) => {
  const { state, actor, card, definition, targetCardUids } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const candidates = (['close', 'ranged', 'siege'] as const)
    .flatMap((row) =>
      state.sides[opponent].board[row]
        .filter((instance) => !cardDefinitions.get(instance.definitionId)?.hero)
        .map((candidate) => ({
          row,
          card: candidate,
          strength: scoreBattleCard(state, opponent, row, candidate),
        })),
    )
    .sort((left, right) => right.strength - left.strength);

  let targets: typeof candidates;
  if (targetCardUids && targetCardUids.length > 0) {
    if (
      targetCardUids.length > 2 ||
      new Set(targetCardUids).size !== targetCardUids.length
    ) {
      throw new RangeError('Ambush targets must be 1 or 2 distinct enemy units');
    }
    targets = targetCardUids.map((uid) => {
      const found = candidates.find((candidate) => candidate.card.uid === uid);
      if (!found) {
        throw new RangeError(`Card ${uid} is not a valid Ambush target`);
      }
      return found;
    });
  } else {
    targets = candidates.slice(0, 2);
  }

  const consumed = consumeCard(context, state, []);
  if (targets.length === 0) {
    return {
      state: consumed.state,
      events: [
        ...consumed.events,
        {
          type: 'effect-no-target',
          actor,
          cardUid: card.uid,
          definitionId: definition.id,
          reason: 'no-target',
        },
      ],
    };
  }
  let nextState = consumed.state;
  const events = [...consumed.events];
  for (const target of targets) {
    if (
      !nextState.sides[opponent].board[target.row].some(
        (instance) => instance.uid === target.card.uid,
      )
    ) {
      continue;
    }
    const result = context.dealDamage(
      nextState,
      opponent,
      target.row,
      target.card.uid,
      2,
      false,
      { source: 'ranged' },
    );
    nextState = result.state;
    events.push(...result.events);
  }
  return { state: nextState, events };
};

const kebabEffect: CardEffectHandler = (context) => {
  const { state, actor } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const targets = state.sides[opponent].board.close.filter(
    (instance) => !cardDefinitions.get(instance.definitionId)?.hero,
  );
  const consumed = consumeCard(context, state, []);
  let nextState = consumed.state;
  const events = [...consumed.events];

  const rowResult = context.dealRowDamage(
    nextState,
    opponent,
    'close',
    targets.map((target) => target.uid),
    1,
    { source: 'melee' },
  );
  nextState = rowResult.state;
  events.push(...rowResult.events);

  const moraleResult = context.adjustMorale(nextState, opponent, 'close', -1);
  return {
    state: moraleResult.state,
    events: [...events, ...moraleResult.events],
  };
};

const liberumVetoEffect: CardEffectHandler = (context) => {
  const { state, actor } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const consumed = consumeCard(context, state, []);
  const ownSide = consumed.state.sides[actor];
  let nextState: BattleState = {
    ...consumed.state,
    sides: {
      ...consumed.state.sides,
      [actor]: {
        ...ownSide,
        board: {
          ...ownSide.board,
          close: ownSide.board.close.map((instance) =>
            cardDefinitions.get(instance.definitionId)?.hero
              ? instance
              : { ...instance, bonus: instance.bonus + 1 },
          ),
        },
      },
    },
  };
  const events = [...consumed.events];

  const moraleResult = context.adjustMorale(nextState, actor, 'close', 1);
  nextState = moraleResult.state;
  events.push(...moraleResult.events);

  const targets = state.sides[opponent].board.ranged.filter(
    (instance) => !cardDefinitions.get(instance.definitionId)?.hero,
  );
  const rowResult = context.dealRowDamage(
    nextState,
    opponent,
    'ranged',
    targets.map((target) => target.uid),
    1,
    { source: 'ranged' },
  );
  nextState = rowResult.state;
  events.push(...rowResult.events);

  return { state: nextState, events };
};


// --- Karty kampanijne (tylko kampania, za podbój stolicy) ---

const zaglobaEffect: CardEffectHandler = (context) => {
  const { state, actor } = context;
  let rngState = state.rngState;
  const events: BattleActionResult['events'] = [];
  const sides = { ...state.sides };
  for (const sideId of ['player', 'ai'] as const) {
    const side = sides[sideId];
    const board = { ...side.board };
    for (const row of ['close', 'ranged', 'siege'] as const) {
      board[row] = board[row].map((instance) => {
        if (cardDefinitions.get(instance.definitionId)?.hero) return instance;
        const random = nextRandom(rngState);
        rngState = random.nextState;
        const delta = Math.floor(random.value * 5) - 2;
        if (delta !== 0) {
          events.push({
            type: 'card-boosted',
            actor,
            row,
            cardUid: instance.uid,
            delta,
          });
        }
        return { ...instance, bonus: instance.bonus + delta };
      });
    }
    sides[sideId] = { ...side, board };
  }
  return { state: { ...state, rngState, sides }, events };
};

const ironMaskEffect: CardEffectHandler = (context) => {
  const { state, actor } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  let best: { row: BattleRow; uid: string; score: number } | null = null;
  for (const row of ['close', 'ranged', 'siege'] as const) {
    for (const instance of state.sides[opponent].board[row]) {
      if (cardDefinitions.get(instance.definitionId)?.hero) continue;
      const score = scoreBattleCard(state, opponent, row, instance);
      if (!best || score > best.score) best = { row, uid: instance.uid, score };
    }
  }
  if (!best) return { state, events: [] };
  const stolen = state.sides[opponent].board[best.row].find(
    (instance) => instance.uid === best.uid,
  );
  if (!stolen) return { state, events: [] };
  const ownSide = state.sides[actor];
  const opponentSide = state.sides[opponent];
  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [actor]: {
          ...ownSide,
          board: {
            ...ownSide.board,
            [best.row]: [...ownSide.board[best.row], { ...stolen }],
          },
        },
        [opponent]: {
          ...opponentSide,
          board: {
            ...opponentSide.board,
            [best.row]: opponentSide.board[best.row].filter(
              (instance) => instance.uid !== best.uid,
            ),
          },
        },
      },
    },
    events: [
      {
        type: 'card-boosted',
        actor,
        row: best.row,
        cardUid: best.uid,
        delta: 0,
      },
    ],
  };
};

const skeletonEffect: CardEffectHandler = (context) => {
  const { state, actor } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  let nextState = state;
  const events: BattleActionResult['events'] = [];
  for (const row of ['close', 'ranged', 'siege'] as const) {
    const targets = nextState.sides[opponent].board[row].filter(
      (instance) => !cardDefinitions.get(instance.definitionId)?.hero,
    );
    if (targets.length === 0) continue;
    const result = context.dealRowDamage(
      nextState,
      opponent,
      row,
      targets.map((target) => target.uid),
      2,
      { source: 'melee' },
    );
    nextState = result.state;
    events.push(...result.events);
  }
  const ownSide = nextState.sides[actor];
  const board = { ...ownSide.board };
  for (const row of ['close', 'ranged', 'siege'] as const) {
    board[row] = board[row].map((instance) =>
      cardDefinitions.get(instance.definitionId)?.hero
        ? instance
        : { ...instance, bonus: instance.bonus + 1 },
    );
  }
  nextState = {
    ...nextState,
    sides: { ...nextState.sides, [actor]: { ...ownSide, board } },
  };
  return { state: nextState, events };
};

const campaignKebabEffect: CardEffectHandler = (context) => {
  const { state, actor } = context;
  const side = state.sides[actor];
  const deck = [...side.deck];
  const drawn: CardInstance[] = [];
  while (drawn.length < 2 && deck.length > 0) {
    const card = deck.pop();
    if (card) drawn.push(card);
  }
  const board = { ...side.board };
  for (const row of ['close', 'ranged', 'siege'] as const) {
    board[row] = board[row].map((instance) =>
      cardDefinitions.get(instance.definitionId)?.hero
        ? instance
        : { ...instance, damage: 0, bonus: instance.bonus + 1 },
    );
  }
  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [actor]: { ...side, board, deck, hand: [...side.hand, ...drawn] },
      },
    },
    events:
      drawn.length > 0
        ? [
            {
              type: 'cards-drawn' as const,
              actor,
              count: drawn.length,
              cardUids: drawn.map((card) => card.uid),
            },
          ]
        : [],
  };
};

const typhusEffect: CardEffectHandler = (context) => {
  const { state, actor, row } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const consumed = consumeCard(context, state, []);
  let nextState = consumed.state;
  const events = [...consumed.events];

  for (const target of [actor, opponent]) {
    const side = nextState.sides[target];
    const rowDebuff = side.rowDebuff[row] + 1;
    nextState = {
      ...nextState,
      sides: {
        ...nextState.sides,
        [target]: {
          ...side,
          rowDebuff: { ...side.rowDebuff, [row]: rowDebuff },
        },
      },
    };
    events.push({
      type: 'row-debuff-changed',
      actor,
      target,
      row,
      delta: 1,
      rowDebuff,
    });

    const moraleResult = context.adjustMorale(nextState, target, row, -1);
    nextState = moraleResult.state;
    events.push(...moraleResult.events);
  }

  return { state: nextState, events };
};

const countermarchEffect: CardEffectHandler = (context) => {
  const { state, actor, row, targetCardUids, targetPositions } = context;
  const consumed = consumeCard(context, state, []);
  const moraleResult = context.adjustMorale(consumed.state, actor, row, 1);
  const selectedUids = targetCardUids?.slice(0, 2) ?? [];
  if (
    selectedUids.length > 0 &&
    (!targetPositions || targetPositions.length < selectedUids.length)
  ) {
    throw new RangeError(
      'Countermarch requires a position for each selected unit',
    );
  }

  let side = moraleResult.state.sides[actor];
  const boostEvents: BattleActionResult['events'] = [];
  for (const [index, targetUid] of selectedUids.entries()) {
    const targetRow = (['close', 'ranged', 'siege'] as const).find(
      (candidateRow) =>
        side.board[candidateRow].some((instance) => instance.uid === targetUid),
    );
    if (!targetRow) {
      throw new RangeError(`Card ${targetUid} is not on ${actor}'s board`);
    }

    const currentRow = [...side.board[targetRow]];
    const targetIndex = currentRow.findIndex(
      (instance) => instance.uid === targetUid,
    );
    const target = currentRow[targetIndex];
    const definition = target
      ? cardDefinitions.get(target.definitionId)
      : undefined;
    if (!target || !definition || definition.hero || definition.immovable) {
      throw new RangeError(`Card ${targetUid} cannot be moved by Countermarch`);
    }
    currentRow.splice(targetIndex, 1);

    const targetPosition = targetPositions?.[index];
    if (
      typeof targetPosition !== 'number' ||
      !Number.isInteger(targetPosition) ||
      targetPosition < 0 ||
      targetPosition > currentRow.length
    ) {
      throw new RangeError(
        `Countermarch requires a valid position for ${targetUid}`,
      );
    }
    currentRow.splice(targetPosition, 0, {
      ...target,
      bonus: target.bonus + 1,
    });
    side = {
      ...side,
      board: { ...side.board, [targetRow]: currentRow },
    };
    boostEvents.push({
      type: 'card-boosted',
      actor,
      row: targetRow,
      cardUid: targetUid,
      delta: 1,
    });
  }

  return {
    state: {
      ...moraleResult.state,
      sides: { ...moraleResult.state.sides, [actor]: side },
    },
    events: [...consumed.events, ...moraleResult.events, ...boostEvents],
  };
};

const scorchEffect: CardEffectHandler = (context) => {
  const targets = (['player', 'ai'] as const).flatMap((playerId) =>
    (['close', 'ranged', 'siege'] as const).flatMap((row) =>
      context.state.sides[playerId].board[row]
        .filter((instance) => !cardDefinitions.get(instance.definitionId)?.hero)
        .map((card) => ({
          playerId,
          row,
          card,
          strength: scoreBattleCard(context.state, playerId, row, card),
        })),
    ),
  );
  const highestStrength = Math.max(
    ...targets.map((target) => target.strength),
  );
  const victims = targets.filter(
    (target) => target.strength === highestStrength,
  );
  const consumed = consumeCard(context, context.state, []);
  let state = consumed.state;
  const events: BattleActionResult['events'] = [];

  for (const victim of victims) {
    const destroyed = destroyUnit(
      context,
      state,
      victim.playerId,
      victim.row,
      victim.card.uid,
    );
    state = destroyed.state;
    events.push(...destroyed.events);
  }

  if (state.season === 'summer' && victims.length > 0) {
    const opponent: PlayerId = context.actor === 'player' ? 'ai' : 'player';
    const remaining = (['player', 'ai'] as const).flatMap((playerId) =>
      (['close', 'ranged', 'siege'] as const).flatMap((row) =>
        state.sides[playerId].board[row]
          .filter((instance) => !getCardDefinition(instance).hero)
          .map((card) => ({
            playerId,
            row,
            card,
            strength: scoreBattleCard(state, playerId, row, card),
          })),
      ),
    );

    if (victims.length === 1 && remaining.length > 0) {
      remaining.sort(
        (left, right) =>
          right.strength - left.strength ||
          Number(right.playerId === opponent) -
            Number(left.playerId === opponent),
      );
      const secondVictim = remaining[0];
      if (secondVictim) {
        const destroyed = destroyUnit(
          context,
          state,
          secondVictim.playerId,
          secondVictim.row,
          secondVictim.card.uid,
        );
        state = destroyed.state;
        events.push(...destroyed.events);
      }
    } else if (victims.length > 1) {
      const secondVictim = remaining
        .filter((target) => target.playerId === opponent)
        .sort((left, right) => right.strength - left.strength)[0];
      if (secondVictim) {
        const damaged = context.dealDamage(
          state,
          opponent,
          secondVictim.row,
          secondVictim.card.uid,
          2,
          false,
          { source: 'other', bypassFortification: true },
        );
        state = damaged.state;
        events.push(...damaged.events);
      }
    }
  }

  return { state, events: [...consumed.events, ...events] };
};

const spyEffect: CardEffectHandler = (context) => {
  const { state, actor, card, definition, row } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const side = state.sides[actor];
  const deck = [...side.deck];
  const drawnCards = [];
  while (drawnCards.length < 2 && deck.length > 0) {
    const drawn = deck.pop();
    if (drawn) drawnCards.push(drawn);
  }

  const hand = side.hand.filter((instance) => instance.uid !== card.uid);
  const nextState: BattleState = {
    ...state,
    sides: {
      ...state.sides,
      [actor]: {
        ...side,
        deck,
        hand: [...hand, ...drawnCards],
      },
      [opponent]: {
        ...state.sides[opponent],
        board: {
          ...state.sides[opponent].board,
          [row]: [...state.sides[opponent].board[row], { ...card }],
        },
      },
    },
  };
  const events: BattleActionResult['events'] = [
    {
      type: 'card-played',
      actor,
      cardUid: card.uid,
      definitionId: definition.id,
      row,
    },
    {
      type: 'spy-placed',
      actor,
      target: opponent,
      row,
      cardUid: card.uid,
    },
  ];
  if (drawnCards.length > 0) {
    events.push({
      type: 'cards-drawn',
      actor,
      count: drawnCards.length,
      cardUids: drawnCards.map((instance) => instance.uid),
    });
  }
  return { state: nextState, events };
};

const medicEffect: CardEffectHandler = (context) => {
  const { state, actor, card, definition: medicDefinition, targetCardUid } = context;
  const side = state.sides[actor];
  const eligible = side.grave.filter((instance) => {
    const definition = cardDefinitions.get(instance.definitionId);
    return (
      definition &&
      !definition.hero &&
      !definition.special &&
      !definition.traitor &&
      definition.ability !== 'spy'
    );
  });

  if (eligible.length === 0) {
    return {
      state,
      events: [
        {
          type: 'effect-no-target',
          actor,
          cardUid: card.uid,
          definitionId: medicDefinition.id,
          reason: 'no-revive',
        },
      ],
    };
  }

  let revivable: CardInstance | undefined;
  if (targetCardUid) {
    revivable = eligible.find((instance) => instance.uid === targetCardUid);
    if (!revivable) {
      throw new RangeError(`Card ${targetCardUid} cannot be revived by a medic`);
    }
  } else {
    revivable = [...eligible].sort(
      (left, right) =>
        getCardDefinition(right).str - getCardDefinition(left).str,
    )[0];
  }
  if (!revivable) return { state, events: [] };

  const definition = cardDefinitions.get(revivable.definitionId);
  if (!definition) {
    throw new RangeError(`Unknown card definition: ${revivable.definitionId}`);
  }
  const row = getBattleRow(definition.row, 'close');
  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [actor]: {
          ...side,
          grave: side.grave.filter((graveCard) => graveCard.uid !== revivable.uid),
          board: {
            ...side.board,
            [row]: [...side.board[row], { ...revivable }],
          },
        },
      },
    },
    events: [{ type: 'unit-revived', actor, row, cardUid: revivable.uid }],
  };
};


const lisowczycyEffect: CardEffectHandler = (context) => {
  const { state, actor, card, row, targetCardUid, dealDamage, adjustMorale } =
    context;
  const selected = getRangedDamageTarget(state, actor, targetCardUid);
  if (!selected) return { state, events: [] };
  const { opponent, target } = selected;

  const damageResult = dealDamage(state, opponent, 'ranged', target.uid, 1, false, { source: 'ranged' });
  const wasKilled = damageResult.events.some(
    (event) =>
      event.type === 'unit-died' &&
      event.target === opponent &&
      event.row === 'ranged' &&
      event.cardUid === target.uid,
  );
  if (!wasKilled) return damageResult;

  const side = damageResult.state.sides[actor];
  const playedCard = side.board[row].find(
    (instance) => instance.uid === card.uid,
  );
  if (!playedCard) {
    throw new RangeError(`Played card ${card.uid} is missing from the board`);
  }
  const bonus = playedCard.bonus + 2;
  const nextState: BattleState = {
    ...damageResult.state,
    sides: {
      ...damageResult.state.sides,
      [actor]: {
        ...side,
        board: {
          ...side.board,
          [row]: side.board[row].map((instance) =>
            instance.uid === card.uid ? { ...instance, bonus } : instance,
          ),
        },
      },
    },
  };
  const moraleResult = adjustMorale(nextState, actor, 'close', 1);
  return {
    state: moraleResult.state,
    events: [
      ...damageResult.events,
      {
        type: 'card-boosted',
        actor,
        row,
        cardUid: card.uid,
        delta: 2,
      },
      ...moraleResult.events,
    ],
  };
};

const tatarzyEffect: CardEffectHandler = (context) => {
  const { state, actor, targetCardUid, dealDamage } = context;
  const selected = getRangedDamageTarget(state, actor, targetCardUid);
  if (!selected) return { state, events: [] };

  const damageResult = dealDamage(
    state,
    selected.opponent,
    'ranged',
    selected.target.uid,
    1,
    false,
    { source: 'ranged' },
  );
  const wasKilled = damageResult.events.some(
    (event) =>
      event.type === 'unit-died' &&
      event.target === selected.opponent &&
      event.row === 'ranged' &&
      event.cardUid === selected.target.uid,
  );
  if (!wasKilled) return damageResult;

  const drawDiscardResult = drawAndDiscardCard(context, damageResult.state);
  return {
    state: drawDiscardResult.state,
    events: [...damageResult.events, ...drawDiscardResult.events],
  };
};

const delilerEffect: CardEffectHandler = (context) => {
  const { state, actor, targetCardUid, dealDamage, adjustMorale } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const moraleResult = adjustMorale(state, opponent, 'close', -1);
  if (moraleResult.state.sides[opponent].morale.close > -1) {
    return moraleResult;
  }

  const candidates = moraleResult.state.sides[opponent].board.close.filter(
    (instance) => !cardDefinitions.get(instance.definitionId)?.hero,
  );
  const target = candidates.find(
    (instance) => instance.uid === targetCardUid,
  ) ?? candidates[0];
  if (!target) return moraleResult;

  const damageResult = dealDamage(
    moraleResult.state,
    opponent,
    'close',
    target.uid,
    2,
    false,
    { source: 'melee' },
  );
  return {
    state: damageResult.state,
    events: [...moraleResult.events, ...damageResult.events],
  };
};

const humbaraciEffect: CardEffectHandler = (context) => {
  const { state, actor, targetCardUid, dealDamage } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const candidates = (['close', 'ranged', 'siege'] as const).flatMap(
    (row) =>
      state.sides[opponent].board[row]
        .filter((instance) => !cardDefinitions.get(instance.definitionId)?.hero)
        .map((card) => ({ row, card })),
  );
  const target =
    candidates.find((candidate) => candidate.card.uid === targetCardUid) ??
    [...candidates].sort(
      (left, right) =>
        state.sides[opponent].board[right.row].length -
          state.sides[opponent].board[left.row].length ||
        scoreBattleCard(state, opponent, right.row, right.card) -
          scoreBattleCard(state, opponent, left.row, left.card),
    )[0];
  if (!target) return { state, events: [] };

  const rowCards = state.sides[opponent].board[target.row];
  const targetIndex = rowCards.findIndex(
    (instance) => instance.uid === target.card.uid,
  );
  const neighbor = rowCards[targetIndex + 1] ?? rowCards[targetIndex - 1];
  const primary = dealDamage(
    state,
    opponent,
    target.row,
    target.card.uid,
    2,
    false,
    { source: 'explosion' },
  );
  if (
    !neighbor ||
    !primary.state.sides[opponent].board[target.row].some(
      (instance) => instance.uid === neighbor.uid,
    )
  ) {
    return primary;
  }

  const secondary = dealDamage(
    primary.state,
    opponent,
    target.row,
    neighbor.uid,
    1,
    false,
    { source: 'explosion' },
  );
  return {
    state: secondary.state,
    events: [...primary.events, ...secondary.events],
  };
};

const akinciEffect: CardEffectHandler = (context) => {
  const { state, actor, card, row } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  let nextState = state;
  const events: BattleActionResult['events'] = [];

  if (state.sides[opponent].passed) {
    const side = nextState.sides[actor];
    const playedCard = side.board[row].find(
      (instance) => instance.uid === card.uid,
    );
    if (!playedCard) {
      throw new RangeError(`Played card ${card.uid} is missing from the board`);
    }
    const bonus = playedCard.bonus + 3;
    nextState = {
      ...nextState,
      sides: {
        ...nextState.sides,
        [actor]: {
          ...side,
          board: {
            ...side.board,
            [row]: side.board[row].map((instance) =>
              instance.uid === card.uid ? { ...instance, bonus } : instance,
            ),
          },
        },
      },
    };
    events.push({
      type: 'card-boosted',
      actor,
      row,
      cardUid: card.uid,
      delta: 3,
    });
  }

  const enemyHand = nextState.sides[opponent].hand;
  if (enemyHand.length > 0) {
    const random = nextRandom(nextState.rngState);
    const revealed = enemyHand[Math.floor(random.value * enemyHand.length)];
    if (!revealed) {
      throw new RangeError('Unable to select a card from the opponent hand');
    }
    nextState = { ...nextState, rngState: random.nextState };
    events.push({
      type: 'hand-card-revealed',
      actor,
      target: opponent,
      cardUid: revealed.uid,
    });
  }
  return { state: nextState, events };
};

const sipahowieEffect: CardEffectHandler = ({ state, actor, card, row }) => {
  const side = state.sides[actor];
  if (!side.playedSiegeThisRound) return { state, events: [] };
  const playedCard = side.board[row].find(
    (instance) => instance.uid === card.uid,
  );
  if (!playedCard) {
    throw new RangeError(`Played card ${card.uid} is missing from the board`);
  }
  const bonus = playedCard.bonus + 2;
  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [actor]: {
          ...side,
          board: {
            ...side.board,
            [row]: side.board[row].map((instance) =>
              instance.uid === card.uid ? { ...instance, bonus } : instance,
            ),
          },
        },
      },
    },
    events: [
      { type: 'card-boosted', actor, row, cardUid: card.uid, delta: 2 },
    ],
  };
};

const pasekEffect: CardEffectHandler = (context) => {
  const { state, actor, card, row } = context;
  let nextState = state;
  const events: BattleActionResult['events'] = [];
  if (state.sides[actor].unitDiedThisRound) {
    const side = nextState.sides[actor];
    const playedCard = side.board[row].find(
      (instance) => instance.uid === card.uid,
    );
    if (!playedCard) {
      throw new RangeError(`Played card ${card.uid} is missing from the board`);
    }
    const bonus = playedCard.bonus + 2;
    nextState = {
      ...nextState,
      sides: {
        ...nextState.sides,
        [actor]: {
          ...side,
          board: {
            ...side.board,
            [row]: side.board[row].map((instance) =>
              instance.uid === card.uid ? { ...instance, bonus } : instance,
            ),
          },
        },
      },
    };
    events.push({
      type: 'card-boosted',
      actor,
      row,
      cardUid: card.uid,
      delta: 2,
    });
  }
  const drawDiscardResult = drawAndDiscardCard(context, nextState);
  return {
    state: drawDiscardResult.state,
    events: [...events, ...drawDiscardResult.events],
  };
};

const chirurgEffect: CardEffectHandler = (context) => {
  const { state, actor, targetCardUid } = context;
  const side = state.sides[actor];
  const candidates = side.grave.filter((instance) => {
    const definition = cardDefinitions.get(instance.definitionId);
    return (
      definition &&
      !definition.hero &&
      !definition.special &&
      !definition.traitor &&
      definition.str <= 6
    );
  });
  const selected =
    candidates.find((instance) => instance.uid === targetCardUid) ??
    candidates[0];
  if (!selected) return { state, events: [] };

  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [actor]: {
          ...side,
          grave: side.grave.filter((instance) => instance.uid !== selected.uid),
          hand: [
            ...side.hand,
            {
              ...selected,
              damage: 0,
              bonus: 0,
              terrainPenalty: 0,
            },
          ],
        },
      },
    },
    events: [{ type: 'card-returned', actor, cardUid: selected.uid }],
  };
};

const dragoniEffect: CardEffectHandler = ({ state, actor, card, row }) => {
  const side = state.sides[actor];
  if (row === 'ranged') {
    const fireTokens = Math.min(3, side.fireTokens + 1);
    if (fireTokens === side.fireTokens) return { state, events: [] };
    const delta = fireTokens - side.fireTokens;
    return {
      state: {
        ...state,
        sides: {
          ...state.sides,
          [actor]: { ...side, fireTokens },
        },
      },
      events: [
        {
          type: 'fire-changed',
          actor,
          delta,
          fireTokens,
          reason: 'unit-played',
        },
      ],
    };
  }
  if (row !== 'close') return { state, events: [] };

  const playedCard = side.board[row].find(
    (instance) => instance.uid === card.uid,
  );
  if (!playedCard) {
    throw new RangeError(`Played card ${card.uid} is missing from the board`);
  }
  return {
    state: {
      ...state,
      sides: {
        ...state.sides,
        [actor]: {
          ...side,
          board: {
            ...side.board,
            [row]: side.board[row].map((instance) =>
              instance.uid === card.uid
                ? { ...instance, bonus: instance.bonus + 1 }
                : instance,
            ),
          },
        },
      },
    },
    events: [
      { type: 'card-boosted', actor, row, cardUid: card.uid, delta: 1 },
    ],
  };
};

const traitorEffect: CardEffectHandler = (context) => {
  const { state, actor, definition } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const consumed = consumeCard(context, state, []);
  let nextState = consumed.state;
  const events = [...consumed.events];

  if (definition.ability === 'traitor_pl') {
    const candidatesForRows = (rows: readonly BattleRow[]) =>
      rows.flatMap((row) =>
        nextState.sides[opponent].board[row]
          .filter((instance) => {
            const targetDefinition = cardDefinitions.get(instance.definitionId);
            return (
              targetDefinition &&
              !targetDefinition.hero &&
              !targetDefinition.immovable &&
              scoreBattleCard(nextState, opponent, row, instance) <= 6
            );
          })
          .map((card) => ({
            row,
            card,
            strength: scoreBattleCard(nextState, opponent, row, card),
          })),
      );
    const closeCandidates = candidatesForRows(['close']);
    const candidates = (closeCandidates.length > 0
      ? closeCandidates
      : candidatesForRows(['close', 'ranged', 'siege'])
    ).sort((left, right) => right.strength - left.strength);
    const selected = context.targetCardUid
      ? candidates.find((candidate) => candidate.card.uid === context.targetCardUid) ??
        candidates[0]
      : candidates[0];
    let drawn = 2;

    if (selected) {
      const targetDefinition = cardDefinitions.get(selected.card.definitionId);
      const actorSide = nextState.sides[actor];
      const opponentSide = nextState.sides[opponent];
      const captured = { ...selected.card, damage: 0 };
      const destinationRow =
        targetDefinition?.row === 'agile'
          ? selected.row
          : getBattleRow(targetDefinition?.row, selected.row);
      nextState = {
        ...nextState,
        sides: {
          ...nextState.sides,
          [opponent]: {
            ...opponentSide,
            board: {
              ...opponentSide.board,
              [selected.row]: opponentSide.board[selected.row].filter(
                (card) => card.uid !== selected.card.uid,
              ),
            },
          },
          [actor]: {
            ...actorSide,
            board: {
              ...actorSide.board,
              [destinationRow]: [...actorSide.board[destinationRow], captured],
            },
          },
        },
      };
      events.push({
        type: 'unit-captured',
        actor,
        from: opponent,
        row: selected.row,
        cardUid: selected.card.uid,
      });
      drawn = 1;
    }

    const drawResult = drawCards(nextState, actor, drawn);
    return {
      state: drawResult.state,
      events: [...events, ...drawResult.events],
    };
  }

  if (definition.ability === 'traitor_fr') {
    const hornRow = (['ranged', 'close', 'siege'] as const).find(
      (row) => nextState.sides[opponent].horn[row],
    );
    if (hornRow) {
      const side = nextState.sides[opponent];
      nextState = {
        ...nextState,
        sides: {
          ...nextState.sides,
          [opponent]: {
            ...side,
            horn: { ...side.horn, [hornRow]: false },
          },
        },
      };
      events.push({
        type: 'horn-broken',
        actor,
        target: opponent,
        row: hornRow,
      });
    }
  }

  if (
    definition.ability === 'traitor_fr' ||
    definition.ability === 'traitor_es' ||
    definition.ability === 'traitor_br'
  ) {
    const row = strongestRow(nextState, opponent);
    if (row) {
      const targets = nextState.sides[opponent].board[row].filter(
        (instance) => !cardDefinitions.get(instance.definitionId)?.hero,
      );
      const orderedTargets =
        definition.ability === 'traitor_br'
          ? context.targetCardUids && context.targetCardUids.length > 0
            ? context.targetCardUids
                .slice(0, 2)
                .map((uid) => targets.find((candidate) => candidate.uid === uid))
                .filter((candidate): candidate is CardInstance => candidate !== undefined)
            : [...targets]
                .sort(
                  (left, right) =>
                    scoreBattleCard(nextState, opponent, row, right) -
                    scoreBattleCard(nextState, opponent, row, left),
                )
                .slice(0, 2)
          : targets;
      const amount = definition.ability === 'traitor_es' ? 1 : 2;
      const source = definition.ability === 'traitor_es' ? 'ranged' : 'other';

      if (definition.ability === 'traitor_br') {
        for (const target of orderedTargets) {
          const result = context.dealDamage(
            nextState,
            opponent,
            row,
            target.uid,
            amount,
            false,
            { source },
          );
          nextState = result.state;
          events.push(...result.events);
        }
      } else {
        const rowResult = context.dealRowDamage(
          nextState,
          opponent,
          row,
          orderedTargets.map((target) => target.uid),
          amount,
          { source },
        );
        nextState = rowResult.state;
        events.push(...rowResult.events);
      }
    }

    const drawResult = drawCards(nextState, actor, 1);
    return {
      state: drawResult.state,
      events: [...events, ...drawResult.events],
    };
  }

  if (definition.ability === 'traitor_os') {
    const siegeCandidates = nextState.sides[opponent].board.siege
      .filter(
        (instance) =>
          !cardDefinitions.get(instance.definitionId)?.hero &&
          scoreBattleCard(nextState, opponent, 'siege', instance) <= 9,
      )
      .sort(
        (left, right) =>
          scoreBattleCard(nextState, opponent, 'siege', right) -
          scoreBattleCard(nextState, opponent, 'siege', left),
      );
    const siegeTarget = context.targetCardUid
      ? siegeCandidates.find((candidate) => candidate.uid === context.targetCardUid) ??
        siegeCandidates[0]
      : siegeCandidates[0];

    if (siegeTarget) {
      const result = destroyUnit(
        context,
        nextState,
        opponent,
        'siege',
        siegeTarget.uid,
      );
      nextState = result.state;
      events.push(...result.events);
    } else {
      const candidates = (['close', 'ranged', 'siege'] as const)
        .flatMap((row) =>
          nextState.sides[opponent].board[row]
            .filter(
              (instance) =>
                !cardDefinitions.get(instance.definitionId)?.hero,
            )
            .map((card) => ({
              row,
              card,
              strength: scoreBattleCard(nextState, opponent, row, card),
            })),
        )
        .sort((left, right) => right.strength - left.strength);
      const target = context.targetCardUid
        ? candidates.find((candidate) => candidate.card.uid === context.targetCardUid) ??
          candidates[0]
        : candidates[0];
      if (target) {
        const result = context.dealDamage(
          nextState,
          opponent,
          target.row,
          target.card.uid,
          5,
          false,
          { source: 'other' },
        );
        nextState = result.state;
        events.push(...result.events);
      }
    }

    const drawResult = drawCards(nextState, actor, 1);
    return {
      state: drawResult.state,
      events: [...events, ...drawResult.events],
    };
  }

  return { state: nextState, events };
};

const hiddenOrderCounterEffect: CardEffectHandler = (context) => {
  const { state, actor, row } = context;
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const oppSide = state.sides[opponent];
  const actorSide = state.sides[actor];
  const enemyOrder = oppSide.hiddenOrder;

  if (enemyOrder) {
    if (enemyOrder.definitionId === '__hidden_order_unknown__') {
      return consumeCard(context, state, [
        {
          type: 'hidden-order-recon',
          actor,
          target: opponent,
          outcome: 'order-revealed',
          cardUid: enemyOrder.uid,
          definitionId: enemyOrder.definitionId,
          newCounter: enemyOrder.counter + 1,
        },
      ]);
    }
    if (enemyOrder.isBluff) {
      const discardedBluff: CardInstance = {
        uid: enemyOrder.sourceCard.uid,
        definitionId: enemyOrder.sourceCard.definitionId,
        damage: 0,
        bonus: 0,
        ...(enemyOrder.sourceCard.charges !== undefined
          ? { charges: enemyOrder.sourceCard.charges }
          : {}),
      };
      const deck = [...actorSide.deck];
      const drawn = deck.pop();
      const nextState: BattleState = {
        ...state,
        sides: {
          ...state.sides,
          [opponent]: {
            ...oppSide,
            hiddenOrder: null,
            grave: [...oppSide.grave, discardedBluff],
          },
          [actor]: {
            ...actorSide,
            deck,
            hand: drawn ? [...actorSide.hand, drawn] : actorSide.hand,
          },
        },
      };
      const events: BattleActionResult['events'] = [
        {
          type: 'hidden-order-destroyed',
          actor,
          target: opponent,
          cardUid: enemyOrder.uid,
          definitionId: enemyOrder.definitionId,
          isBluff: true,
          reason: 'recon',
        },
        {
          type: 'hidden-order-recon',
          actor,
          target: opponent,
          outcome: 'bluff-destroyed',
          cardUid: enemyOrder.uid,
          definitionId: enemyOrder.definitionId,
          drawnCardUid: drawn?.uid ?? null,
        },
        ...(drawn
          ? [
              {
                type: 'cards-drawn' as const,
                actor,
                count: 1,
                cardUids: [drawn.uid],
              },
            ]
          : []),
      ];
      return consumeCard(context, nextState, events);
    }

    const newCounter = enemyOrder.counter + 1;
    const powderBefore = actorSide.powder;
    const powderAfter = Math.min(3, powderBefore + 1);
    const powderDelta = powderAfter - powderBefore;
    const powderOverflow = powderBefore + 1 > 3;
    const nextState: BattleState = {
      ...state,
      sides: {
        ...state.sides,
        [opponent]: {
          ...oppSide,
          hiddenOrder: {
            ...enemyOrder,
            counter: newCounter,
            revealedToOpponent: true,
          },
        },
        [actor]: {
          ...actorSide,
          powder: powderAfter,
        },
      },
    };
    const events: BattleActionResult['events'] = [
      {
        type: 'hidden-order-recon',
        actor,
        target: opponent,
        outcome: 'order-revealed',
        cardUid: enemyOrder.uid,
        definitionId: enemyOrder.definitionId,
        newCounter,
      },
      {
        type: 'powder-changed',
        actor,
        delta: powderDelta,
        powder: powderAfter,
        ...(powderOverflow ? { overflow: true } : {}),
        reason: 'recon',
      },
    ];
    return consumeCard(context, nextState, events);
  }

  const powderBefore = actorSide.powder;
  const powderAfter = Math.min(3, powderBefore + 1);
  const powderDelta = powderAfter - powderBefore;
  const powderOverflow = powderBefore + 1 > 3;
  const withPowder: BattleState = {
    ...state,
    sides: {
      ...state.sides,
      [actor]: {
        ...actorSide,
        powder: powderAfter,
      },
    },
  };
  const moraleResult = context.adjustMorale(withPowder, actor, row, 1);
  const events: BattleActionResult['events'] = [
    {
      type: 'hidden-order-recon',
      actor,
      target: opponent,
      outcome: 'no-order',
      row,
    },
    {
      type: 'powder-changed',
      actor,
      delta: powderDelta,
      powder: powderAfter,
      ...(powderOverflow ? { overflow: true } : {}),
      reason: 'recon',
    },
    ...moraleResult.events,
  ];
  return consumeCard(context, moraleResult.state, events);
};

const cardEffectHandlers = new Map<string, CardEffectHandler>([
  [
    'weather_frost',
    weatherEffect((current) => ({ ...current, frost: true }), {
      season: 'winter',
      row: 'close',
    }),
  ],
  [
    'weather_fog',
    weatherEffect((current) => ({ ...current, fog: true }), {
      season: 'spring',
      row: 'ranged',
    }),
  ],
  [
    'weather_rain',
    weatherEffect((current) => ({ ...current, rain: true }), {
      season: 'autumn',
      row: 'siege',
    }),
  ],
  [
    'weather_clear',
    weatherEffect(() => ({ frost: false, fog: false, rain: false })),
  ],
  ['horn', hornEffect],
  ['decoy', decoyEffect],
  ['scorch', scorchEffect],
  ['boost_ally_2', unitBoostEffect('boost_ally_2')],
  ['boost_ranged_2', unitBoostEffect('boost_ranged_2')],
  ['boost_siege_2', unitBoostEffect('boost_siege_2')],
  ['agile_boost_1', agileBoostEffect],
  ['rozkaz_wszyscy_2', heroOrderEffect()],
  ['rozkaz_close_2', heroOrderEffect('close')],
  ['rozkaz_ranged_2', heroOrderEffect('ranged')],
  ['rozkaz_siege_2', heroOrderEffect('siege')],
  ['charge_dmg_2', chargeEffect],
  ['siege_dmg_2', artilleryEffect],
  ['siege_dmg_3', artilleryEffect],
  ['volley_2', volleyEffect],
  ['hist_galeon', galeonEffect],
  ['hist_herreruelos', herreruelosEffect],
  ['hist_conde', condeEffect],
  ['hist_kozacy_zap', cossackReserveEffect],
  ['hist_markietanka', markietankaEffect],
  ['hist_cabinet_noir', cabinetNoirEffect],
  ['sp_white_flag', whiteFlagEffect],
  ['sp_aztec_gold', aztecGoldEffect],
  ['hist_potosi', aztecGoldEffect],
  ['sp_barb_ambush', barbarianAmbushEffect],
  ['sp_gemuse_kebab', kebabEffect],
  ['sp_liberum_veto', liberumVetoEffect],
  ['hist_tyfus', typhusEffect],
  ['camp_zagloba', zaglobaEffect],
  ['camp_iron_mask', ironMaskEffect],
  ['camp_skeleton', skeletonEffect],
  ['camp_kebab', campaignKebabEffect],
  ['hist_kontrmarsz', countermarchEffect],
  ['spy', spyEffect],
  ['medic', medicEffect],
  ['logistics_pl', logisticsEffect],
  ['logistics_fr', logisticsEffect],
  ['logistics_es', logisticsEffect],
  ['logistics_os', logisticsEffect],
  ['logistics_nt', logisticsEffect],
  ['hist_chirurg', chirurgEffect],
  ['hist_kordecki', moraleEffect(['close', 'ranged', 'siege'])],
  ['hist_alba', moraleEffect(['ranged'])],
  ['hist_gwardia_szw', moraleEffect(['close'])],
  ['hist_lisowczycy', lisowczycyEffect],
  ['hist_tatarzy_kr', tatarzyEffect],
  ['hist_deliler', delilerEffect],
  ['hist_humbaraci', humbaraciEffect],
  ['hist_akinci', akinciEffect],
  ['hist_sipahowie', sipahowieEffect],
  ['hist_pasek', pasekEffect],
  ['hist_dragoni', dragoniEffect],
  ['traitor_pl', traitorEffect],
  ['traitor_fr', traitorEffect],
  ['traitor_es', traitorEffect],
  ['traitor_br', traitorEffect],
  ['traitor_os', traitorEffect],
  ['hidden_order_counter', hiddenOrderCounterEffect],
]);

export function resolveCardEffect(
  ability: string,
  context: CardEffectContext,
): BattleActionResult | undefined {
  return cardEffectHandlers.get(ability)?.(context);
}
