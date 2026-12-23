import { FACTION_DEFINITIONS } from '../content/factions';
import type {
  BattleState,
  PlayerId,
  ReconCardType,
  ReconResult,
} from '../game/battle';
import { getGraphicUrl } from './artwork';

export const RECON_FACTION_SUBTITLES: Record<string, string> = {
  poland: 'Podjazd',
  france: 'Avant-garde',
  spain: 'Descubierta',
  ottoman: 'Akın',
  barbarian: 'Zwiad',
};

export function getReconFactionSubtitle(factionId: string): string {
  return RECON_FACTION_SUBTITLES[factionId] ?? 'Zwiad';
}

export function getReconCardTypeLabel(cardType: ReconCardType): string {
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

function isReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== 'function') return false;
  return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] ?? character;
  });
}

function spawnReconDust(
  container: HTMLElement,
  x: number,
  y: number,
  count = 10,
): void {
  if (isReducedMotion()) return;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'recon-dust-particle';
    p.setAttribute('aria-hidden', 'true');
    const angle = (Math.PI * 2 * i) / count + (i % 2 === 0 ? 0.2 : -0.15);
    const dist = 20 + (i % 3) * 14;
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    p.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    p.style.setProperty('--dy', `${Math.sin(angle) * dist - 8}px`);
    container.append(p);
    globalThis.setTimeout(() => p.remove(), 480);
  }
}

export function animateReconCardFromHand(
  root: HTMLElement,
  sourceRect: DOMRect | null,
): void {
  const slot = root.querySelector<HTMLElement>(
    '.recon-slot[data-recon-side="player"] .recon-card-shell',
  );
  if (!slot || !sourceRect) return;
  if (isReducedMotion()) {
    slot.classList.add('recon-reduced-pop');
    return;
  }
  const targetRect = slot.getBoundingClientRect();
  if (targetRect.width === 0 || targetRect.height === 0) return;
  const dx = sourceRect.left + sourceRect.width / 2 - (targetRect.left + targetRect.width / 2);
  const dy = sourceRect.top + sourceRect.height / 2 - (targetRect.top + targetRect.height / 2);

  slot.animate(
    [
      {
        transform: `translate(${dx}px, ${dy}px) scale(0.84) rotate(-6deg)`,
        opacity: 0.72,
      },
      {
        transform: `translate(${dx * 0.35}px, ${dy * 0.35 - 38}px) scale(1.04) rotate(2deg)`,
        opacity: 1,
        offset: 0.58,
      },
      {
        transform: 'translate(0px, 0px) scale(1.05)',
        opacity: 1,
        offset: 0.84,
      },
      {
        transform: 'translate(0px, 0px) scale(1)',
        opacity: 1,
      },
    ],
    {
      duration: 420,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'none',
    },
  );
}

export function animateReconRevealSequence(
  root: HTMLElement,
  result: ReconResult,
): void {
  const overlay = root.querySelector<HTMLElement>('.recon-overlay');
  if (!overlay) return;
  const flipCards = overlay.querySelectorAll<HTMLElement>('.recon-flip-card');
  const coinWrap = overlay.querySelector<HTMLElement>('.recon-coin-stage');
  const comparison = overlay.querySelector<HTMLElement>('.recon-comparison');
  const verdict = overlay.querySelector<HTMLElement>('.recon-verdict');

  if (isReducedMotion()) {
    flipCards.forEach((card) => card.classList.add('is-flipped', 'is-settled'));
    coinWrap?.classList.add('is-coin-done');
    comparison?.classList.add('is-visible');
    verdict?.classList.add('is-visible');
    return;
  }

  // Trigger simultaneous 500ms 3D flip on next animation frame
  globalThis.requestAnimationFrame(() => {
    flipCards.forEach((card) => card.classList.add('is-flipped'));
  });

  // Landing overshoot + dust at 500ms
  globalThis.setTimeout(() => {
    const overlayRect = overlay.getBoundingClientRect();
    flipCards.forEach((card) => {
      card.classList.add('is-settled');
      const rect = card.getBoundingClientRect();
      spawnReconDust(
        overlay,
        rect.left + rect.width / 2 - overlayRect.left,
        rect.top + rect.height / 2 - overlayRect.top,
        10,
      );
    });
    comparison?.classList.add('is-visible');

    if (result.reason === 'coin' && coinWrap) {
      coinWrap.classList.add('is-spinning');
      globalThis.setTimeout(() => {
        coinWrap.classList.remove('is-spinning');
        coinWrap.classList.add('is-coin-done');
        verdict?.classList.add('is-visible');
      }, 900);
    } else {
      globalThis.setTimeout(() => {
        verdict?.classList.add('is-visible');
      }, 140);
    }
  }, 500);
}

export interface ReconExitCardSnapshot {
  side: PlayerId;
  rect: DOMRect;
  clone: HTMLElement;
}

export function captureReconExitSnapshots(
  root: HTMLElement,
): ReconExitCardSnapshot[] {
  const snapshots: ReconExitCardSnapshot[] = [];
  for (const side of ['player', 'ai'] as const) {
    const face = root.querySelector<HTMLElement>(
      `.recon-slot[data-recon-side="${side}"] .recon-flip-front`,
    );
    if (!face) continue;
    const rect = face.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const clone = face.cloneNode(true) as HTMLElement;
    snapshots.push({ side, rect, clone });
  }
  return snapshots;
}

export function animateReconCardsExit(
  root: HTMLElement,
  snapshots: readonly ReconExitCardSnapshot[],
  returnedToHand: boolean,
): void {
  if (snapshots.length === 0 || isReducedMotion()) return;
  const rootRect = root.getBoundingClientRect();

  for (const snap of snapshots) {
    let targetX = rootRect.width * 0.5;
    let targetY = snap.side === 'player' ? rootRect.height - 60 : 40;

    if (returnedToHand) {
      const targetEl =
        snap.side === 'player'
          ? root.querySelector<HTMLElement>('#playerHand')
          : root.querySelector<HTMLElement>('.top-hud');
      if (targetEl) {
        const r = targetEl.getBoundingClientRect();
        targetX = r.left + r.width / 2 - rootRect.left;
        targetY = r.top + r.height / 2 - rootRect.top;
      }
    } else {
      const graveBtn = root.querySelector<HTMLElement>(
        snap.side === 'player'
          ? '.player-bar .grave-pill, .player-bar'
          : '.top-hud .grave-pill, .top-hud',
      );
      if (graveBtn) {
        const r = graveBtn.getBoundingClientRect();
        targetX = r.left + r.width * 0.8 - rootRect.left;
        targetY = r.top + r.height / 2 - rootRect.top;
      }
    }

    const startX = snap.rect.left - rootRect.left;
    const startY = snap.rect.top - rootRect.top;
    const dx = targetX - (startX + snap.rect.width / 2);
    const dy = targetY - (startY + snap.rect.height / 2);

    const ghost = document.createElement('div');
    ghost.className = `recon-exit-ghost${returnedToHand ? ' is-return' : ' is-grave'}`;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.left = `${startX}px`;
    ghost.style.top = `${startY}px`;
    ghost.style.width = `${snap.rect.width}px`;
    ghost.style.height = `${snap.rect.height}px`;
    ghost.append(snap.clone);
    root.append(ghost);

    const arcPeakY = Math.min(0, dy * 0.45) - 46;
    const anim = ghost.animate(
      returnedToHand
        ? [
            { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
            {
              transform: `translate(${dx * 0.55}px, ${arcPeakY}px) scale(0.92)`,
              opacity: 1,
              offset: 0.55,
            },
            {
              transform: `translate(${dx}px, ${dy}px) scale(1.05)`,
              opacity: 0.95,
              offset: 0.85,
            },
            {
              transform: `translate(${dx}px, ${dy}px) scale(0.72)`,
              opacity: 0,
            },
          ]
        : [
            { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
            {
              transform: `translate(${dx * 0.5}px, ${arcPeakY}px) scale(0.84) rotate(${snap.side === 'player' ? -8 : 8}deg)`,
              opacity: 0.85,
              offset: 0.55,
            },
            {
              transform: `translate(${dx}px, ${dy}px) scale(0.45) rotate(${snap.side === 'player' ? -14 : 14}deg)`,
              opacity: 0,
            },
          ],
      {
        duration: 520,
        easing: 'cubic-bezier(0.42, 0, 1, 1)',
        fill: 'forwards',
      },
    );
    anim.onfinish = () => ghost.remove();
    globalThis.setTimeout(() => ghost.remove(), 600);
  }
}

export function showRoundStartBanner(
  root: HTMLElement,
  state: BattleState,
  starter: PlayerId,
): void {
  const existing = root.querySelector('.round-start-banner');
  existing?.remove();

  const playerFaction = FACTION_DEFINITIONS.find(
    (f) => f.id === state.sides.player.factionId,
  );
  const aiFaction = FACTION_DEFINITIONS.find(
    (f) => f.id === state.sides.ai.factionId,
  );
  const playerArt = playerFaction ? getGraphicUrl(playerFaction.heroArt) : '';
  const aiArt = aiFaction ? getGraphicUrl(aiFaction.heroArt) : '';

  const reasonText =
    state.roundStartReason === 'prev-draw'
      ? 'remis poprzedniej rundy'
      : state.roundStartReason === 'prev-winner'
        ? 'zwycięzca poprzedniej rundy'
        : state.roundStartReason === 'defender'
          ? 'obrońca twierdzy'
          : 'wynik rekonesansu';

  const starterHeadline =
    starter === 'player'
      ? `Runda ${state.round}. Zaczynasz, ${reasonText}`
      : `Runda ${state.round}. Zaczyna przeciwnik, ${reasonText}`;

  const banner = document.createElement('div');
  banner.className = `round-start-banner starter-${starter}${isReducedMotion() ? ' reduced-motion' : ''}`;
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  banner.innerHTML = `
    <div class="round-banner-card">
      <div class="round-banner-portraits">
        <div class="round-banner-portrait${starter === 'player' ? ' is-starter' : ''}">
          ${playerArt ? `<img src="${escapeHtml(playerArt)}" alt="${escapeHtml(playerFaction?.name ?? 'Gracz')}">` : ''}
          <span>${escapeHtml(playerFaction?.emblem ?? '⚔️')} Ty</span>
        </div>
        <div class="round-banner-arrow" aria-hidden="true">${starter === 'player' ? '◀' : '▶'}</div>
        <div class="round-banner-portrait${starter === 'ai' ? ' is-starter' : ''}">
          ${aiArt ? `<img src="${escapeHtml(aiArt)}" alt="${escapeHtml(aiFaction?.name ?? 'Przeciwnik')}">` : ''}
          <span>${escapeHtml(aiFaction?.emblem ?? '⚔️')} Wróg</span>
        </div>
      </div>
      <strong class="round-banner-text">${escapeHtml(starterHeadline)}</strong>
    </div>
  `;
  root.append(banner);
  globalThis.setTimeout(() => {
    banner.classList.add('is-leaving');
    globalThis.setTimeout(() => banner.remove(), 350);
  }, isReducedMotion() ? 900 : 2200);
}
