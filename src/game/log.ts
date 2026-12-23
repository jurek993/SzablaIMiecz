import { CARD_DEFINITIONS } from '../content/cards';
import { FACTION_DEFINITIONS } from '../content/factions';
import type {
  BattleEvent,
  BattleState,
  BattleRow,
  PlayerId,
  ReconCardType,
} from './battle';

export interface BattleLogEntry {
  event: BattleEvent;
  text: string;
}

const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);
const leaderNames = new Map(
  FACTION_DEFINITIONS.flatMap((faction) =>
    faction.leaders.map((leader) => [leader.id, leader.name] as const),
  ),
);

function playerName(player: PlayerId): string {
  return player === 'player' ? 'Gracz' : 'AI';
}

function rowName(row: BattleRow): string {
  switch (row) {
    case 'close':
      return 'Walka Wręcz';
    case 'ranged':
      return 'Dystans';
    case 'siege':
      return 'Oblężenie';
  }
}

function reconCardTypeName(cardType: ReconCardType): string {
  switch (cardType) {
    case 'close':
      return 'Walka Wręcz';
    case 'ranged':
      return 'Dystans';
    case 'siege':
      return 'Oblężenie';
    case 'special':
      return 'specjalna';
  }
}

function rowLocative(row: BattleRow): string {
  switch (row) {
    case 'close':
      return 'Walce Wręcz';
    case 'ranged':
      return 'Dystansie';
    case 'siege':
      return 'Oblężeniu';
  }
}

function rowGenitive(row: BattleRow): string {
  switch (row) {
    case 'close':
      return 'Walki Wręcz';
    case 'ranged':
      return 'Dystansu';
    case 'siege':
      return 'Oblężenia';
  }
}

function orderName(order: 'natarcie' | 'salwa' | 'manewr'): string {
  switch (order) {
    case 'natarcie':
      return 'Natarcie';
    case 'salwa':
      return 'Salwa';
    case 'manewr':
      return 'Manewr';
  }
}

function deltaText(delta: number): string {
  return delta > 0 ? `+${delta}` : `${delta}`;
}

function cardNamesByUid(state: BattleState): Map<string, string> {
  const names = new Map<string, string>();
  for (const player of ['player', 'ai'] as const) {
    const side = state.sides[player];
    const cards = [
      ...side.deck,
      ...side.hand,
      ...side.grave,
      ...Object.values(side.board).flat(),
      ...(side.reserve ? [side.reserve.card] : []),
      ...(side.fortification
        ? [{ uid: side.fortification.uid, definitionId: side.fortification.definitionId }]
        : []),
      ...(side.hiddenOrder
        ? [{ uid: side.hiddenOrder.uid, definitionId: side.hiddenOrder.definitionId }]
        : []),
    ];
    for (const card of cards) {
      if (card.definitionId === '__hidden_order_unknown__') {
        names.set(card.uid, 'Zakryty rozkaz');
        continue;
      }
      if (card.definitionId === '__hidden_card_unknown__') {
        names.set(card.uid, 'Nieznana karta');
        continue;
      }
      const definition = cardDefinitions.get(card.definitionId);
      if (!definition) {
        throw new RangeError(`Unknown card definition: ${card.definitionId}`);
      }
      names.set(card.uid, definition.name);
    }
  }
  return names;
}

function cardName(names: Map<string, string>, uid: string): string {
  if (uid.startsWith('__hidden_')) {
    return 'Nieznana karta';
  }
  const name = names.get(uid);
  if (!name) throw new RangeError(`Unable to resolve card name for ${uid}`);
  return name;
}

function definitionName(definitionId: string): string {
  if (definitionId === '__hidden_order_unknown__') {
    return 'Zakryty rozkaz';
  }
  if (definitionId === '__hidden_card_unknown__') {
    return 'Nieznana karta';
  }
  const definition = cardDefinitions.get(definitionId);
  if (!definition) {
    throw new RangeError(`Unknown card definition: ${definitionId}`);
  }
  return definition.name;
}

function describeEvent(
  event: BattleEvent,
  names: Map<string, string>,
  viewer: PlayerId,
): string {
  switch (event.type) {
    case 'mulligan-finished':
      return event.swapped
        ? `Wymieniono ${event.swapped} kart(y) przed Rundą 1.`
        : 'Rozpoczyna się bitwa bez wymiany kart.';
    case 'recon-bid-submitted':
      return event.actor === viewer
        ? `${playerName(event.actor)} wysyła kartę na rekonesans.`
        : `${playerName(event.actor)} wybiera zakrytą kartę na rekonesans.`;
    case 'recon-resolved': {
      const { bids, winner, reason, coinWinner } = event.result;
      const pName = definitionName(bids.player.definitionId);
      const aName = definitionName(bids.ai.definitionId);
      const pType = reconCardTypeName(bids.player.cardType);
      const aType = reconCardTypeName(bids.ai.cardType);
      const cmp =
        bids.player.strength > bids.ai.strength
          ? '>'
          : bids.player.strength < bids.ai.strength
            ? '<'
            : '=';
      if (reason === 'strength') {
        return `Rekonesans: Gracz — ${pName} (${bids.player.strength}, ${pType}) ${cmp} AI — ${aName} (${bids.ai.strength}, ${aType}). Obie karty trafiają na cmentarz. Zaczyna ${playerName(winner)}.`;
      }
      if (reason === 'type') {
        const winType = reconCardTypeName(bids[winner].cardType);
        const loseType = reconCardTypeName(
          bids[winner === 'player' ? 'ai' : 'player'].cardType,
        );
        return `Rekonesans: Gracz — ${pName} (${bids.player.strength}, ${pType}) = AI — ${aName} (${bids.ai.strength}, ${aType}). Remis siły — rozstrzyga typ (${winType} > ${loseType}). Obie karty trafiają na cmentarz. Zaczyna ${playerName(winner)}.`;
      }
      return `Rekonesans: Gracz — ${pName} (${bids.player.strength}, ${pType}) = AI — ${aName} (${bids.ai.strength}, ${aType}). Remis siły i typu — rzut monetą: wygrywa ${playerName(coinWinner ?? winner)}. Karty wracają na rękę. Zaczyna ${playerName(winner)}.`;
    }
    case 'side-passed':
      return `${playerName(event.actor)} pasuje.`;
    case 'card-played':
      return `${playerName(event.actor)} zagrywa ${definitionName(event.definitionId)} — ${rowName(event.row)}.`;
    case 'effect-no-target':
      return event.reason === 'no-revive'
        ? `${definitionName(event.definitionId)}: brak karty do wskrzeszenia.`
        : `${definitionName(event.definitionId)}: brak legalnego celu — efekt nie działa.`;
    case 'morale-changed':
      return `Morale: ${playerName(event.target)}, ${rowName(event.row)} ${deltaText(event.delta)} (${event.morale}).`;
    case 'damage-applied':
      return `${playerName(event.actor)} zadaje ${event.amount} obr. karcie ${cardName(names, event.cardUid)} w ${rowLocative(event.row)}.`;
    case 'unit-died':
      return `${cardName(names, event.cardUid)} (${playerName(event.target)}, ${rowName(event.row)}) ginie.`;
    case 'logistics-exploded':
      return `${cardName(names, event.cardUid)} wybucha: ${event.damage} obrażeń w ${event.targets.map((uid) => cardName(names, uid)).join(', ') || 'pustym rzędzie'}.${event.fireReset ? ' Ogień spada do 0.' : ''}`;
    case 'fire-changed':
      return `${playerName(event.actor)} zmienia Ogień o ${deltaText(event.delta)} (${event.fireTokens}/3).`;
    case 'powder-changed':
      return event.overflow
        ? `${playerName(event.actor)}: Proch na suficie, nadwyżka przepada (${event.powder}/3).`
        : `${playerName(event.actor)}: ${deltaText(event.delta)} Proch${event.reason === 'round-start' ? ' (start rundy)' : event.reason === 'salwa' ? ' (Salwa)' : event.reason === 'shot' ? ' (strzał)' : event.reason === 'fortification' ? ' (Umocnienie)' : event.reason === 'mercenary' ? ' (Wołosi)' : event.reason === 'hidden-order' ? ' (Rajd akıncı)' : event.reason === 'recon' ? ' (Zwiad)' : ''}, ma ${event.powder}/3.`;
    case 'mercenary-loyalty-tested': {
      const name = definitionName(event.definitionId);
      if (event.outcome === 'wavered') {
        return `${name} waha się, -2 siły.`;
      }
      if (event.outcome === 'fled') {
        return `${name} ucieka z pola bitwy.`;
      }
      return `${name} utrzymuje szyk.`;
    }
    case 'mercenary-bribed':
      return `${definitionName(event.definitionId)} przekupiony, wraca na rękę właściciela (odrzucono ${definitionName(event.discardedDefinitionId)}).`;
    case 'fortification-played':
      return `${playerName(event.actor)} zagrywa ${definitionName(event.definitionId)} (Obrona ${event.defense}/${event.defense}).`;
    case 'fortification-damaged':
      return event.intercepted
        ? `${definitionName(event.definitionId)} przechwytuje ${event.amount} obrażeń, Obrona ${event.defenseAfter}/${event.maxDefense}.`
        : `${definitionName(event.definitionId)} otrzymuje ${event.amount} obrażeń, Obrona ${event.defenseAfter}/${event.maxDefense}.`;
    case 'fortification-destroyed':
      return `${definitionName(event.definitionId)} pada.`;
    case 'fortification-regenerated':
      return `${definitionName(event.definitionId)} odzyskują 1 Obrony, ${event.defense}/${event.maxDefense}.`;
    case 'fortification-retaliation-missed':
      return `${definitionName(event.definitionId)}: brak wrogiej Walki Wręcz — odwet przepada.`;
    case 'fortification-retaliation-pending':
      return `Tabor janczarski: remis siły — ${playerName(event.chooser)} wybiera cel odwetu.`;
    case 'card-swapped-with-deck': {
      if (event.actor !== viewer) {
        return `${playerName(event.actor)} wymienia kartę z ręki z własną talią.`;
      }
      const drawnName = cardName(names, event.drawnCardUid);
      if (drawnName === 'Nieznana karta') {
        return `${playerName(event.actor)} wymieni ${cardName(names, event.returnedCardUid)} z własną talią.`;
      }
      return `${playerName(event.actor)} wymienia ${cardName(names, event.returnedCardUid)} na ${drawnName} z talii.`;
    }
    case 'order-selected':
      return `${playerName(event.actor)} wybiera rozkaz: ${orderName(event.order)}.`;
    case 'leader-used': {
      const name = leaderNames.get(event.leaderId);
      if (!name) throw new RangeError(`Unknown commander: ${event.leaderId}`);
      return `${playerName(event.actor)} używa Dowódcy: ${name}.`;
    }
    case 'order-triggered':
      return `${playerName(event.actor)} wykonuje rozkaz: ${orderName(event.order)}.`;
    case 'card-moved':
      return `${playerName(event.actor)} przesuwa ${cardName(names, event.cardUid)}: ${rowName(event.fromRow)} → ${rowName(event.toRow)}.`;
    case 'cards-exchanged': {
      if (event.actor !== viewer) {
        return `${playerName(event.actor)} wymienia kartę z ręki z własną talią.`;
      }
      const deckName = cardName(names, event.deckCardUid);
      if (deckName === 'Nieznana karta') {
        return `${playerName(event.actor)} wymieni ${cardName(names, event.handCardUid)} z ręki z własną talią.`;
      }
      return `${playerName(event.actor)} wymienia ${cardName(names, event.handCardUid)} z ręki na ${deckName} z talii.`;
    }
    case 'reserve-set':
      return event.actor === viewer
        ? `${playerName(event.actor)} ukrywa kartę w odwodzie (${rowName(event.row)}).`
        : `${playerName(event.actor)} ukrywa kartę w odwodzie.`;
    case 'reserve-revealed':
      return `Odwód ${playerName(event.actor)} ujawnia ${cardName(names, event.cardUid)} w ${rowLocative(event.row)}.`;
    case 'weather-changed': {
      const weather = [
        event.weather.frost ? 'mróz' : '',
        event.weather.fog ? 'mgła' : '',
        event.weather.rain ? 'deszcz' : '',
      ].filter(Boolean);
      return `Pogoda: ${weather.join(', ') || 'brak aktywnych zjawisk'}.`;
    }
    case 'horn-activated':
      return `${playerName(event.actor)} aktywuje Róg w ${rowLocative(event.row)}.`;
    case 'horn-broken':
      return `${playerName(event.actor)} łamie Róg ${playerName(event.target)} w ${rowLocative(event.row)}.`;
    case 'row-debuff-changed':
      return `Osłabienie ${playerName(event.target)} w ${rowLocative(event.row)}: ${deltaText(event.delta)} (${event.rowDebuff}).`;
    case 'row-bonus-changed':
      return `${playerName(event.target)}: ${rowName(event.row)} zyskuje ${deltaText(event.delta)} do wyniku do końca rundy.`;
    case 'hidden-order-played':
      return event.actor === 'ai'
        ? 'Przeciwnik zagrywa zakryty rozkaz.'
        : 'Gracz zagrywa zakryty rozkaz.';
    case 'hidden-order-ticked':
      return event.counter === 0
        ? `Licznik rozkazu (${event.owner === 'ai' ? 'Przeciwnik' : 'Gracz'}): 0 — aktywacja na początku tury.`
        : `Licznik rozkazu (${event.owner === 'ai' ? 'Przeciwnik' : 'Gracz'}): ${event.counter}.`;
    case 'hidden-order-pending':
      return `Aktywacja rozkazu (${playerName(event.owner)}): ${definitionName(event.definitionId)} — wybór celu.`;
    case 'hidden-order-activated':
      return `Aktywacja rozkazu (${playerName(event.owner)}): ${definitionName(event.definitionId)}${event.targetRow ? ` (${rowName(event.targetRow)})` : ''}.`;
    case 'hidden-order-fizzled':
      return `Rozkaz bez celu przepada (${definitionName(event.definitionId)}).`;
    case 'hidden-order-bluff-returned':
      return 'Pusty rozkaz wraca na rękę.';
    case 'hidden-order-expired':
      return `Ukryty rozkaz (${playerName(event.owner)}) przepada bez efektu wraz z końcem bitwy.`;
    case 'hidden-order-damaged':
      return `${playerName(event.actor)} trafia zakryty rozkaz (${playerName(event.target)}): -${event.amount}, Wytrzymałość ${event.durabilityAfter}/${event.maxDurability}.`;
    case 'hidden-order-destroyed':
      return event.isBluff
        ? `Zakryty rozkaz zniszczony: odkryto Pusty rozkaz (${definitionName(event.definitionId)}) — trafia na cmentarz.`
        : `Zakryty rozkaz zniszczony: odkryto ${definitionName(event.definitionId)} — trafia na cmentarz.`;
    case 'hidden-order-recon':
      if (event.outcome === 'bluff-destroyed') {
        return `Zwiad i podsłuch (${playerName(event.actor)}): ujawniono Pusty rozkaz — trafia na cmentarz, ${playerName(event.actor)} dobiera 1 kartę.`;
      }
      if (event.outcome === 'order-revealed') {
        return event.actor === viewer &&
          event.definitionId &&
          event.definitionId !== '__hidden_order_unknown__'
          ? `Zwiad i podsłuch: odkryto ${definitionName(event.definitionId)}, licznik rośnie do ${event.newCounter}.`
          : `Zwiad i podsłuch (${playerName(event.actor)}): licznik rozkazu rośnie do ${event.newCounter}, tożsamość odkryta dla właściciela Zwiadu.`;
      }
      return `Zwiad i podsłuch (${playerName(event.actor)}): brak zakrytej karty — +1 Proch i morale ${event.row ? rowGenitive(event.row) : ''} +1.`;
    case 'card-returned':
      return `${cardName(names, event.cardUid)} wraca na rękę ${playerName(event.actor)}.`;
    case 'card-discarded':
      return `${playerName(event.actor)} odrzuca ${cardName(names, event.cardUid)}.`;
    case 'card-boosted':
      return `${playerName(event.actor)} wzmacnia ${cardName(names, event.cardUid)} w ${rowName(event.row)} o ${deltaText(event.delta)}.`;
    case 'cards-drawn': {
      if (event.actor !== viewer) {
        return `${playerName(event.actor)} dobiera ${event.count} ${event.count === 1 ? 'kartę' : 'kart(y)'}.`;
      }
      const drawnNames = event.cardUids.map((uid) => cardName(names, uid));
      if (drawnNames.some((name) => name === 'Nieznana karta')) {
        return `${playerName(event.actor)} dobierze ${event.count} ${event.count === 1 ? 'kartę' : 'kart(y)'} z talii.`;
      }
      return `${playerName(event.actor)} dobiera: ${drawnNames.join(', ') || 'brak kart'}.`;
    }
    case 'hand-card-revealed': {
      if (event.actor !== viewer) {
        return `${playerName(event.actor)} poznaje kartę z ręki ${playerName(event.target)}.`;
      }
      const revealedName = cardName(names, event.cardUid);
      if (revealedName === 'Nieznana karta') {
        return `${playerName(event.actor)} pozna losową kartę z ręki ${playerName(event.target)}.`;
      }
      return `${playerName(event.actor)} poznaje kartę ${revealedName} z ręki ${playerName(event.target)}.`;
    }
    case 'scout-revealed': {
      if (event.actor !== viewer) {
        return `Wywiad (${playerName(event.actor)}): przeprowadzono zwiad.`;
      }
      const handNames = event.handCardUids.map((uid) => cardName(names, uid));
      const reserveName = event.reserve
        ? cardName(names, event.reserve.cardUid)
        : null;
      if (
        handNames.some((name) => name === 'Nieznana karta') ||
        reserveName === 'Nieznana karta'
      ) {
        return `Wywiad (${playerName(event.actor)}): podejrzy karty wroga po zagraniu.`;
      }
      const hand = handNames.join(', ');
      const reserve = event.reserve
        ? `${reserveName} w ${rowLocative(event.reserve.row)}`
        : 'brak';
      return `Wywiad (${playerName(event.actor)}): ${hand || 'brak kart'}; Ukryty odwód: ${reserve}.`;
    }
    case 'spy-placed':
      return `${playerName(event.actor)} wysyła Szpiega ${cardName(names, event.cardUid)} do ${rowGenitive(event.row)} (${playerName(event.target)}).`;
    case 'unit-captured':
      return `${playerName(event.actor)} przejmuje ${cardName(names, event.cardUid)} od ${playerName(event.from)} w ${rowLocative(event.row)}.`;
    case 'unit-revived':
      return `${playerName(event.actor)} przywraca ${cardName(names, event.cardUid)} w ${rowLocative(event.row)}.`;
    case 'round-pending':
      return `Runda ${event.round} oczekuje na rozstrzygnięcie.`;
    case 'boar-helped':
      return `${playerName(event.actor)} korzysta z pomocy Dzika (+${event.points}).`;
    case 'boar-fled':
      return `Dzik ${playerName(event.actor)} ucieka przy prowadzeniu.`;
    case 'round-resolved': {
      const result =
        event.winner === 'draw'
          ? 'remis'
          : `${playerName(event.winner)} wygrywa`;
      return `Koniec rundy ${event.round}: Gracz ${event.scores.player} : ${event.scores.ai} AI — ${result}.`;
    }
    case 'round-ended':
      return `Runda ${event.round} zakończona.`;
    case 'round-started': {
      const draws = (['player', 'ai'] as const)
        .map((player) => {
          const uid = event.drawnCardUids[player];
          if (!uid) return '';
          if (player !== viewer) return `${playerName(player)}: 1 karta`;
          const name = cardName(names, uid);
          return name === 'Nieznana karta'
            ? `${playerName(player)}: 1 karta`
            : `${playerName(player)}: ${name}`;
        })
        .filter(Boolean);
      return `Rozpoczyna się runda ${event.round}; pierwszy: ${playerName(event.starter)}${draws.length ? `; dobrano ${draws.join(', ')}` : ''}.`;
    }
    default: {
      const exhaustive: never = event;
      throw new RangeError(`Unsupported battle event: ${exhaustive}`);
    }
  }
}

export type BattleLogTone =
  | 'play'
  | 'damage'
  | 'death'
  | 'boost'
  | 'shield'
  | 'order'
  | 'weather'
  | 'round'
  | 'info';

export interface BattleLogVisualItem {
  icon: string;
  tone: BattleLogTone;
  text: string;
}

export interface BattleLogGroup {
  stepNumber: number | null;
  side: PlayerId | 'round';
  badgeLabel: string;
  headline: BattleLogVisualItem;
  effects: BattleLogVisualItem[];
}

export function classifyBattleEvent(event: BattleEvent): {
  icon: string;
  tone: BattleLogTone;
} {
  switch (event.type) {
    case 'card-played':
      return { icon: '🃏', tone: 'play' };
    case 'fortification-played':
    case 'fortification-regenerated':
      return { icon: '🛡️', tone: 'shield' };
    case 'fortification-damaged':
      return { icon: '🛡️', tone: 'damage' };
    case 'fortification-destroyed':
      return { icon: '🧱', tone: 'death' };
    case 'fortification-retaliation-missed':
    case 'fortification-retaliation-pending':
      return { icon: '⚔️', tone: 'order' };
    case 'damage-applied':
    case 'logistics-exploded':
    case 'row-debuff-changed':
      return { icon: '💥', tone: 'damage' };
    case 'unit-died':
    case 'card-discarded':
    case 'boar-fled':
      return { icon: '💀', tone: 'death' };
    case 'card-boosted':
    case 'row-bonus-changed':
    case 'unit-revived':
    case 'boar-helped':
      return { icon: '✨', tone: 'boost' };
    case 'horn-activated':
      return { icon: '📯', tone: 'boost' };
    case 'horn-broken':
      return { icon: '📯', tone: 'damage' };
    case 'morale-changed':
      return {
        icon: event.delta > 0 ? '📈' : '📉',
        tone: event.delta > 0 ? 'boost' : 'damage',
      };
    case 'order-selected':
    case 'order-triggered':
    case 'hidden-order-played':
    case 'hidden-order-ticked':
    case 'hidden-order-pending':
    case 'hidden-order-activated':
    case 'hidden-order-bluff-returned':
      return { icon: '📜', tone: 'order' };
    case 'hidden-order-damaged':
      return { icon: '💥', tone: 'damage' };
    case 'hidden-order-destroyed':
    case 'hidden-order-fizzled':
    case 'hidden-order-expired':
      return { icon: '💀', tone: 'death' };
    case 'hidden-order-recon':
      return { icon: '👁️', tone: 'order' };
    case 'leader-used':
      return { icon: '👑', tone: 'order' };
    case 'weather-changed':
      return { icon: '🌦️', tone: 'weather' };
    case 'fire-changed':
      return { icon: '🔥', tone: event.delta > 0 ? 'boost' : 'info' };
    case 'powder-changed':
      return {
        icon: event.reason === 'shot' ? '🎯' : '🛢️',
        tone: event.reason === 'shot' ? 'order' : 'info',
      };
    case 'mercenary-loyalty-tested':
      return {
        icon: '💰',
        tone: event.outcome === 'fled' ? 'death' : event.outcome === 'wavered' ? 'damage' : 'info',
      };
    case 'mercenary-bribed':
      return { icon: '💰', tone: 'order' };
    case 'spy-placed':
    case 'scout-revealed':
    case 'hand-card-revealed':
      return { icon: '🕵️', tone: 'order' };
    case 'unit-captured':
      return { icon: '⛓️', tone: 'damage' };
    case 'side-passed':
      return { icon: '🏳️', tone: 'order' };
    case 'mulligan-finished':
    case 'recon-bid-submitted':
    case 'recon-resolved':
    case 'round-pending':
    case 'round-resolved':
    case 'round-ended':
    case 'round-started':
      return { icon: '📜', tone: 'round' };
    case 'card-moved':
    case 'cards-exchanged':
    case 'card-swapped-with-deck':
    case 'card-returned':
    case 'cards-drawn':
    case 'reserve-set':
    case 'reserve-revealed':
    case 'effect-no-target':
      return { icon: '⇄', tone: 'info' };
  }
}

export function groupBattleLogEntries(
  entries: readonly BattleLogEntry[],
): BattleLogGroup[] {
  type GroupKind =
    | 'mulligan'
    | 'round-start'
    | 'round-end'
    | 'card-play'
    | 'action';
  const groups: Array<BattleLogGroup & { kind: GroupKind }> = [];
  let moveCounter = 0;

  const pushGroup = (
    side: PlayerId | 'round',
    badgeLabel: string,
    countedMove: boolean,
    item: BattleLogVisualItem,
    kind: GroupKind,
  ): void => {
    if (countedMove) moveCounter += 1;
    groups.push({
      kind,
      stepNumber: countedMove ? moveCounter : null,
      side,
      badgeLabel,
      headline: item,
      effects: [],
    });
  };

  const sideBadge = (actor: PlayerId): string =>
    actor === 'player' ? 'TY' : 'WRÓG';

  for (const entry of entries) {
    const { event, text } = entry;
    const meta = classifyBattleEvent(event);
    const visual: BattleLogVisualItem = { ...meta, text };
    const last = groups.at(-1);

    if (event.type === 'mulligan-finished') {
      pushGroup('round', 'START', false, visual, 'mulligan');
      continue;
    }
    if (event.type === 'recon-bid-submitted') {
      continue;
    }
    if (event.type === 'recon-resolved') {
      pushGroup('round', 'REKONESANS', false, visual, 'mulligan');
      continue;
    }
    if (event.type === 'round-started') {
      pushGroup('round', `RUNDA ${event.round}`, false, visual, 'round-start');
      continue;
    }
    if (event.type === 'round-pending') {
      pushGroup('round', `KONIEC R${event.round}`, false, visual, 'round-end');
      continue;
    }
    if (
      (event.type === 'reserve-revealed' ||
        event.type === 'boar-helped' ||
        event.type === 'boar-fled' ||
        event.type === 'round-resolved' ||
        event.type === 'round-ended') &&
      last?.kind !== 'round-end'
    ) {
      pushGroup('round', 'ROZSTRZYGNIĘCIE', false, visual, 'round-end');
      continue;
    }
    if (
      event.type === 'card-played' ||
      event.type === 'fortification-played' ||
      event.type === 'hidden-order-played'
    ) {
      pushGroup(event.actor, sideBadge(event.actor), true, visual, 'card-play');
      continue;
    }
    if (
      event.type === 'hidden-order-activated' ||
      event.type === 'hidden-order-fizzled' ||
      event.type === 'hidden-order-bluff-returned'
    ) {
      pushGroup(event.owner, sideBadge(event.owner), false, visual, 'action');
      continue;
    }
    if (event.type === 'hidden-order-recon') {
      pushGroup(event.actor, sideBadge(event.actor), false, visual, 'action');
      continue;
    }
    if (event.type === 'hidden-order-destroyed') {
      pushGroup(event.target, sideBadge(event.target), false, visual, 'action');
      continue;
    }
    if (
      event.type === 'order-selected' ||
      event.type === 'leader-used' ||
      event.type === 'side-passed' ||
      event.type === 'mercenary-bribed'
    ) {
      pushGroup(event.actor, sideBadge(event.actor), true, visual, 'action');
      continue;
    }
    if (event.type === 'powder-changed' && event.reason === 'shot') {
      pushGroup(event.actor, sideBadge(event.actor), true, visual, 'action');
      continue;
    }
    if (
      (event.type === 'cards-exchanged' || event.type === 'card-moved') &&
      !(last?.kind === 'card-play' && last.side === event.actor)
    ) {
      pushGroup(event.actor, sideBadge(event.actor), true, visual, 'action');
      continue;
    }

    if (last) {
      last.effects.push(visual);
    } else {
      const fallbackSide: PlayerId | 'round' =
        'actor' in event ? event.actor : 'round';
      pushGroup(
        fallbackSide,
        fallbackSide === 'round' ? 'BITWA' : sideBadge(fallbackSide),
        fallbackSide !== 'round',
        visual,
        'action',
      );
    }
  }

  return groups.map(({ stepNumber, side, badgeLabel, headline, effects }) => ({
    stepNumber,
    side,
    badgeLabel,
    headline,
    effects,
  }));
}

export function battleEventsToLog(
  events: readonly BattleEvent[],
  state: BattleState,
  viewer: PlayerId = 'player',
): BattleLogEntry[] {
  const names = cardNamesByUid(state);
  return events
    .filter(
      (event) =>
        !(event.type === 'mercenary-loyalty-tested' && event.outcome === 'stood'),
    )
    .map((event) => ({
      event: structuredClone(event),
      text: describeEvent(event, names, viewer),
    }));
}
