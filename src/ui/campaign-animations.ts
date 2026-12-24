import { playCampaignSfx, type CampaignSfxKind } from '../audio/sfx';
import type { CampaignFactionId } from '../game/campaign';
import { getOptionalGraphicUrl } from './artwork';

/** Figurka jednostki maszerującej armii każdej nacji. */
export const campaignUnitArt: Record<CampaignFactionId, string> = {
  poland: 'pl_husaria',
  spain: 'es_konkwistador',
  france: 'fr_muszkieter_krolewski',
  ottoman: 'os_janczar',
  barbarian: 'br_hajduk',
};

export const campaignUnitName: Record<CampaignFactionId, string> = {
  poland: 'Husarz',
  spain: 'Konkwistador',
  france: 'Muszkieter',
  ottoman: 'Janczar',
  barbarian: 'Zbójca',
};

export type CampaignAnimationKind =
  | 'march'
  | 'battle'
  | 'siege'
  | 'victory'
  | 'defeat'
  | 'truce'
  | 'endYear';

const animationIcon: Record<CampaignAnimationKind, string> = {
  march: '🐎',
  battle: '⚔️',
  siege: '🏰',
  victory: '🏆',
  defeat: '💀',
  truce: '🕊️',
  endYear: '📅',
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Pełnoekranowa animacja wydarzenia kampanii z figurkami jednostek
 * i efektem dźwiękowym. Rozwiązuje się po zakończeniu animacji.
 */
export function showCampaignAnimation(
  kind: CampaignAnimationKind,
  title: string,
  subtitle: string,
  factions: CampaignFactionId[] = [],
  durationMs = 1150,
): Promise<void> {
  playCampaignSfx(kind as CampaignSfxKind);
  if (typeof document === 'undefined') return Promise.resolve();
  const reduced = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;
  const overlay = document.createElement('div');
  overlay.className = `campaign-animation is-${kind}`;
  overlay.setAttribute('role', 'status');
  const figures = factions
    .map((factionId, index) => {
      const art = getOptionalGraphicUrl(campaignUnitArt[factionId]);
      return `<span class="campaign-animation-figure side-${index === 0 ? 'left' : 'right'}" title="${escapeHtml(campaignUnitName[factionId])}">${
        art
          ? `<img src="${escapeHtml(art)}" alt="${escapeHtml(campaignUnitName[factionId])}">`
          : animationIcon[kind]
      }<small>${escapeHtml(campaignUnitName[factionId])}</small></span>`;
    })
    .join(
      kind === 'battle' || kind === 'siege'
        ? '<span class="campaign-animation-clash">⚔️</span>'
        : '',
    );
  overlay.innerHTML = `<div class="campaign-animation-card">
    <div class="campaign-animation-figures">${figures || `<span class="campaign-animation-icon">${animationIcon[kind]}</span>`}</div>
    <strong>${escapeHtml(title)}</strong>
    <span>${escapeHtml(subtitle)}</span>
  </div>`;
  document.body.append(overlay);
  const wait = reduced ? 250 : durationMs;
  return new Promise((resolve) => {
    window.setTimeout(() => {
      overlay.classList.add('is-leaving');
      window.setTimeout(() => {
        overlay.remove();
        resolve();
      }, reduced ? 30 : 220);
    }, wait);
  });
}
