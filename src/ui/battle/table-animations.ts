import type { BattleAction, BattleEvent, PlayerId } from '../../game/battle';
import { classifyBattleEvent, type BattleLogEntry } from '../../game/log';
import type { BoardAnimationSnapshot } from '../mercenary-animations';
import {
  animateCardStrengthValue,
  animateRowReflow,
  animateScoreCounters,
  showBattleActionToast,
  spawnBoardFloatBadge,
  spawnCardFlightAnimation,
  spawnDamageTracer,
  spawnDeathSmoke,
  spawnFireEmberFlight,
  spawnReviveFlight,
} from './vfx';

export function animateTableEvents(
  root: HTMLElement,
  events: readonly BattleEvent[],
  newEntries: readonly BattleLogEntry[],
  snapshot: BoardAnimationSnapshot,
  action?: BattleAction,
  medicOriginRect?: DOMRect | null,
): void {
  if (events.length === 0) return;
  const { preBoardRects, preBoardClones, preHandRects, preHandClones, preHandUids, preScores } =
    snapshot;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rootBounds = root.getBoundingClientRect();
  const isArtilleryAction = action?.type === 'FIRE_ARTILLERY';
  const hasLogisticsExplosion = events.some((e) => e.type === 'logistics-exploded');
  const leaderUsedEvent = events.find(
    (e): e is Extract<BattleEvent, { type: 'leader-used' }> => e.type === 'leader-used',
  );

  // Animate numeric score counters smoothly
  animateScoreCounters(root, preScores);

  // Animate newly drawn cards in player hand
  if (!reduced && events.some((e) => e.type === 'cards-drawn' && e.actor === 'player')) {
    root.querySelectorAll<HTMLElement>('#playerHand .hand-card[data-card-uid]').forEach((card) => {
      const uid = card.dataset.cardUid;
      if (uid && !preHandUids.has(uid)) {
        card.classList.add('hand-card-drawn');
        window.setTimeout(() => card.classList.remove('hand-card-drawn'), 420);
      }
    });
  }

  // Animate card-played flight from hand / AI top bar to board slot
  for (const ev of events) {
    if (ev.type === 'card-played') {
      const landed = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${CSS.escape(ev.cardUid)}"]`,
      );
      if (landed) {
        const handRect = preHandRects.get(ev.cardUid);
        const topHud = root.querySelector<HTMLElement>('.top-hud');
        const fromRect =
          ev.actor === 'player' && handRect
            ? handRect
            : topHud
              ? {
                  left: topHud.getBoundingClientRect().left + topHud.getBoundingClientRect().width * 0.42,
                  top: topHud.getBoundingClientRect().top + 8,
                  width: 56,
                  height: 74,
                }
              : { left: rootBounds.left + rootBounds.width / 2, top: rootBounds.top + 16, width: 56, height: 74 };
        spawnCardFlightAnimation(root, rootBounds, fromRect, landed, ev.actor === 'ai');
      }
    } else if (ev.type === 'card-discarded' && !reduced) {
      const fromRect = preHandRects.get(ev.cardUid) ?? preBoardRects.get(ev.cardUid);
      const clone = preHandClones.get(ev.cardUid) ?? preBoardClones.get(ev.cardUid);
      if (fromRect && clone) {
        const ghost = clone.cloneNode(true) as HTMLElement;
        ghost.classList.add('card-discard-ghost');
        ghost.removeAttribute('data-action');
        ghost.removeAttribute('data-card-uid');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.left = `${fromRect.left - rootBounds.left}px`;
        ghost.style.top = `${fromRect.top - rootBounds.top}px`;
        ghost.style.width = `${fromRect.width}px`;
        ghost.style.height = `${fromRect.height}px`;
        root.append(ghost);
        window.setTimeout(() => ghost.remove(), 420);
      }
    } else if (ev.type === 'round-resolved') {
      root.querySelectorAll<HTMLElement>('.gem:not(.lost)').forEach((gem) => {
        gem.classList.add('gem-pulse-pop');
        window.setTimeout(() => gem.classList.remove('gem-pulse-pop'), 750);
      });
    }
  }

  // 1. Tactical callout banner for AI moves & key global events (leader-used uses dedicated Commander banner)
  const primaryToastEntry = leaderUsedEvent
    ? undefined
    : newEntries.find(({ event }) =>
        (event.type === 'card-played' && event.actor === 'ai') ||
        (event.type === 'fortification-played' && event.actor === 'ai') ||
        (event.type === 'order-selected' && event.actor === 'ai') ||
        (event.type === 'side-passed' && event.actor === 'ai') ||
        (event.type === 'powder-changed' && event.reason === 'shot' && event.actor === 'ai') ||
        event.type === 'weather-changed',
      );
  if (primaryToastEntry) {
    const { event, text } = primaryToastEntry;
    const { icon } = classifyBattleEvent(event);
    const side: PlayerId | 'round' =
      event.type === 'weather-changed'
        ? 'round'
        : 'actor' in event
          ? event.actor
          : 'round';
    const toastText =
      event.type === 'powder-changed' && event.reason === 'shot'
        ? 'Strzał artylerii!'
        : text.replace(/^(?:AI|Gracz)\s+/u, '');
    showBattleActionToast(root, side, icon, toastText);
  }

  // Resolve attacker origin point for damage tracers
  const playedEvent = events.find(
    (e): e is Extract<BattleEvent, { type: 'card-played' }> => e.type === 'card-played',
  );
  const resolveActorOrigin = (actor: PlayerId): { x: number; y: number } | null => {
    if (playedEvent && playedEvent.actor === actor) {
      const playedCard = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${CSS.escape(playedEvent.cardUid)}"]`,
      );
      if (playedCard) {
        const r = playedCard.getBoundingClientRect();
        return {
          x: r.left + r.width / 2 - rootBounds.left,
          y: r.top + r.height / 2 - rootBounds.top,
        };
      }
    }
    const half = root.querySelector<HTMLElement>(actor === 'ai' ? '#enemyHalf' : '#playerHalf');
    if (!half) return null;
    const r = half.getBoundingClientRect();
    return {
      x: r.left + r.width * 0.35 - rootBounds.left,
      y: r.top + r.height / 2 - rootBounds.top,
    };
  };

  let damageOffsetIndex = 0;
  for (const event of events) {
    if (event.type === 'damage-applied') {
      if (hasLogisticsExplosion) continue;
      const cardEl = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${CSS.escape(event.cardUid)}"]`,
      );
      const rect = cardEl?.getBoundingClientRect() ?? preBoardRects.get(event.cardUid);
      if (!rect) continue;
      const targetX = rect.left + rect.width / 2 - rootBounds.left;
      const targetY = rect.top + rect.height * 0.38 - rootBounds.top;
      const hitDelay = isArtilleryAction ? 420 : damageOffsetIndex * 80;
      damageOffsetIndex += 1;

      const isLeaderOwnDamage =
        leaderUsedEvent !== undefined && event.actor === leaderUsedEvent.actor;
      if (!isArtilleryAction && !isLeaderOwnDamage) {
        const origin = resolveActorOrigin(event.actor);
        if (origin) {
          window.setTimeout(
            () => spawnDamageTracer(root, origin.x, origin.y, targetX, targetY),
            hitDelay,
          );
        }
      }
      if (cardEl) {
        const beforeStrRaw = preBoardClones
          .get(event.cardUid)
          ?.querySelector('.card-str')
          ?.textContent?.trim();
        const afterStrRaw = cardEl
          .querySelector('.card-str')
          ?.textContent?.trim();
        const beforeStr = beforeStrRaw ? Number(beforeStrRaw) : null;
        const afterStr = afterStrRaw ? Number(afterStrRaw) : null;
        window.setTimeout(() => {
          cardEl.classList.add('unit-damaged-hit');
          animateCardStrengthValue(
            cardEl,
            Number.isFinite(beforeStr) ? beforeStr : null,
            Number.isFinite(afterStr) ? afterStr : null,
            'down',
            reduced,
          );
          window.setTimeout(
            () => cardEl.classList.remove('unit-damaged-hit'),
            reduced ? 360 : 620,
          );
        }, hitDelay);
      }
      spawnBoardFloatBadge(root, targetX, targetY, `-${event.amount}`, 'float-damage', hitDelay);
    } else if (event.type === 'unit-died') {
      const rect = preBoardRects.get(event.cardUid);
      const clone = preBoardClones.get(event.cardUid);
      if (rect) {
        const x = rect.left + rect.width / 2 - rootBounds.left;
        const y = rect.top + rect.height * 0.2 - rootBounds.top;
        spawnBoardFloatBadge(root, x, y, '💀 Zniszczono', 'float-death', isArtilleryAction ? 440 : 80);
        if (!reduced && !hasLogisticsExplosion) {
          spawnDeathSmoke(root, rootBounds, rect, isArtilleryAction ? 420 : 40);
        }
      }
      if (rect && clone && !reduced && !hasLogisticsExplosion) {
        const startGhost = () => {
          const ghost = clone.cloneNode(true) as HTMLElement;
          ghost.classList.remove('just-landed', 'ai-just-landed', 'artillery-target-card');
          ghost.classList.add('unit-death-ghost');
          ghost.removeAttribute('data-action');
          ghost.removeAttribute('data-card-uid');
          ghost.setAttribute('aria-hidden', 'true');
          ghost.style.left = `${rect.left}px`;
          ghost.style.top = `${rect.top}px`;
          ghost.style.width = `${rect.width}px`;
          ghost.style.height = `${rect.height}px`;
          root.append(ghost);
          window.setTimeout(() => ghost.remove(), 700);
        };
        if (isArtilleryAction) window.setTimeout(startGhost, 420);
        else startGhost();
      }
    } else if (event.type === 'card-boosted') {
      const cardEl = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${CSS.escape(event.cardUid)}"]`,
      );
      if (!cardEl) continue;
      const rect = cardEl.getBoundingClientRect();
      const beforeStrRaw = preBoardClones
        .get(event.cardUid)
        ?.querySelector('.card-str')
        ?.textContent?.trim();
      const afterStrRaw = cardEl
        .querySelector('.card-str')
        ?.textContent?.trim();
      const beforeStr = beforeStrRaw ? Number(beforeStrRaw) : null;
      const afterStr = afterStrRaw ? Number(afterStrRaw) : null;
      cardEl.classList.add('unit-boosted-glow');
      animateCardStrengthValue(
        cardEl,
        Number.isFinite(beforeStr) ? beforeStr : null,
        Number.isFinite(afterStr) ? afterStr : null,
        'up',
        reduced,
      );
      window.setTimeout(
        () => cardEl.classList.remove('unit-boosted-glow'),
        reduced ? 360 : 680,
      );
      spawnBoardFloatBadge(
        root,
        rect.left + rect.width / 2 - rootBounds.left,
        rect.top + rect.height * 0.32 - rootBounds.top,
        `+${event.delta}`,
        'float-boost',
      );
    } else if (event.type === 'morale-changed') {
      const lane = root.querySelector<HTMLElement>(
        `.lane[data-side="${event.target}"][data-row="${event.row}"]`,
      );
      if (!lane) continue;
      const rect = lane.getBoundingClientRect();
      const cls = event.delta > 0 ? 'lane-pulse-pos' : 'lane-pulse-neg';
      lane.classList.add(cls);
      window.setTimeout(() => lane.classList.remove(cls), reduced ? 360 : 720);
      spawnBoardFloatBadge(
        root,
        rect.left + Math.min(rect.width * 0.45, 150) - rootBounds.left,
        rect.top + rect.height / 2 - rootBounds.top,
        `Morale ${event.delta > 0 ? `+${event.delta}` : event.delta}`,
        event.delta > 0 ? 'float-boost' : 'float-damage',
      );
    } else if (event.type === 'horn-activated' || event.type === 'horn-broken') {
      const side = event.type === 'horn-activated' ? event.actor : event.target;
      const lane = root.querySelector<HTMLElement>(
        `.lane[data-side="${side}"][data-row="${event.row}"]`,
      );
      if (!lane) continue;
      const rect = lane.getBoundingClientRect();
      const cls = event.type === 'horn-activated' ? 'lane-pulse-pos' : 'lane-pulse-neg';
      lane.classList.add(cls);
      window.setTimeout(() => lane.classList.remove(cls), reduced ? 360 : 720);
      spawnBoardFloatBadge(
        root,
        rect.left + Math.min(rect.width * 0.45, 150) - rootBounds.left,
        rect.top + rect.height / 2 - rootBounds.top,
        event.type === 'horn-activated' ? '📯 Róg +2' : '📯 Róg złamany!',
        event.type === 'horn-activated' ? 'float-boost' : 'float-damage',
      );
    } else if (event.type === 'row-debuff-changed') {
      const lane = root.querySelector<HTMLElement>(
        `.lane[data-side="${event.target}"][data-row="${event.row}"]`,
      );
      if (!lane) continue;
      const rect = lane.getBoundingClientRect();
      lane.classList.add('lane-pulse-neg');
      window.setTimeout(() => lane.classList.remove('lane-pulse-neg'), reduced ? 360 : 720);
      spawnBoardFloatBadge(
        root,
        rect.left + Math.min(rect.width * 0.45, 150) - rootBounds.left,
        rect.top + rect.height / 2 - rootBounds.top,
        `☣️ -${event.delta}`,
        'float-damage',
      );
    } else if (
      event.type === 'spy-placed' ||
      event.type === 'unit-captured' ||
      event.type === 'unit-revived'
    ) {
      const cardEl = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${CSS.escape(event.cardUid)}"]`,
      );
      if (!cardEl) continue;
      const rect = cardEl.getBoundingClientRect();
      if (event.type === 'unit-revived') {
        const fallbackFrom =
          event.actor === 'player'
            ? {
                left: rootBounds.left + rootBounds.width * 0.5 - 32,
                top: rootBounds.top + rootBounds.height * 0.42,
                width: 64,
                height: 88,
              }
            : {
                left: rootBounds.left + rootBounds.width * 0.5 - 32,
                top: rootBounds.top + 18,
                width: 64,
                height: 88,
              };
        spawnReviveFlight(
          root,
          rootBounds,
          medicOriginRect ?? fallbackFrom,
          cardEl,
          reduced,
        );
      }
      const label =
        event.type === 'spy-placed'
          ? '🕵️ Szpieg'
          : event.type === 'unit-captured'
            ? '⛓️ Przejęto!'
            : '✚ Wskrzeszono!';
      const tone = event.type === 'unit-revived' ? 'float-boost' : 'float-order';
      spawnBoardFloatBadge(
        root,
        rect.left + rect.width / 2 - rootBounds.left,
        rect.top + rect.height * 0.25 - rootBounds.top,
        label,
        tone,
        event.type === 'unit-revived' && !reduced ? 220 : 0,
      );
    } else if (event.type === 'fire-changed') {
      const firePill = root.querySelector<HTMLElement>('#hudFireBtn');
      if (event.delta > 0) {
        if (event.actor === 'player' && firePill) {
          const pillRect = firePill.getBoundingClientRect();
          const pillX = pillRect.left + pillRect.width / 2 - rootBounds.left;
          const pillY = pillRect.top + pillRect.height / 2 - rootBounds.top;
          if (playedEvent && playedEvent.actor === 'player') {
            const playedCard = root.querySelector<HTMLElement>(
              `.board-card[data-card-uid="${CSS.escape(playedEvent.cardUid)}"]`,
            );
            if (playedCard) {
              const cardRect = playedCard.getBoundingClientRect();
              spawnFireEmberFlight(
                root,
                cardRect.left + cardRect.width / 2 - rootBounds.left,
                cardRect.top + cardRect.height / 2 - rootBounds.top,
                pillX,
                pillY,
                false,
              );
            }
          }
          firePill.classList.add('fire-pill-ignite');
          window.setTimeout(
            () => firePill.classList.remove('fire-pill-ignite'),
            reduced ? 320 : 620,
          );
          spawnBoardFloatBadge(
            root,
            pillX,
            pillRect.top - rootBounds.top - 4,
            `🔥 +${event.delta}`,
            'float-fire',
          );
        } else if (event.actor === 'ai' && playedEvent && playedEvent.actor === 'ai') {
          const playedCard = root.querySelector<HTMLElement>(
            `.board-card[data-card-uid="${CSS.escape(playedEvent.cardUid)}"]`,
          );
          if (playedCard) {
            const cardRect = playedCard.getBoundingClientRect();
            spawnBoardFloatBadge(
              root,
              cardRect.left + cardRect.width / 2 - rootBounds.left,
              cardRect.top - rootBounds.top,
              `🔥 +${event.delta}`,
              'float-fire',
            );
          }
        }
      } else if (event.delta < 0 && event.reason === 'close-boost') {
        const playedCard =
          playedEvent && playedEvent.actor === event.actor
            ? root.querySelector<HTMLElement>(
                `.board-card[data-card-uid="${CSS.escape(playedEvent.cardUid)}"]`,
              )
            : null;
        if (playedCard) {
          const cardRect = playedCard.getBoundingClientRect();
          const targetX = cardRect.left + cardRect.width / 2 - rootBounds.left;
          const targetY = cardRect.top + cardRect.height / 2 - rootBounds.top;
          if (event.actor === 'player' && firePill) {
            const pillRect = firePill.getBoundingClientRect();
            spawnFireEmberFlight(
              root,
              pillRect.left + pillRect.width / 2 - rootBounds.left,
              pillRect.top + pillRect.height / 2 - rootBounds.top,
              targetX,
              targetY,
              true,
            );
            firePill.classList.add('fire-pill-spent');
            window.setTimeout(
              () => firePill.classList.remove('fire-pill-spent'),
              reduced ? 300 : 520,
            );
          }
          playedCard.classList.add('unit-fire-charged');
          window.setTimeout(
            () => playedCard.classList.remove('unit-fire-charged'),
            reduced ? 360 : 780,
          );
          spawnBoardFloatBadge(
            root,
            targetX,
            cardRect.top + cardRect.height * 0.25 - rootBounds.top,
            '🔥 +2',
            'float-fire',
          );
        }
      } else if (event.delta < 0 && event.reason === 'hist-conde' && event.actor === 'player' && firePill) {
        const condeHit = events.find(
          (candidate): candidate is Extract<BattleEvent, { type: 'damage-applied' }> =>
            candidate.type === 'damage-applied' && candidate.actor === 'player',
        );
        if (condeHit) {
          const targetEl = root.querySelector<HTMLElement>(
            `.board-card[data-card-uid="${CSS.escape(condeHit.cardUid)}"]`,
          );
          const targetRect = targetEl?.getBoundingClientRect() ?? preBoardRects.get(condeHit.cardUid);
          if (targetRect) {
            const pillRect = firePill.getBoundingClientRect();
            spawnFireEmberFlight(
              root,
              pillRect.left + pillRect.width / 2 - rootBounds.left,
              pillRect.top + pillRect.height / 2 - rootBounds.top,
              targetRect.left + targetRect.width / 2 - rootBounds.left,
              targetRect.top + targetRect.height / 2 - rootBounds.top,
              true,
            );
          }
        }
      }
    } else if (event.type === 'order-triggered') {
      const half = root.querySelector<HTMLElement>(event.actor === 'ai' ? '#enemyHalf' : '#playerHalf');
      if (!half) continue;
      const rect = half.getBoundingClientRect();
      const orderTitle =
        event.order === 'natarcie'
          ? '📯 Natarcie +3!'
          : event.order === 'salwa'
            ? '🏹 Salwa (-2 obr.)!'
            : '⇄ Manewr!';
      spawnBoardFloatBadge(
        root,
        rect.left + Math.min(rect.width * 0.5, 180) - rootBounds.left,
        rect.top + 18 - rootBounds.top,
        orderTitle,
        'float-order',
      );
    }
  }
  if (events.some((e) => e.type === 'unit-died')) {
    animateRowReflow(root, preBoardRects, reduced);
  }
}

