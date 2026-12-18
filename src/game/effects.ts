import type { CardDefinition } from '../content/cards';
import { CARD_DEFINITIONS } from '../content/cards';
import type {
  BattleActionResult,
  BattleRow,
  BattleState,
  CardInstance,
  PlayerId,
} from './battle';
import { scoreBattleCard } from './scoring';

interface CardEffectContext {
  state: BattleState;
  actor: PlayerId;
  card: CardInstance;
  definition: CardDefinition;
  row: BattleRow;
  targetCardUid?: string;
}

type CardEffectHandler = (
  context: CardEffectContext,
) => BattleActionResult;

const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);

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

function weatherEffect(
  updateWeather: (current: BattleState['weather']) => BattleState['weather'],
): CardEffectHandler {
  return (context) => {
    const { state, actor } = context;
    const weather = updateWeather(state.weather);
    return consumeCard(
      context,
      { ...state, weather },
      [
        { type: 'weather-changed', actor, weather },
      ],
    );
  };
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

      const returned = { ...target, bonus: 0, damage: 0 };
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
    const side = state.sides[victim.playerId];
    const deceased = {
      ...victim.card,
      damage: 0,
      bonus: 0,
      terrainPenalty: 0,
    };
    state = {
      ...state,
      sides: {
        ...state.sides,
        [victim.playerId]: {
          ...side,
          board: {
            ...side.board,
            [victim.row]: side.board[victim.row].filter(
              (instance) => instance.uid !== victim.card.uid,
            ),
          },
          grave: [...side.grave, deceased],
        },
      },
    };
    events.push({
      type: 'unit-died',
      target: victim.playerId,
      row: victim.row,
      cardUid: victim.card.uid,
    });
  }

  return { state, events: [...consumed.events, ...events] };
};

const cardEffectHandlers = new Map<string, CardEffectHandler>([
  [
    'weather_frost',
    weatherEffect((current) => ({ ...current, frost: true })),
  ],
  ['weather_fog', weatherEffect((current) => ({ ...current, fog: true }))],
  ['weather_rain', weatherEffect((current) => ({ ...current, rain: true }))],
  [
    'weather_clear',
    weatherEffect(() => ({ frost: false, fog: false, rain: false })),
  ],
  ['horn', hornEffect],
  ['decoy', decoyEffect],
  ['scorch', scorchEffect],
]);

export function resolveCardEffect(
  ability: string,
  context: CardEffectContext,
): BattleActionResult | undefined {
  return cardEffectHandlers.get(ability)?.(context);
}
