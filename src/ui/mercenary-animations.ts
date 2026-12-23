import { playBattleSfx } from '../audio/sfx';
import type { BattleAction, BattleEvent, PlayerId } from '../game/battle';

export interface BoardAnimationSnapshot {
  preBoardRects: Map<string, DOMRect>;
  preBoardClones: Map<string, HTMLElement>;
  preHandRects: Map<string, DOMRect>;
  preHandClones: Map<string, HTMLElement>;
  preHandUids: Set<string>;
  preScores: Map<string, number>;
}

const PURSE_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1.5 3.2c3.2 1.1 5.5 4 5.5 7.6 0 4-3.1 7.2-7 7.2s-7-3.2-7-7.2c0-3.6 2.3-6.5 5.5-7.6L9 3z" fill="currentColor"/><path d="M8.5 7.5h7" stroke="#180d04" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const BARREL_SVG = `<svg viewBox="0 0 20 24" aria-hidden="true"><path d="M7 2h6v3l3 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7l3-2zM7 5h6M5 10h10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function isReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== 'function') return false;
  return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function escapeSelectorAttr(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

export function captureBoardAnimationSnapshot(
  root: HTMLElement,
): BoardAnimationSnapshot {
  const preBoardRects = new Map<string, DOMRect>();
  const preBoardClones = new Map<string, HTMLElement>();
  const preHandRects = new Map<string, DOMRect>();
  const preHandClones = new Map<string, HTMLElement>();
  const preHandUids = new Set<string>();
  const preScores = new Map<string, number>();

  root
    .querySelectorAll<HTMLElement>('.board-card[data-card-uid]')
    .forEach((card) => {
      const uid = card.dataset.cardUid;
      if (!uid) return;
      preBoardRects.set(uid, card.getBoundingClientRect());
      preBoardClones.set(uid, card.cloneNode(true) as HTMLElement);
    });

  root
    .querySelectorAll<HTMLElement>('#playerHand .hand-card[data-card-uid]')
    .forEach((card) => {
      const uid = card.dataset.cardUid;
      if (!uid) return;
      preHandUids.add(uid);
      preHandRects.set(uid, card.getBoundingClientRect());
      preHandClones.set(uid, card.cloneNode(true) as HTMLElement);
    });

  root
    .querySelectorAll<HTMLElement>('[data-score][id]')
    .forEach((scoreEl) => {
      const numeric = Number(scoreEl.dataset.score);
      if (Number.isFinite(numeric)) {
        preScores.set(scoreEl.id, numeric);
      }
    });

  return {
    preBoardRects,
    preBoardClones,
    preHandRects,
    preHandClones,
    preHandUids,
    preScores,
  };
}

function spawnSparseParticles(
  root: HTMLElement,
  x: number,
  y: number,
  count: number,
  className: string,
  durationMs: number,
): void {
  const clamped = Math.min(16, count);
  for (let i = 0; i < clamped; i++) {
    const particle = document.createElement('span');
    particle.className = `fx-particle ${className}`;
    particle.setAttribute('aria-hidden', 'true');
    const angle = (Math.PI * 2 * i) / clamped + (i % 2 === 0 ? 0.2 : -0.15);
    const dist = 16 + (i % 3) * 12;
    particle.style.left = `${x}px`;
    particle.style.top = `${y}px`;
    particle.style.setProperty('--px', `${Math.cos(angle) * dist}px`);
    particle.style.setProperty('--py', `${Math.sin(angle) * dist - 8}px`);
    root.append(particle);
    globalThis.setTimeout(() => particle.remove(), durationMs);
  }
}

function resolveHandDestination(
  root: HTMLElement,
  owner: PlayerId,
  rootBounds: DOMRect,
): { x: number; y: number } {
  if (owner === 'player') {
    const hand = root.querySelector<HTMLElement>('#playerHand');
    if (hand) {
      const rect = hand.getBoundingClientRect();
      return {
        x: rect.left + rect.width * 0.5 - rootBounds.left,
        y: rect.top + rect.height * 0.5 - rootBounds.top,
      };
    }
    return { x: rootBounds.width * 0.5, y: rootBounds.height - 60 };
  }
  const hud = root.querySelector<HTMLElement>('.top-hud');
  if (hud) {
    const rect = hud.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.35 - rootBounds.left,
      y: rect.top + rect.height * 0.5 - rootBounds.top,
    };
  }
  return { x: rootBounds.width * 0.35, y: 24 };
}

function spawnMercenaryEscape(
  root: HTMLElement,
  rootBounds: DOMRect,
  owner: PlayerId,
  rect: DOMRect,
  clone: HTMLElement,
  durationMs: number,
  delayMs = 0,
): void {
  const startX = rect.left - rootBounds.left;
  const startY = rect.top - rootBounds.top;
  const centerX = startX + rect.width / 2;
  const centerY = startY + rect.height / 2;
  const dest = resolveHandDestination(root, owner, rootBounds);

  const launch = () => {
    const ghost = clone.cloneNode(true) as HTMLElement;
    ghost.classList.remove(
      'just-landed',
      'ai-just-landed',
      'artillery-target-card',
      'merc-loyalty-testing',
    );
    ghost.classList.add('merc-escape-ghost');
    ghost.removeAttribute('data-action');
    ghost.removeAttribute('data-card-uid');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.left = `${startX}px`;
    ghost.style.top = `${startY}px`;
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.setProperty('--escape-dx', `${dest.x - centerX}px`);
    ghost.style.setProperty('--escape-dy', `${dest.y - centerY}px`);
    ghost.style.setProperty('--escape-rot', owner === 'player' ? '6deg' : '-6deg');
    ghost.style.setProperty('--escape-dur', `${durationMs}ms`);
    root.append(ghost);

    const dust = document.createElement('span');
    dust.className = 'merc-escape-dust';
    dust.setAttribute('aria-hidden', 'true');
    dust.style.left = `${centerX}px`;
    dust.style.top = `${centerY}px`;
    root.append(dust);
    spawnSparseParticles(root, centerX, centerY, 8, 'fx-dust', 560);

    globalThis.setTimeout(() => {
      ghost.remove();
      dust.remove();
    }, durationMs + 40);
  };

  if (delayMs > 0) {
    // Keep frozen clone visible & flashing gold until escape begins (bribe sequence)
    const frozen = clone.cloneNode(true) as HTMLElement;
    frozen.classList.remove('just-landed', 'ai-just-landed');
    frozen.classList.add('merc-bribe-frozen-ghost');
    frozen.removeAttribute('data-action');
    frozen.removeAttribute('data-card-uid');
    frozen.setAttribute('aria-hidden', 'true');
    frozen.style.left = `${startX}px`;
    frozen.style.top = `${startY}px`;
    frozen.style.width = `${rect.width}px`;
    frozen.style.height = `${rect.height}px`;
    root.append(frozen);
    globalThis.setTimeout(() => {
      frozen.classList.add('merc-bribe-gold-flash');
    }, Math.max(0, delayMs - 180));
    globalThis.setTimeout(() => {
      frozen.remove();
      launch();
    }, delayMs);
  } else {
    launch();
  }
}

function animateScoreCounters(
  root: HTMLElement,
  preScores: ReadonlyMap<string, number>,
  reduced: boolean,
): void {
  root.querySelectorAll<HTMLElement>('[data-score][id]').forEach((el) => {
    const nextScore = Number(el.dataset.score);
    const prevScore = preScores.get(el.id);
    if (
      prevScore === undefined ||
      !Number.isFinite(nextScore) ||
      prevScore === nextScore
    ) {
      return;
    }

    el.classList.add('score-bumped');
    globalThis.setTimeout(() => el.classList.remove('score-bumped'), 420);

    if (reduced || typeof globalThis.requestAnimationFrame !== 'function') {
      return;
    }

    const duration = 280;
    const startTime = performance.now();
    const diff = nextScore - prevScore;
    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - (1 - progress) * (1 - progress);
      const current = Math.round(prevScore + diff * eased);
      el.textContent = String(current);
      if (progress < 1) {
        globalThis.requestAnimationFrame(step);
      } else {
        el.textContent = String(nextScore);
      }
    };
    el.textContent = String(prevScore);
    globalThis.requestAnimationFrame(step);
  });
}

export function animateMercenaryAndPolishEvents(
  root: HTMLElement,
  events: readonly BattleEvent[],
  snapshot: BoardAnimationSnapshot,
  action?: BattleAction,
): void {
  if (events.length === 0) return;
  const reduced = isReducedMotion();
  const rootBounds = root.getBoundingClientRect();

  // 1. Animated row & total score counters
  animateScoreCounters(root, snapshot.preScores, reduced);

  // 2. Card played flight from hand/AI HUD -> board slot (380 ms ease-out + landing overshoot)
  for (const event of events) {
    if (event.type !== 'card-played') continue;
    playBattleSfx('card');
    if (reduced) continue;
    const landed = root.querySelector<HTMLElement>(
      `.board-card[data-card-uid="${escapeSelectorAttr(event.cardUid)}"]`,
    );
    if (!landed) continue;
    const targetRect = landed.getBoundingClientRect();
    const startRect =
      event.actor === 'player'
        ? snapshot.preHandRects.get(event.cardUid)
        : root.querySelector<HTMLElement>('.top-hud')?.getBoundingClientRect();
    if (!startRect || targetRect.width === 0) continue;

    const startX =
      event.actor === 'player'
        ? startRect.left - rootBounds.left
        : startRect.left + startRect.width * 0.45 - rootBounds.left;
    const startY =
      event.actor === 'player'
        ? startRect.top - rootBounds.top
        : startRect.top + 8 - rootBounds.top;
    const endX = targetRect.left - rootBounds.left;
    const endY = targetRect.top - rootBounds.top;
    const dx = endX - startX;
    const dy = endY - startY;

    const ghost = (
      snapshot.preHandClones.get(event.cardUid) ?? landed
    ).cloneNode(true) as HTMLElement;
    ghost.classList.remove('selected', 'just-landed', 'ai-just-landed', 'hand-card');
    ghost.classList.add('card-flight-ghost');
    ghost.removeAttribute('data-action');
    ghost.removeAttribute('data-card-uid');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.left = `${startX}px`;
    ghost.style.top = `${startY}px`;
    ghost.style.width = `${targetRect.width}px`;
    ghost.style.height = `${targetRect.height}px`;
    ghost.style.setProperty('--fly-dx', `${dx}px`);
    ghost.style.setProperty('--fly-dy', `${dy}px`);
    ghost.style.setProperty('--fly-mid-x', `${dx * 0.5}px`);
    ghost.style.setProperty(
      '--fly-mid-y',
      `${dy * 0.5 + (event.actor === 'player' ? -28 : 20)}px`,
    );
    ghost.style.setProperty(
      '--fly-rot',
      `${dx >= 0 ? 3.5 : -3.5}deg`,
    );

    landed.classList.remove('just-landed', 'ai-just-landed');
    landed.classList.add('card-in-flight');
    root.append(ghost);

    globalThis.setTimeout(() => {
      ghost.remove();
      landed.classList.remove('card-in-flight');
      landed.classList.add('card-land-overshoot');
      spawnSparseParticles(
        root,
        endX + targetRect.width / 2,
        endY + targetRect.height * 0.72,
        6,
        'fx-dust',
        360,
      );
      globalThis.setTimeout(() => {
        landed.classList.remove('card-land-overshoot');
      }, 160);
    }, 380);
  }

  // 3. Newly drawn hand cards slide in
  if (!reduced) {
    for (const event of events) {
      if (event.type !== 'cards-drawn' || event.actor !== 'player') continue;
      for (const uid of event.cardUids) {
        const el = root.querySelector<HTMLElement>(
          `#playerHand .hand-card[data-card-uid="${escapeSelectorAttr(uid)}"]`,
        );
        if (!el) continue;
        el.classList.add('hand-card-drawn-in');
        globalThis.setTimeout(() => el.classList.remove('hand-card-drawn-in'), 420);
      }
    }
  }

  // 4. Discarded cards fly/fade to grave
  if (!reduced) {
    for (const event of events) {
      const discardedUid =
        event.type === 'card-discarded'
          ? event.cardUid
          : event.type === 'mercenary-bribed'
            ? event.discardedCardUid
            : null;
      if (!discardedUid) continue;
      const rect = snapshot.preHandRects.get(discardedUid);
      const clone = snapshot.preHandClones.get(discardedUid);
      if (!rect || !clone) continue;
      const ghost = clone.cloneNode(true) as HTMLElement;
      ghost.classList.remove('selected');
      ghost.classList.add('card-discard-ghost');
      ghost.removeAttribute('data-action');
      ghost.removeAttribute('data-card-uid');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.left = `${rect.left - rootBounds.left}px`;
      ghost.style.top = `${rect.top - rootBounds.top}px`;
      ghost.style.width = `${rect.width}px`;
      ghost.style.height = `${rect.height}px`;
      root.append(ghost);
      globalThis.setTimeout(() => ghost.remove(), 420);
    }
  }

  // 5. Mercenary loyalty tests & bribery choreography
  let wolosiSourceRect: DOMRect | undefined;
  let wolosiOwner: PlayerId | undefined;

  for (const event of events) {
    if (event.type === 'mercenary-loyalty-tested') {
      if (event.definitionId === 'hist_os_wolosi_hospodarscy' && event.outcome === 'fled') {
        wolosiSourceRect = snapshot.preBoardRects.get(event.cardUid);
        wolosiOwner = event.owner;
      }

      if (event.outcome === 'fled') {
        playBattleSfx('flee');
        const rect = snapshot.preBoardRects.get(event.cardUid);
        const clone = snapshot.preBoardClones.get(event.cardUid);
        if (rect && clone && !reduced) {
          spawnMercenaryEscape(root, rootBounds, event.owner, rect, clone, 760);
        }
        continue;
      }

      const cardEl = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${escapeSelectorAttr(event.cardUid)}"]`,
      );
      if (!cardEl) continue;

      if (reduced) {
        cardEl.classList.add('merc-reduced-highlight');
        globalThis.setTimeout(
          () => cardEl.classList.remove('merc-reduced-highlight'),
          520,
        );
      } else {
        cardEl.classList.add('merc-loyalty-testing');
        if (event.outcome === 'wavered') {
          cardEl.classList.add('merc-waver-enter');
        }
        globalThis.setTimeout(() => {
          cardEl.classList.remove('merc-loyalty-testing', 'merc-waver-enter');
        }, 600);
      }
    } else if (event.type === 'mercenary-bribed') {
      playBattleSfx('bribe');
      if (event.definitionId === 'hist_os_wolosi_hospodarscy') {
        wolosiSourceRect = snapshot.preBoardRects.get(event.cardUid);
        wolosiOwner = event.target;
      }

      const targetRect = snapshot.preBoardRects.get(event.cardUid);
      const targetClone = snapshot.preBoardClones.get(event.cardUid);
      if (!targetRect || !targetClone) continue;

      if (!reduced) {
        const fromRect =
          event.actor === 'player'
            ? snapshot.preHandRects.get(event.discardedCardUid) ??
              root.querySelector<HTMLElement>('#playerHand')?.getBoundingClientRect()
            : root.querySelector<HTMLElement>('.top-hud')?.getBoundingClientRect();

        if (fromRect) {
          const fromX = fromRect.left + fromRect.width / 2 - rootBounds.left;
          const fromY = fromRect.top + fromRect.height / 2 - rootBounds.top;
          const toX = targetRect.left + targetRect.width / 2 - rootBounds.left;
          const toY = targetRect.top + targetRect.height / 2 - rootBounds.top;

          const purse = document.createElement('span');
          purse.className = 'merc-bribe-purse-flight';
          purse.setAttribute('aria-hidden', 'true');
          purse.innerHTML = PURSE_SVG;
          purse.style.left = `${fromX}px`;
          purse.style.top = `${fromY}px`;
          purse.style.setProperty('--purse-dx', `${toX - fromX}px`);
          purse.style.setProperty('--purse-dy', `${toY - fromY}px`);
          purse.style.setProperty('--purse-mid-x', `${(toX - fromX) * 0.5}px`);
          purse.style.setProperty(
            '--purse-mid-y',
            `${(toY - fromY) * 0.5 - 46}px`,
          );
          root.append(purse);
          globalThis.setTimeout(() => purse.remove(), 480);
        }

        // 450ms purse flight + gold flash -> 430ms escape (total 880ms <= 900ms)
        spawnMercenaryEscape(
          root,
          rootBounds,
          event.target,
          targetRect,
          targetClone,
          430,
          450,
        );
      }
    } else if (
      event.type === 'powder-changed' &&
      event.reason === 'mercenary'
    ) {
      const owner = wolosiOwner ?? event.actor;
      const hudEl =
        owner === 'player'
          ? root.querySelector<HTMLElement>('#hudPowderPill')
          : root.querySelector<HTMLElement>('.hud-enemy .powder-meter');
      if (hudEl) {
        const hudRect = hudEl.getBoundingClientRect();
        const toX = hudRect.left + hudRect.width / 2 - rootBounds.left;
        const toY = hudRect.top + hudRect.height / 2 - rootBounds.top;

        if (!reduced && wolosiSourceRect) {
          const fromX =
            wolosiSourceRect.left + wolosiSourceRect.width / 2 - rootBounds.left;
          const fromY =
            wolosiSourceRect.top + wolosiSourceRect.height / 2 - rootBounds.top;
          const barrel = document.createElement('span');
          barrel.className = 'merc-powder-barrel-flight';
          barrel.setAttribute('aria-hidden', 'true');
          barrel.innerHTML = BARREL_SVG;
          barrel.style.left = `${fromX}px`;
          barrel.style.top = `${fromY}px`;
          barrel.style.setProperty('--barrel-dx', `${toX - fromX}px`);
          barrel.style.setProperty('--barrel-dy', `${toY - fromY}px`);
          barrel.style.setProperty('--barrel-mid-x', `${(toX - fromX) * 0.5}px`);
          barrel.style.setProperty(
            '--barrel-mid-y',
            `${(toY - fromY) * 0.5 - 32}px`,
          );
          root.append(barrel);
          globalThis.setTimeout(() => barrel.remove(), 460);
        }

        hudEl.classList.add('powder-hud-pulse');
        globalThis.setTimeout(() => hudEl.classList.remove('powder-hud-pulse'), 650);

        const badge = document.createElement('span');
        badge.className = 'merc-powder-hud-float';
        badge.setAttribute('aria-hidden', 'true');
        badge.textContent = event.overflow ? '3/3' : '+1';
        badge.style.left = `${toX}px`;
        badge.style.top = `${hudRect.top - rootBounds.top - 6}px`;
        root.append(badge);
        globalThis.setTimeout(() => badge.remove(), 700);
      }
    } else if (event.type === 'damage-applied') {
      playBattleSfx('hit');
    } else if (event.type === 'card-boosted' && !reduced) {
      const cardEl = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${escapeSelectorAttr(event.cardUid)}"]`,
      );
      if (cardEl) {
        const rect = cardEl.getBoundingClientRect();
        spawnSparseParticles(
          root,
          rect.left + rect.width / 2 - rootBounds.left,
          rect.top + rect.height / 2 - rootBounds.top,
          6,
          'fx-gold-dust',
          560,
        );
      }
    } else if (event.type === 'morale-changed') {
      const lane = root.querySelector<HTMLElement>(
        `.lane[data-side="${event.target}"][data-row="${event.row}"]`,
      );
      const pill = lane?.querySelector<HTMLElement>('.lane-morale');
      if (pill) {
        pill.classList.add('morale-changed-pop');
        globalThis.setTimeout(() => pill.classList.remove('morale-changed-pop'), 560);
      }
    } else if (event.type === 'side-passed') {
      const bf = root.querySelector<HTMLElement>('.battlefield');
      if (bf) {
        const banner = document.createElement('div');
        banner.className = `pass-callout-banner pass-${event.actor}`;
        banner.setAttribute('aria-hidden', 'true');
        banner.textContent = `🏳️ ${event.actor === 'player' ? 'Pas' : 'Wróg pasuje'}`;
        bf.append(banner);
        globalThis.setTimeout(() => banner.remove(), reduced ? 420 : 1400);
      }
    } else if (event.type === 'round-resolved') {
      const bf = root.querySelector<HTMLElement>('.battlefield');
      if (bf) {
        const banner = document.createElement('div');
        banner.className = `round-center-banner winner-${event.winner}`;
        banner.setAttribute('aria-hidden', 'true');
        const label =
          event.winner === 'player'
            ? `🏆 Runda ${event.round}: Zwycięstwo (${event.scores.player}:${event.scores.ai})`
            : event.winner === 'ai'
              ? `💀 Runda ${event.round}: Porażka (${event.scores.player}:${event.scores.ai})`
              : `⚖️ Runda ${event.round}: Remis (${event.scores.player}:${event.scores.ai})`;
        banner.textContent = label;
        bf.append(banner);
        globalThis.setTimeout(() => banner.remove(), reduced ? 650 : 1200);
      }
      root.querySelectorAll<HTMLElement>('.gem').forEach((gem) => {
        gem.classList.add('gem-pulse');
        globalThis.setTimeout(() => gem.classList.remove('gem-pulse'), 720);
      });
    } else if (
      event.type === 'round-started' &&
      action?.type === 'START_NEXT_ROUND' &&
      !reduced
    ) {
      let waveIdx = 0;
      snapshot.preBoardClones.forEach((clone, uid) => {
        const rect = snapshot.preBoardRects.get(uid);
        if (!rect || rect.width === 0) return;
        const ghost = clone.cloneNode(true) as HTMLElement;
        ghost.classList.remove('just-landed', 'ai-just-landed');
        ghost.classList.add('round-clear-wave-ghost');
        ghost.removeAttribute('data-action');
        ghost.removeAttribute('data-card-uid');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.left = `${rect.left - rootBounds.left}px`;
        ghost.style.top = `${rect.top - rootBounds.top}px`;
        ghost.style.width = `${rect.width}px`;
        ghost.style.height = `${rect.height}px`;
        ghost.style.setProperty('--wave-delay', `${Math.min(240, waveIdx * 35)}ms`);
        root.append(ghost);
        waveIdx += 1;
        globalThis.setTimeout(() => ghost.remove(), 660);
      });
    }
  }
}
