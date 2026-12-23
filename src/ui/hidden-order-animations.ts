import { CARD_DEFINITIONS } from '../content/cards';
import type { BattleAction, BattleEvent, BattleRow, PlayerId } from '../game/battle';
import { getOptionalGraphicUrl } from './artwork';
import type { BoardAnimationSnapshot } from './mercenary-animations';
import { getBattleBannerQueue } from './toast-queue';

const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);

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

function spawnOrderParticles(
  root: HTMLElement,
  x: number,
  y: number,
  count: number,
  className: string,
  durationMs: number,
): void {
  if (isReducedMotion()) return;
  const clamped = Math.min(16, count);
  for (let i = 0; i < clamped; i++) {
    const p = document.createElement('span');
    p.className = `fx-particle ${className}`;
    p.setAttribute('aria-hidden', 'true');
    const angle = (Math.PI * 2 * i) / clamped + (i % 2 === 0 ? 0.18 : -0.14);
    const dist = 16 + (i % 3) * 12;
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    p.style.setProperty('--px', `${Math.cos(angle) * dist}px`);
    p.style.setProperty('--py', `${Math.sin(angle) * dist - 6}px`);
    root.append(p);
    globalThis.setTimeout(() => p.remove(), durationMs);
  }
}

function showOrderBanner(
  root: HTMLElement,
  title: string,
  subtitle: string,
  tone: 'order' | 'bluff' | 'recon',
  durationMs = 1400,
): void {
  getBattleBannerQueue(root).enqueue({
    kind: 'order',
    title,
    subtitle,
    tone,
    durationMs,
  });
}

function slotCenter(
  root: HTMLElement,
  side: PlayerId,
  rootBounds: DOMRect,
): { x: number; y: number; rect: DOMRect } | null {
  const slot = root.querySelector<HTMLElement>(
    `.hidden-order-slot[data-side="${side}"]`,
  );
  if (!slot) return null;
  const rect = slot.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2 - rootBounds.left,
    y: rect.top + rect.height / 2 - rootBounds.top,
    rect,
  };
}

function resolveHandCenter(
  root: HTMLElement,
  owner: PlayerId,
  rootBounds: DOMRect,
): { x: number; y: number } {
  if (owner === 'player') {
    const hand = root.querySelector<HTMLElement>('#playerHand');
    if (hand) {
      const r = hand.getBoundingClientRect();
      return {
        x: r.left + r.width * 0.5 - rootBounds.left,
        y: r.top + r.height * 0.5 - rootBounds.top,
      };
    }
    return { x: rootBounds.width * 0.5, y: rootBounds.height - 64 };
  }
  const hud = root.querySelector<HTMLElement>('.top-hud');
  if (hud) {
    const r = hud.getBoundingClientRect();
    return {
      x: r.left + r.width * 0.45 - rootBounds.left,
      y: r.top + r.height * 0.5 - rootBounds.top,
    };
  }
  return { x: rootBounds.width * 0.5, y: 28 };
}

function spawnOrderEffectVisual(
  root: HTMLElement,
  rootBounds: DOMRect,
  owner: PlayerId,
  definitionId: string,
  targetRow: BattleRow | undefined,
  targetCardUid: string | undefined,
  snapshot: BoardAnimationSnapshot,
): void {
  if (isReducedMotion()) return;
  const origin = slotCenter(root, owner, rootBounds);
  if (!origin) return;
  const opponent: PlayerId = owner === 'player' ? 'ai' : 'player';

  const resolveTargetPoint = (): { x: number; y: number } | null => {
    if (targetCardUid) {
      const cardEl = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${escapeSelectorAttr(targetCardUid)}"]`,
      );
      const rect = cardEl?.getBoundingClientRect() ?? snapshot.preBoardRects.get(targetCardUid);
      if (rect) {
        return {
          x: rect.left + rect.width / 2 - rootBounds.left,
          y: rect.top + rect.height / 2 - rootBounds.top,
        };
      }
    }
    if (targetRow) {
      const targetSide =
        definitionId === 'hist_nt_falszywy_odwrot' ? owner : opponent;
      const lane = root.querySelector<HTMLElement>(
        `.lane[data-side="${targetSide}"][data-row="${targetRow}"]`,
      );
      if (lane) {
        const rect = lane.getBoundingClientRect();
        return {
          x: rect.left + rect.width * 0.5 - rootBounds.left,
          y: rect.top + rect.height * 0.5 - rootBounds.top,
        };
      }
    }
    return null;
  };

  const target = resolveTargetPoint();

  if (definitionId === 'hist_pl_zasadzka_las' || definitionId === 'hist_es_emboscada') {
    if (!target) return;
    // Volley of ambush projectiles flying from order slot to target
    const count = definitionId === 'hist_pl_zasadzka_las' ? 5 : 4;
    for (let i = 0; i < count; i++) {
      const bolt = document.createElement('span');
      bolt.className = 'order-fx-projectile';
      bolt.setAttribute('aria-hidden', 'true');
      const offsetY = (i - (count - 1) / 2) * 8;
      const dx = target.x - origin.x;
      const dy = target.y + offsetY - origin.y;
      bolt.style.left = `${origin.x}px`;
      bolt.style.top = `${origin.y}px`;
      bolt.style.setProperty('--fx-dx', `${dx}px`);
      bolt.style.setProperty('--fx-dy', `${dy}px`);
      bolt.style.setProperty('--fx-angle', `${Math.atan2(dy, dx)}rad`);
      bolt.style.animationDelay = `${i * 45}ms`;
      root.append(bolt);
      globalThis.setTimeout(() => bolt.remove(), 520 + i * 45);
    }
    globalThis.setTimeout(
      () => spawnOrderParticles(root, target.x, target.y, 10, 'fx-dust', 520),
      260,
    );
    return;
  }

  if (definitionId === 'hist_fr_pajeczyna_richelieu') {
    if (!target) return;
    // Sealed intrigue letters flying from order slot to enemy row
    for (let i = 0; i < 4; i++) {
      const letter = document.createElement('span');
      letter.className = 'order-fx-letter';
      letter.setAttribute('aria-hidden', 'true');
      letter.textContent = '✉️';
      const spreadX = (i - 1.5) * 32;
      letter.style.left = `${origin.x}px`;
      letter.style.top = `${origin.y}px`;
      letter.style.setProperty('--fx-dx', `${target.x + spreadX - origin.x}px`);
      letter.style.setProperty('--fx-dy', `${target.y - origin.y}px`);
      letter.style.animationDelay = `${i * 70}ms`;
      root.append(letter);
      globalThis.setTimeout(() => letter.remove(), 680 + i * 70);
    }
    return;
  }

  if (definitionId === 'hist_os_rajd_akinci') {
    // Dust raid cloud + powder sparks
    const dest = target ?? origin;
    spawnOrderParticles(root, dest.x, dest.y, 12, 'fx-dust', 620);
    const enemyMeter = root.querySelector<HTMLElement>(
      opponent === 'ai' ? '.top-hud .powder-meter' : '#hudPowderPill',
    );
    const ownMeter = root.querySelector<HTMLElement>(
      owner === 'player' ? '#hudPowderPill' : '.top-hud .powder-meter',
    );
    if (enemyMeter && ownMeter) {
      const fromR = enemyMeter.getBoundingClientRect();
      const toR = ownMeter.getBoundingClientRect();
      const fromX = fromR.left + fromR.width / 2 - rootBounds.left;
      const fromY = fromR.top + fromR.height / 2 - rootBounds.top;
      const toX = toR.left + toR.width / 2 - rootBounds.left;
      const toY = toR.top + toR.height / 2 - rootBounds.top;
      for (let i = 0; i < 4; i++) {
        const spark = document.createElement('span');
        spark.className = 'order-fx-raid-spark';
        spark.setAttribute('aria-hidden', 'true');
        spark.style.left = `${fromX}px`;
        spark.style.top = `${fromY}px`;
        spark.style.setProperty('--fx-dx', `${toX - fromX}px`);
        spark.style.setProperty('--fx-dy', `${toY - fromY}px`);
        spark.style.animationDelay = `${i * 55}ms`;
        root.append(spark);
        globalThis.setTimeout(() => spark.remove(), 580 + i * 55);
      }
    }
    return;
  }

  if (definitionId === 'hist_nt_falszywy_odwrot' && targetRow) {
    const lane = root.querySelector<HTMLElement>(
      `.lane[data-side="${owner}"][data-row="${targetRow}"]`,
    );
    if (!lane) return;
    lane.classList.add('order-fx-retreat-wave');
    const r = lane.getBoundingClientRect();
    spawnOrderParticles(
      root,
      r.left + r.width * 0.5 - rootBounds.left,
      r.top + r.height * 0.5 - rootBounds.top,
      10,
      'fx-gold',
      620,
    );
    globalThis.setTimeout(() => lane.classList.remove('order-fx-retreat-wave'), 720);
  }
}

export function animateHiddenOrderEvents(
  root: HTMLElement,
  events: readonly BattleEvent[],
  snapshot: BoardAnimationSnapshot,
  action?: BattleAction,
): void {
  if (events.length === 0) return;
  const reduced = isReducedMotion();
  const rootBounds = root.getBoundingClientRect();

  for (const event of events) {
    if (event.type === 'hidden-order-played') {
      const dest = slotCenter(root, event.actor, rootBounds);
      if (!dest) continue;
      const slot = root.querySelector<HTMLElement>(
        `.hidden-order-slot[data-side="${event.actor}"]`,
      );
      if (slot) {
        slot.classList.add('order-just-placed');
        const counterEl = slot.querySelector<HTMLElement>('.order-counter-badge');
        counterEl?.classList.add('order-counter-drop');
        globalThis.setTimeout(() => {
          slot.classList.remove('order-just-placed');
          counterEl?.classList.remove('order-counter-drop');
        }, reduced ? 240 : 680);
      }
      if (!reduced) {
        const preHandRect =
          event.actor === 'player'
            ? snapshot.preHandRects.get(event.cardUid)
            : undefined;
        const fromPt = preHandRect
          ? {
              x: preHandRect.left + preHandRect.width / 2 - rootBounds.left,
              y: preHandRect.top + preHandRect.height / 2 - rootBounds.top,
            }
          : resolveHandCenter(root, event.actor, rootBounds);
        const flyer = document.createElement('div');
        flyer.className = 'order-play-flight-card';
        flyer.setAttribute('aria-hidden', 'true');
        flyer.style.left = `${fromPt.x}px`;
        flyer.style.top = `${fromPt.y}px`;
        flyer.style.setProperty('--fly-dx', `${dest.x - fromPt.x}px`);
        flyer.style.setProperty('--fly-dy', `${dest.y - fromPt.y}px`);
        flyer.innerHTML = '<span class="order-flight-seal"></span>';
        root.append(flyer);
        globalThis.setTimeout(() => {
          flyer.remove();
          spawnOrderParticles(root, dest.x, dest.y, 8, 'fx-dust', 420);
        }, 560);
      }
    } else if (event.type === 'hidden-order-ticked') {
      const slot = root.querySelector<HTMLElement>(
        `.hidden-order-slot[data-side="${event.owner}"]`,
      );
      if (!slot) continue;
      slot.classList.add('order-slot-tick-pulse');
      const counterEl = slot.querySelector<HTMLElement>('.order-counter-badge');
      counterEl?.classList.add('order-counter-flip');
      globalThis.setTimeout(() => {
        slot.classList.remove('order-slot-tick-pulse');
        counterEl?.classList.remove('order-counter-flip');
      }, reduced ? 220 : 520);
    } else if (event.type === 'hidden-order-pending') {
      const def = cardDefinitions.get(event.definitionId);
      const slot = root.querySelector<HTMLElement>(
        `.hidden-order-slot[data-side="${event.owner}"]`,
      );
      const center = slotCenter(root, event.owner, rootBounds);
      slot?.classList.add('order-slot-activating');
      if (center && !reduced) {
        const art = getOptionalGraphicUrl(event.definitionId);
        const flipCard = document.createElement('div');
        flipCard.className = 'order-reveal-burst order-flip-500';
        flipCard.setAttribute('aria-hidden', 'true');
        flipCard.style.left = `${center.x}px`;
        flipCard.style.top = `${center.y}px`;
        if (art) {
          const img = document.createElement('img');
          img.src = art;
          img.alt = '';
          flipCard.append(img);
        }
        root.append(flipCard);
        globalThis.setTimeout(() => flipCard.remove(), 740);
      }
      showOrderBanner(
        root,
        `📜 ${def?.name ?? 'Ukryty rozkaz'}`,
        event.owner === 'player' ? 'Wybierz cel na planszy!' : 'Aktywacja rozkazu wroga!',
        'order',
        800,
      );
      globalThis.setTimeout(() => slot?.classList.remove('order-slot-activating'), 850);
    } else if (event.type === 'hidden-order-activated') {
      const def = cardDefinitions.get(event.definitionId);
      const center = slotCenter(root, event.owner, rootBounds);
      showOrderBanner(
        root,
        `📜 ${def?.name ?? 'Ukryty rozkaz'}`,
        'Rozkaz aktywowany!',
        'order',
        800,
      );
      if (center && !reduced) {
        const art = getOptionalGraphicUrl(event.definitionId);
        const reveal = document.createElement('div');
        reveal.className = 'order-reveal-burst';
        reveal.setAttribute('aria-hidden', 'true');
        reveal.style.left = `${center.x}px`;
        reveal.style.top = `${center.y}px`;
        if (art) {
          const img = document.createElement('img');
          img.src = art;
          img.alt = '';
          reveal.append(img);
        }
        root.append(reveal);
        spawnOrderParticles(root, center.x, center.y, 12, 'fx-gold', 560);
        globalThis.setTimeout(() => reveal.remove(), 760);
      }
      spawnOrderEffectVisual(
        root,
        rootBounds,
        event.owner,
        event.definitionId,
        event.targetRow,
        event.targetCardUid,
        snapshot,
      );
    } else if (event.type === 'hidden-order-bluff-returned') {
      const center = slotCenter(root, event.owner, rootBounds);
      showOrderBanner(
        root,
        '🎭 Pusty rozkaz',
        'Blef wraca na rękę właściciela',
        'bluff',
        800,
      );
      if (center && !reduced) {
        const handPt = resolveHandCenter(root, event.owner, rootBounds);
        const flyer = document.createElement('div');
        flyer.className = 'order-bluff-return-flight';
        flyer.setAttribute('aria-hidden', 'true');
        flyer.style.left = `${center.x}px`;
        flyer.style.top = `${center.y}px`;
        flyer.style.setProperty('--fly-dx', `${handPt.x - center.x}px`);
        flyer.style.setProperty('--fly-dy', `${handPt.y - center.y}px`);
        flyer.innerHTML = '<span class="order-flight-seal"></span>';
        root.append(flyer);
        globalThis.setTimeout(() => flyer.remove(), 680);
      }
    } else if (event.type === 'hidden-order-fizzled') {
      const def = cardDefinitions.get(event.definitionId);
      showOrderBanner(
        root,
        `📜 ${def?.name ?? 'Ukryty rozkaz'}`,
        'Rozkaz bez celu przepada',
        'bluff',
        780,
      );
    } else if (event.type === 'hidden-order-damaged') {
      const delay = action?.type === 'FIRE_ARTILLERY' ? 420 : 0;
      const run = () => {
        const slot = root.querySelector<HTMLElement>(
          `.hidden-order-slot[data-side="${event.target}"]`,
        );
        const center = slotCenter(root, event.target, rootBounds);
        if (slot) {
          slot.classList.add('order-slot-hit');
          globalThis.setTimeout(
            () => slot.classList.remove('order-slot-hit'),
            reduced ? 260 : 520,
          );
        }
        if (center) {
          const badge = document.createElement('span');
          badge.className = 'board-float-badge float-damage';
          badge.setAttribute('aria-hidden', 'true');
          badge.textContent = `-${event.amount} Wytrz.`;
          badge.style.left = `${center.x}px`;
          badge.style.top = `${center.y - 10}px`;
          root.append(badge);
          globalThis.setTimeout(() => badge.remove(), reduced ? 480 : 840);
          spawnOrderParticles(root, center.x, center.y, 8, 'fx-dust', 460);
        }
      };
      if (delay > 0) globalThis.setTimeout(run, delay);
      else run();
    } else if (event.type === 'hidden-order-destroyed') {
      const delay = event.reason === 'artillery' ? 440 : 120;
      const run = () => {
        const def = cardDefinitions.get(event.definitionId);
        const center = slotCenter(root, event.target, rootBounds);
        showOrderBanner(
          root,
          event.isBluff ? '🎭 Zniszczono Pusty rozkaz!' : `💥 Zniszczono: ${def?.name ?? 'Rozkaz'}`,
          `${def?.name ?? 'Karta'} trafia na cmentarz`,
          'bluff',
          850,
        );
        if (center && !reduced) {
          const art = getOptionalGraphicUrl(event.definitionId);
          for (const half of ['left', 'right'] as const) {
            const shard = document.createElement('div');
            shard.className = `order-split-shard order-split-${half}`;
            shard.setAttribute('aria-hidden', 'true');
            shard.style.left = `${center.x}px`;
            shard.style.top = `${center.y}px`;
            if (art) {
              const img = document.createElement('img');
              img.src = art;
              img.alt = '';
              shard.append(img);
            }
            root.append(shard);
            globalThis.setTimeout(() => shard.remove(), 740);
          }
          spawnOrderParticles(root, center.x, center.y, 12, 'fx-smoke', 680);
        }
      };
      if (delay > 0) globalThis.setTimeout(run, delay);
      else run();
    } else if (event.type === 'hidden-order-recon') {
      if (event.outcome === 'no-order') continue;
      const slot = root.querySelector<HTMLElement>(
        `.hidden-order-slot[data-side="${event.target}"]`,
      );
      const center = slotCenter(root, event.target, rootBounds);
      if (slot) {
        slot.classList.add('order-slot-recon-green');
        globalThis.setTimeout(
          () => slot.classList.remove('order-slot-recon-green'),
          reduced ? 340 : 820,
        );
      }
      if (center) {
        const eye = document.createElement('span');
        eye.className = 'order-recon-eye-pop';
        eye.setAttribute('aria-hidden', 'true');
        eye.textContent = '👁️';
        eye.style.left = `${center.x}px`;
        eye.style.top = `${center.y - 16}px`;
        root.append(eye);
        globalThis.setTimeout(() => eye.remove(), reduced ? 420 : 820);
        if (event.outcome === 'order-revealed') {
          const plus = document.createElement('span');
          plus.className = 'board-float-badge float-boost';
          plus.setAttribute('aria-hidden', 'true');
          plus.textContent = '+1 licznik';
          plus.style.left = `${center.x + 18}px`;
          plus.style.top = `${center.y - 6}px`;
          root.append(plus);
          globalThis.setTimeout(() => plus.remove(), reduced ? 480 : 860);
        }
      }
      if (event.outcome === 'order-revealed' && event.actor === 'player' && event.definitionId) {
        const def = cardDefinitions.get(event.definitionId);
        showOrderBanner(
          root,
          `👁️ Zwiad odkrył: ${def?.name ?? 'Rozkaz'}`,
          `Licznik +1 (${event.newCounter ?? 0}) · +1 Proch`,
          'recon',
          850,
        );
      }
    }
  }
}
