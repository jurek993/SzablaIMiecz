import type { CardDefinition } from '../content/cards';
import type {
  BattleActionResult,
  BattleRow,
  BattleState,
  CardInstance,
  PlayerId,
} from './battle';

interface CardEffectContext {
  state: BattleState;
  actor: PlayerId;
  card: CardInstance;
  definition: CardDefinition;
  row: BattleRow;
}

type CardEffectHandler = (
  context: CardEffectContext,
) => BattleActionResult;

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
]);

export function resolveCardEffect(
  ability: string,
  context: CardEffectContext,
): BattleActionResult | undefined {
  return cardEffectHandlers.get(ability)?.(context);
}
