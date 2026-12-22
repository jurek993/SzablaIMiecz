import {
  sanitizeBattleStateForViewer,
  type BattleEvent,
  type BattleState,
  type PlayerId,
} from './battle';

declare const BATTLE_VIEW_BRAND: unique symbol;

/**
 * Viewer-scoped projection of BattleState with all private information stripped:
 * - opponent's hand, deck, hidden reserve card/row, and unrevealed hiddenOrder identity/bluff
 * - viewer's own future deck order (UIDs kept for Maneuver exchange; card identities redacted)
 * - live PRNG rngState (reset to public initial seed)
 *
 * BattleState is intentionally NOT assignable to BattleView at compile time,
 * forcing UI, AI, and previews to pass through `createBattleView`.
 */
export type BattleView = BattleState & {
  readonly [BATTLE_VIEW_BRAND]: PlayerId;
};

const viewOwners = new WeakMap<object, PlayerId>();

export function createBattleView(
  state: BattleState | BattleView,
  viewer: PlayerId,
): BattleView {
  if (viewOwners.get(state) === viewer) {
    return state as BattleView;
  }
  const projected = sanitizeBattleStateForViewer(state, viewer) as BattleView;
  viewOwners.set(projected, viewer);
  return projected;
}

export function sanitizeBattleEventsForViewer(
  events: readonly BattleEvent[],
  viewer: PlayerId,
): BattleEvent[] {
  const opponent: PlayerId = viewer === 'player' ? 'ai' : 'player';
  return events.map((event): BattleEvent => {
    switch (event.type) {
      case 'cards-drawn':
        if (event.actor !== viewer) {
          return {
            ...event,
            cardUids: Array.from(
              { length: event.count },
              (_, i) => `__hidden_draw_${i + 1}__`,
            ),
          };
        }
        return structuredClone(event);
      case 'round-started':
        return {
          ...event,
          drawnCardUids: {
            ...event.drawnCardUids,
            [opponent]: event.drawnCardUids[opponent]
              ? '__hidden_draw_1__'
              : null,
          },
        };
      case 'card-swapped-with-deck':
        if (event.actor !== viewer) {
          return {
            ...event,
            returnedCardUid: '__hidden_swap_out__',
            drawnCardUid: '__hidden_swap_in__',
          };
        }
        return structuredClone(event);
      case 'cards-exchanged':
        if (event.actor !== viewer) {
          return {
            ...event,
            handCardUid: '__hidden_swap_out__',
            deckCardUid: '__hidden_swap_in__',
          };
        }
        return structuredClone(event);
      case 'hand-card-revealed':
        if (event.actor !== viewer) {
          return {
            ...event,
            cardUid: '__hidden_hand_1__',
          };
        }
        return structuredClone(event);
      case 'scout-revealed':
        if (event.actor !== viewer) {
          return {
            ...event,
            handCardUids: event.handCardUids.map(
              (_, i) => `__hidden_hand_${i + 1}__`,
            ),
            reserve: event.reserve
              ? { cardUid: '__hidden_reserve__', row: 'close' }
              : null,
          };
        }
        return structuredClone(event);
      default:
        return structuredClone(event);
    }
  });
}
