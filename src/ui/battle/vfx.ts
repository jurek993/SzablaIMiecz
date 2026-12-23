import type { BattleEvent, PlayerId } from '../../game/battle';
import { getBattleBannerQueue } from '../toast-queue';

export function animateArtilleryShot(
  root: HTMLElement,
  sourceUid: string,
  targetUid: string | null,
  options?: {
    intercepted?: boolean;
    directFortification?: boolean;
    directHiddenOrder?: boolean;
    targetSide?: PlayerId;
  },
): void {
  const targetSide = options?.targetSide ?? 'ai';
  const source = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(sourceUid)}"]`);
  const target = options?.directFortification
    ? root.querySelector<HTMLElement>(`.fortification-slot[data-side="${targetSide}"]`)
    : options?.directHiddenOrder
      ? root.querySelector<HTMLElement>(`.hidden-order-slot[data-side="${targetSide}"]`)
      : targetUid
        ? root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(targetUid)}"]`)
        : null;
  if (!source || !target) return;
  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const rootBounds = root.getBoundingClientRect();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const targetHalf = root.querySelector<HTMLElement>(targetSide === 'ai' ? '#enemyHalf' : '#playerHalf');
  const domeTopY = targetHalf ? targetHalf.getBoundingClientRect().top + 14 : to.top;
  const impactX = to.left + to.width / 2 - rootBounds.left;
  const impactY = options?.intercepted
    ? Math.max(domeTopY - rootBounds.top, to.top - rootBounds.top - 10)
    : to.top + to.height / 2 - rootBounds.top;

  if (!reduced) {
    const impact = document.createElement('span');
    impact.className = options?.intercepted ? 'artillery-impact-puff fort-dome-deflect' : 'artillery-impact-puff';
    impact.style.left = `${impactX}px`;
    impact.style.top = `${impactY}px`;
    window.setTimeout(() => {
      root.append(impact);
      window.setTimeout(() => impact.remove(), 460);
    }, options?.intercepted ? 420 : 620);
  }

  if (!reduced) {
    const projectile = document.createElement('span');
    projectile.className = options?.intercepted ? 'artillery-projectile fort-projectile-intercept' : 'artillery-projectile';
    const startX = from.left + from.width * 0.72 - rootBounds.left;
    const startY = from.top + from.height * 0.42 - rootBounds.top;
    projectile.style.left = `${startX}px`;
    projectile.style.top = `${startY}px`;
    const deltaX = impactX - startX;
    const deltaY = impactY - startY;
    projectile.style.setProperty('--shot-x', `${deltaX}px`);
    projectile.style.setProperty('--shot-y', `${deltaY}px`);
    projectile.style.setProperty('--shot-mid-x', `${deltaX / 2}px`);
    projectile.style.setProperty('--shot-mid-y', `${deltaY / 2 - 72}px`);
    projectile.style.setProperty('--shot-angle', `${Math.atan2(deltaY, deltaX)}rad`);
    window.setTimeout(() => {
      root.append(projectile);
      window.setTimeout(() => projectile.remove(), options?.intercepted ? 680 : 780);
    }, 0);
  }
  window.setTimeout(() => {
    const currentSource = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(sourceUid)}"]`);
    currentSource?.classList.add('artillery-recoil', 'artillery-smoke');
    if (reduced && !options?.intercepted && targetUid) {
      const currentTarget = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(targetUid)}"]`);
      currentTarget?.classList.add('artillery-hit');
      window.setTimeout(() => currentTarget?.classList.remove('artillery-hit'), 500);
    }
    window.setTimeout(() => {
      currentSource?.classList.remove('artillery-recoil', 'artillery-smoke');
    }, reduced ? 500 : 1000);
  }, 50);
}

export function animateFortificationEvents(
  root: HTMLElement,
  events: readonly BattleEvent[],
): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rootBounds = root.getBoundingClientRect();

  for (const event of events) {
    if (event.type === 'fortification-played') {
      const half = root.querySelector<HTMLElement>(event.actor === 'ai' ? '#enemyHalf' : '#playerHalf');
      const slot = root.querySelector<HTMLElement>(`.fortification-slot[data-side="${event.actor}"]`);
      const dome = half?.querySelector<SVGElement>('.fortification-dome');
      slot?.classList.add('fort-just-played');
      dome?.classList.add('fort-dome-draw');
      window.setTimeout(() => {
        slot?.classList.remove('fort-just-played');
        dome?.classList.remove('fort-dome-draw');
      }, reduced ? 200 : 600);
    } else if (event.type === 'fortification-damaged') {
      const half = root.querySelector<HTMLElement>(event.target === 'ai' ? '#enemyHalf' : '#playerHalf');
      const slot = root.querySelector<HTMLElement>(`.fortification-slot[data-side="${event.target}"]`);
      const dome = half?.querySelector<SVGElement>('.fortification-dome');
      if (dome) {
        dome.classList.add('fort-dome-ripple');
        window.setTimeout(() => dome.classList.remove('fort-dome-ripple'), reduced ? 200 : 650);
      }
      if (slot) {
        slot.classList.add('fort-slot-hit');
        const rect = slot.getBoundingClientRect();
        const badge = document.createElement('span');
        badge.className = 'fort-float-text fort-dmg-float';
        badge.textContent = `-${event.amount}`;
        badge.style.left = `${rect.left + rect.width / 2 - rootBounds.left}px`;
        badge.style.top = `${rect.top - rootBounds.top}px`;
        root.append(badge);
        window.setTimeout(() => {
          badge.remove();
          slot.classList.remove('fort-slot-hit');
        }, reduced ? 450 : 680);
      }
      if (event.areaEffect && half && !reduced) {
        const wave = document.createElement('span');
        wave.className = 'fort-aoe-wave';
        const rect = half.getBoundingClientRect();
        wave.style.left = `${rect.left - rootBounds.left}px`;
        wave.style.top = `${rect.top - rootBounds.top}px`;
        wave.style.width = `${rect.width}px`;
        wave.style.height = `${rect.height}px`;
        root.append(wave);
        window.setTimeout(() => wave.remove(), 650);
      }
    } else if (event.type === 'fortification-destroyed') {
      const half = root.querySelector<HTMLElement>(event.target === 'ai' ? '#enemyHalf' : '#playerHalf');
      const slot = root.querySelector<HTMLElement>(`.fortification-slot[data-side="${event.target}"]`);
      if (half && !reduced) {
        const rect = half.getBoundingClientRect();
        const shatter = document.createElement('div');
        shatter.className = 'fort-shatter-overlay';
        shatter.style.left = `${rect.left - rootBounds.left}px`;
        shatter.style.top = `${rect.top - rootBounds.top}px`;
        shatter.style.width = `${rect.width}px`;
        shatter.style.height = `${rect.height}px`;
        shatter.innerHTML = `<svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true"><path class="fort-crack" vector-effect="non-scaling-stroke" d="M100,10 L75,45 L50,80 M100,10 L130,40 L165,75 M100,10 L96,60 L115,90"/></svg><span class="fort-shard s1"></span><span class="fort-shard s2"></span><span class="fort-shard s3"></span><span class="fort-shard s4"></span>`;
        root.append(shatter);
        window.setTimeout(() => shatter.remove(), 880);
      }
      if (slot && !reduced) {
        const rect = slot.getBoundingClientRect();
        const smoke = document.createElement('span');
        smoke.className = 'fort-destroy-smoke';
        smoke.style.left = `${rect.left + rect.width / 2 - rootBounds.left}px`;
        smoke.style.top = `${rect.top + rect.height / 2 - rootBounds.top}px`;
        root.append(smoke);
        window.setTimeout(() => smoke.remove(), 880);
      }
      if (event.definitionId === 'hist_pl_jasna_gora') {
        const closeLane = half?.querySelector<HTMLElement>('.lane[data-row="close"]');
        if (closeLane) {
          closeLane.classList.add('fort-jasna-morale-flash');
          const rect = closeLane.getBoundingClientRect();
          const label = document.createElement('span');
          label.className = 'fort-float-text fort-morale-float';
          label.textContent = 'Morale +1';
          label.style.left = `${rect.left + rect.width / 2 - rootBounds.left}px`;
          label.style.top = `${rect.top + rect.height / 2 - rootBounds.top}px`;
          root.append(label);
          window.setTimeout(() => {
            label.remove();
            closeLane.classList.remove('fort-jasna-morale-flash');
          }, reduced ? 450 : 850);
        }
      }
      if (event.definitionId === 'hist_os_tabor_janczarski' && slot && !reduced) {
        const retaliationDmg = events.find(
          (candidate): candidate is Extract<BattleEvent, { type: 'damage-applied' }> =>
            candidate.type === 'damage-applied' &&
            candidate.actor === event.target &&
            candidate.row === 'close',
        );
        if (retaliationDmg) {
          const targetEl = root.querySelector<HTMLElement>(
            `.board-card[data-card-uid="${CSS.escape(retaliationDmg.cardUid)}"]`,
          );
          if (targetEl) {
            const fromRect = slot.getBoundingClientRect();
            const toRect = targetEl.getBoundingClientRect();
            const proj = document.createElement('span');
            proj.className = 'artillery-projectile fort-retaliation-projectile';
            const sx = fromRect.left + fromRect.width / 2 - rootBounds.left;
            const sy = fromRect.top + fromRect.height / 2 - rootBounds.top;
            const dx = toRect.left + toRect.width / 2 - rootBounds.left - sx;
            const dy = toRect.top + toRect.height / 2 - rootBounds.top - sy;
            proj.style.left = `${sx}px`;
            proj.style.top = `${sy}px`;
            proj.style.setProperty('--shot-x', `${dx}px`);
            proj.style.setProperty('--shot-y', `${dy}px`);
            proj.style.setProperty('--shot-mid-x', `${dx / 2}px`);
            proj.style.setProperty('--shot-mid-y', `${dy / 2 - 40}px`);
            proj.style.setProperty('--shot-angle', `${Math.atan2(dy, dx)}rad`);
            root.append(proj);
            window.setTimeout(() => proj.remove(), 680);
          }
        }
      }
    } else if (event.type === 'fortification-regenerated') {
      const slot = root.querySelector<HTMLElement>(`.fortification-slot[data-side="${event.actor}"]`);
      if (slot) {
        slot.classList.add('fort-regen-flash');
        const rect = slot.getBoundingClientRect();
        const label = document.createElement('span');
        label.className = 'fort-float-text fort-regen-float';
        label.textContent = '+1 Obrony';
        label.style.left = `${rect.left + rect.width / 2 - rootBounds.left}px`;
        label.style.top = `${rect.top - rootBounds.top}px`;
        root.append(label);
        window.setTimeout(() => {
          label.remove();
          slot.classList.remove('fort-regen-flash');
        }, reduced ? 450 : 750);
      }
    }
  }
}

export function animateLogisticsExplosion(
  root: HTMLElement,
  event: Extract<BattleEvent, { type: 'logistics-exploded' }>,
  sourceRect: DOMRect,
  targetRects: Map<string, DOMRect>,
  sourceSnapshot: HTMLElement | null,
  delay = 0,
): void {
  const start = () => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const overlay = document.createElement('div');
    overlay.className = 'logistics-explosion-overlay';
    if (sourceSnapshot) {
      sourceSnapshot.classList.add('logistics-explosion-card');
      sourceSnapshot.style.left = `${sourceRect.left}px`;
      sourceSnapshot.style.top = `${sourceRect.top}px`;
      sourceSnapshot.style.width = `${sourceRect.width}px`;
      sourceSnapshot.style.height = `${sourceRect.height}px`;
      overlay.append(sourceSnapshot);
    }
    if (!reduced) {
      const flash = document.createElement('span');
      flash.className = 'logistics-explosion-flash';
      flash.style.left = `${sourceRect.left + sourceRect.width / 2}px`;
      flash.style.top = `${sourceRect.top + sourceRect.height / 2}px`;
      overlay.append(flash);
      const ring = document.createElement('span');
      ring.className = 'logistics-explosion-ring';
      ring.style.left = `${sourceRect.left + sourceRect.width / 2}px`;
      ring.style.top = `${sourceRect.top + sourceRect.height / 2}px`;
      ring.style.setProperty('--ring-width', `${Math.max(sourceRect.width * 4, 120)}px`);
      ring.style.setProperty('--ring-height', `${Math.max(sourceRect.height * 1.8, 84)}px`);
      overlay.append(ring);
      for (let index = 0; index < 12; index += 1) {
        const spark = document.createElement('i');
        const angle = (Math.PI * 2 * index) / 12;
        const distance = 40 + (index % 4) * 10;
        spark.className = 'logistics-explosion-spark';
        spark.style.left = `${sourceRect.left + sourceRect.width / 2}px`;
        spark.style.top = `${sourceRect.top + sourceRect.height / 2}px`;
        spark.style.setProperty('--spark-x', `${Math.cos(angle) * distance}px`);
        spark.style.setProperty('--spark-y', `${Math.sin(angle) * distance}px`);
        overlay.append(spark);
      }
      const smoke = document.createElement('span');
      smoke.className = 'logistics-explosion-smoke';
      smoke.style.left = `${sourceRect.left + sourceRect.width / 2}px`;
      smoke.style.top = `${sourceRect.top + sourceRect.height / 2}px`;
      smoke.style.setProperty('--smoke-width', `${sourceRect.width * 1.5}px`);
      smoke.style.setProperty('--smoke-height', `${sourceRect.height * 1.5}px`);
      overlay.append(smoke);
    }
    for (const uid of event.targets) {
      const rect = targetRects.get(uid);
      const card = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(uid)}"]`);
      card?.classList.add('logistics-explosion-hit');
      if (!rect) continue;
      const damage = document.createElement('strong');
      damage.className = 'logistics-explosion-damage';
      damage.textContent = `-${event.damage}`;
      damage.style.left = `${rect.left + rect.width / 2}px`;
      damage.style.top = `${rect.top + rect.height / 2}px`;
      overlay.append(damage);
    }
    if (event.fireReset) {
      root.querySelectorAll('.fire-token.loaded').forEach((token) => token.classList.add('fire-going-out'));
    }
    root.append(overlay);
    window.setTimeout(() => {
      overlay.remove();
      root.querySelectorAll('.logistics-explosion-hit,.fire-going-out').forEach((element) => element.classList.remove('logistics-explosion-hit', 'fire-going-out'));
    }, reduced ? 500 : 900);
  };
  if (delay > 0) window.setTimeout(start, delay);
  else start();
}

export function showBattleActionToast(
  root: HTMLElement,
  side: PlayerId | 'round',
  icon: string,
  text: string,
): void {
  getBattleBannerQueue(root).enqueue({
    kind: 'toast',
    side,
    icon,
    title: text,
    durationMs: 1800,
  });
}

export function animateScoreCounters(
  root: HTMLElement,
  preScores: ReadonlyMap<string, number>,
): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.querySelectorAll<HTMLElement>('[data-score][id]').forEach((el) => {
    const target = Number(el.dataset.score);
    const prev = preScores.get(el.id);
    if (prev === undefined || !Number.isFinite(target) || prev === target) return;
    el.classList.add('score-ticking');
    if (reduced) {
      window.setTimeout(() => el.classList.remove('score-ticking'), 480);
      return;
    }
    const start = performance.now();
    const duration = 450;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = Math.round(prev + (target - prev) * eased);
      el.textContent = String(current);
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = String(target);
        el.classList.remove('score-ticking');
      }
    };
    requestAnimationFrame(step);
  });
}

export function spawnCardFlightAnimation(
  root: HTMLElement,
  rootBounds: DOMRect,
  fromRect: { left: number; top: number; width: number; height: number },
  targetEl: HTMLElement,
  isAi: boolean,
): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const toRect = targetEl.getBoundingClientRect();
  const flyer = targetEl.cloneNode(true) as HTMLElement;
  flyer.classList.remove('just-landed', 'ai-just-landed');
  flyer.classList.add('card-flight-ghost');
  flyer.removeAttribute('data-action');
  flyer.removeAttribute('data-card-uid');
  flyer.setAttribute('aria-hidden', 'true');
  // AI cards always fly at board-card size, never enlarged across rows
  const w = isAi ? toRect.width : Math.min(fromRect.width || toRect.width, toRect.width * 1.15);
  const h = isAi ? toRect.height : Math.min(fromRect.height || toRect.height, toRect.height * 1.15);
  const startX = fromRect.left - rootBounds.left;
  const startY = fromRect.top - rootBounds.top;
  const endX = toRect.left - rootBounds.left;
  const endY = toRect.top - rootBounds.top;
  flyer.style.left = `${startX}px`;
  flyer.style.top = `${startY}px`;
  flyer.style.width = `${w}px`;
  flyer.style.height = `${h}px`;
  flyer.style.setProperty('--flight-dx', `${endX - startX}px`);
  flyer.style.setProperty('--flight-dy', `${endY - startY}px`);
  flyer.style.setProperty('--flight-mid-x', `${(endX - startX) * 0.5}px`);
  flyer.style.setProperty('--flight-mid-y', `${(endY - startY) * 0.5 - 26}px`);
  flyer.style.setProperty('--flight-rot', isAi ? '-3.5deg' : '3.5deg');
  root.append(flyer);

  // Subtle landing dust (max 8 particles)
  window.setTimeout(() => {
    const cx = endX + toRect.width / 2;
    const cy = endY + toRect.height * 0.72;
    for (let i = 0; i < 8; i++) {
      const p = document.createElement('span');
      p.className = 'fx-particle fx-dust';
      p.setAttribute('aria-hidden', 'true');
      const angle = (Math.PI * 2 * i) / 8;
      const dist = 14 + (i % 3) * 8;
      p.style.left = `${cx}px`;
      p.style.top = `${cy}px`;
      p.style.setProperty('--px', `${Math.cos(angle) * dist}px`);
      p.style.setProperty('--py', `${Math.sin(angle) * dist}px`);
      root.append(p);
      window.setTimeout(() => p.remove(), 420);
    }
  }, 340);

  window.setTimeout(() => flyer.remove(), 430);
}

export function spawnBoardFloatBadge(
  root: HTMLElement,
  x: number,
  y: number,
  text: string,
  toneClass: string,
  delayMs = 0,
): void {
  const spawn = () => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const badge = document.createElement('span');
    badge.className = `board-float-badge ${toneClass}`;
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = text;
    badge.style.left = `${x}px`;
    badge.style.top = `${y}px`;
    root.append(badge);
    window.setTimeout(() => badge.remove(), reduced ? 520 : 900);
  };
  if (delayMs > 0) window.setTimeout(spawn, delayMs);
  else spawn();
}

export function spawnDamageTracer(
  root: HTMLElement,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const length = Math.hypot(dx, dy);
  if (length < 16) return;
  const tracer = document.createElement('span');
  tracer.className = 'damage-tracer';
  tracer.setAttribute('aria-hidden', 'true');
  tracer.style.left = `${fromX}px`;
  tracer.style.top = `${fromY}px`;
  tracer.style.width = `${length}px`;
  tracer.style.setProperty('--tracer-angle', `${Math.atan2(dy, dx)}rad`);
  root.append(tracer);
  window.setTimeout(() => tracer.remove(), 460);
}

export function spawnFireEmberFlight(
  root: HTMLElement,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  isCharge = false,
): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ember = document.createElement('span');
  ember.className = isCharge
    ? 'fire-ember-flight fire-charge-streak'
    : 'fire-ember-flight';
  ember.setAttribute('aria-hidden', 'true');
  const dx = toX - fromX;
  const dy = toY - fromY;
  ember.style.left = `${fromX}px`;
  ember.style.top = `${fromY}px`;
  ember.style.setProperty('--ember-x', `${dx}px`);
  ember.style.setProperty('--ember-y', `${dy}px`);
  ember.style.setProperty('--ember-mid-x', `${dx / 2}px`);
  ember.style.setProperty('--ember-mid-y', `${dy / 2 - 28}px`);
  ember.style.setProperty('--ember-angle', `${Math.atan2(dy, dx)}rad`);
  root.append(ember);
  window.setTimeout(() => ember.remove(), isCharge ? 540 : 480);
}

export function animateCardStrengthValue(
  cardEl: HTMLElement,
  beforeStr: number | null,
  afterStr: number | null,
  direction: 'up' | 'down',
  reduced: boolean,
): void {
  const strEl = cardEl.querySelector<HTMLElement>('.card-str');
  if (!strEl) return;
  const cls = direction === 'up' ? 'str-pulse-up' : 'str-pulse-down';
  strEl.classList.add(cls);
  window.setTimeout(() => strEl.classList.remove(cls), reduced ? 320 : 520);
  if (
    reduced ||
    beforeStr === null ||
    afterStr === null ||
    beforeStr === afterStr
  ) {
    return;
  }
  const duration = 260;
  const start = performance.now();
  strEl.textContent = String(beforeStr);
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    strEl.textContent = String(Math.round(beforeStr + (afterStr - beforeStr) * eased));
    if (t < 1) {
      window.requestAnimationFrame(step);
    } else {
      strEl.textContent = String(afterStr);
    }
  };
  window.requestAnimationFrame(step);
}

export function animateRowReflow(
  root: HTMLElement,
  preBoardRects: ReadonlyMap<string, DOMRect>,
  reduced: boolean,
): void {
  if (reduced) return;
  root.querySelectorAll<HTMLElement>('.board-card[data-card-uid]').forEach((cardEl) => {
    const uid = cardEl.dataset.cardUid;
    if (!uid) return;
    const prev = preBoardRects.get(uid);
    if (!prev) return;
    const next = cardEl.getBoundingClientRect();
    const dx = prev.left - next.left;
    const dy = prev.top - next.top;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    cardEl.style.transition = 'none';
    cardEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    cardEl.getBoundingClientRect();
    cardEl.style.transition = 'transform 220ms ease-out';
    cardEl.style.transform = 'translate3d(0, 0, 0)';
    window.setTimeout(() => {
      cardEl.style.transition = '';
      cardEl.style.transform = '';
    }, 240);
  });
}

export function spawnDeathSmoke(
  root: HTMLElement,
  rootBounds: DOMRect,
  rect: DOMRect,
  delayMs: number,
): void {
  const start = () => {
    const smoke = document.createElement('div');
    smoke.className = 'unit-death-smoke';
    smoke.setAttribute('aria-hidden', 'true');
    smoke.style.left = `${rect.left + rect.width / 2 - rootBounds.left}px`;
    smoke.style.top = `${rect.top + rect.height / 2 - rootBounds.top}px`;
    root.append(smoke);
    window.setTimeout(() => smoke.remove(), 620);
  };
  if (delayMs > 0) window.setTimeout(start, delayMs);
  else start();
}

export function spawnReviveFlight(
  root: HTMLElement,
  rootBounds: DOMRect,
  fromRect: { left: number; top: number; width: number; height: number },
  targetEl: HTMLElement,
  reduced: boolean,
): void {
  if (reduced) {
    targetEl.classList.add('unit-revived-glow');
    window.setTimeout(() => targetEl.classList.remove('unit-revived-glow'), 700);
    return;
  }
  const toRect = targetEl.getBoundingClientRect();
  if (toRect.width === 0 || toRect.height === 0) return;

  // Smoke & golden flash at destination
  const smoke = document.createElement('div');
  smoke.className = 'revive-smoke-burst';
  smoke.setAttribute('aria-hidden', 'true');
  smoke.style.left = `${toRect.left + toRect.width / 2 - rootBounds.left}px`;
  smoke.style.top = `${toRect.top + toRect.height / 2 - rootBounds.top}px`;
  root.append(smoke);
  window.setTimeout(() => smoke.remove(), 700);

  const ghost = targetEl.cloneNode(true) as HTMLElement;
  ghost.classList.remove('just-landed', 'ai-just-landed');
  ghost.classList.add('card-revive-flight');
  ghost.removeAttribute('data-action');
  ghost.removeAttribute('data-card-uid');
  ghost.setAttribute('aria-hidden', 'true');
  const startX = fromRect.left - rootBounds.left;
  const startY = fromRect.top - rootBounds.top;
  const endX = toRect.left - rootBounds.left;
  const endY = toRect.top - rootBounds.top;
  ghost.style.left = `${endX}px`;
  ghost.style.top = `${endY}px`;
  ghost.style.width = `${toRect.width}px`;
  ghost.style.height = `${toRect.height}px`;
  ghost.style.transform = `translate3d(${startX - endX}px, ${startY - endY}px, 0) scale(0.84)`;
  ghost.style.opacity = '0.92';
  root.append(ghost);

  targetEl.style.opacity = '0';
  ghost.getBoundingClientRect();
  ghost.style.transition = 'transform 320ms ease-out, opacity 320ms ease-out';
  ghost.style.transform = 'translate3d(0, 0, 0) scale(1.05)';
  ghost.style.opacity = '1';

  window.setTimeout(() => {
    ghost.remove();
    targetEl.style.opacity = '';
    targetEl.classList.add('unit-revived-land', 'unit-revived-glow');
    window.setTimeout(() => {
      targetEl.classList.remove('unit-revived-land', 'unit-revived-glow');
    }, 520);
  }, 320);
}

