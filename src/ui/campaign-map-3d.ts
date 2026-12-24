import {
  CAMPAIGN_PROVINCES,
  type CampaignProvinceFactionId,
} from '../content/campaign';
import { CAMPAIGN_TERRITORY_GRID } from '../content/campaign-territory-grid';
import {
  campaignTerritoryCells,
  campaignTerritoryColors,
  territoryFactionId,
} from './campaign-territory';

/**
 * Trójwymiarowy stół kampanii.
 *
 * Mapa jest reliefem geograficznym Europy i Azji Mniejszej w stylistyce
 * XVII-wiecznej kartografii: pergaminowa tekstura, atramentowe wybrzeża,
 * łacińskie nazwy mórz, pasma górskie w rzeczywistych położeniach
 * (Pireneje, Alpy, Karpaty, Apeniny, Bałkany, góry Skandynawskie…),
 * morze poniżej poziomu lądu i drewniany cokół stołu wojennego.
 *
 * Logika kampanii pozostaje bez zmian — ten moduł odpowiada wyłącznie
 * za renderowanie, kamerę i projekcję znaczników prowincji.
 */

export interface CampaignMap3dOptions {
  mapArtwork: string;
  ownership: Readonly<Record<string, string | undefined>>;
  availableMoves: ReadonlySet<string>;
  selectedProvinceId: string | undefined;
  playerFactionId: string;
}

export interface CampaignMap3dController {
  destroy(): void;
  setEnabled(enabled: boolean): boolean;
  isEnabled(): boolean;
  resetCamera(): void;
  zoomBy(factor: number): void;
  focusProvince(provinceId: string): void;
}

const MAP_WIDTH = 900;
const MAP_HEIGHT = 600;
const WORLD_WIDTH = 3;
const WORLD_DEPTH = 2;
const SEA_LEVEL = -0.038;

type Vec3 = readonly [number, number, number];

interface Ridge {
  points: readonly (readonly [number, number])[];
  amplitude: number;
  width: number;
}

/** Pasma górskie w znormalizowanych współrzędnych mapy (u: zachód→wschód, v: północ→południe). */
const MOUNTAIN_RIDGES: readonly Ridge[] = [
  // Góry Szkocji i Walii
  { points: [[0.332, 0.355], [0.352, 0.405], [0.345, 0.455]], amplitude: 0.045, width: 0.032 },
  // Góry Skandynawskie
  { points: [[0.548, 0.155], [0.585, 0.245], [0.575, 0.335], [0.555, 0.395]], amplitude: 0.075, width: 0.04 },
  // Pireneje
  { points: [[0.335, 0.725], [0.372, 0.705], [0.408, 0.715]], amplitude: 0.095, width: 0.024 },
  // Góry Kantabryjskie i System Centralny Iberii
  { points: [[0.252, 0.735], [0.315, 0.725]], amplitude: 0.05, width: 0.03 },
  { points: [[0.245, 0.815], [0.325, 0.8]], amplitude: 0.042, width: 0.04 },
  // Masyw Centralny i Wogezy
  { points: [[0.395, 0.675], [0.425, 0.655]], amplitude: 0.05, width: 0.035 },
  { points: [[0.448, 0.615], [0.462, 0.645]], amplitude: 0.04, width: 0.022 },
  // Alpy
  {
    points: [[0.432, 0.705], [0.47, 0.672], [0.515, 0.668], [0.558, 0.682], [0.585, 0.705]],
    amplitude: 0.135,
    width: 0.03,
  },
  // Apeniny
  { points: [[0.522, 0.745], [0.548, 0.81], [0.572, 0.875], [0.588, 0.905]], amplitude: 0.08, width: 0.026 },
  // Sudety i Szumawa
  { points: [[0.528, 0.585], [0.568, 0.6]], amplitude: 0.045, width: 0.028 },
  // Karpaty
  {
    points: [[0.592, 0.618], [0.64, 0.592], [0.688, 0.612], [0.71, 0.66], [0.705, 0.712]],
    amplitude: 0.095,
    width: 0.032,
  },
  // Góry Dynarskie i Bałkany
  { points: [[0.612, 0.725], [0.652, 0.765], [0.688, 0.8]], amplitude: 0.082, width: 0.034 },
  { points: [[0.678, 0.765], [0.728, 0.765], [0.762, 0.79]], amplitude: 0.07, width: 0.03 },
  // Pindos i góry Grecji
  { points: [[0.688, 0.845], [0.708, 0.905]], amplitude: 0.06, width: 0.026 },
  // Wyżyna Anatolijska i Taurus
  { points: [[0.795, 0.845], [0.875, 0.83], [0.94, 0.845]], amplitude: 0.062, width: 0.055 },
  { points: [[0.79, 0.885], [0.87, 0.88]], amplitude: 0.07, width: 0.028 },
  // Kaukaz przy wschodniej krawędzi
  { points: [[0.905, 0.63], [0.962, 0.575]], amplitude: 0.105, width: 0.032 },
  // Atlas przy południowej krawędzi
  { points: [[0.275, 0.972], [0.4, 0.958]], amplitude: 0.06, width: 0.032 },
  // Ural przy wschodniej krawędzi
  { points: [[0.945, 0.3], [0.96, 0.47]], amplitude: 0.05, width: 0.035 },
];

/** Lądy widoczne na mapie, lecz leżące poza siatką prowincji kampanii. */
const EXTRA_LAND: readonly {
  u: number;
  v: number;
  radiusU: number;
  radiusV: number;
  height: number;
}[] = [
  { u: 0.212, v: 0.145, radiusU: 0.045, radiusV: 0.055, height: 0.055 }, // Islandia
  { u: 0.462, v: 0.795, radiusU: 0.018, radiusV: 0.032, height: 0.04 }, // Korsyka
  { u: 0.472, v: 0.845, radiusU: 0.02, radiusV: 0.04, height: 0.045 }, // Sardynia
  { u: 0.545, v: 0.925, radiusU: 0.035, radiusV: 0.022, height: 0.05 }, // Sycylia
  { u: 0.705, v: 0.945, radiusU: 0.04, radiusV: 0.016, height: 0.035 }, // Kreta
  { u: 0.845, v: 0.925, radiusU: 0.028, radiusV: 0.02, height: 0.04 }, // Cypr
  { u: 0.36, v: 1.0, radiusU: 0.24, radiusV: 0.055, height: 0.045 }, // Afryka Północna
  { u: 0.62, v: 0.06, radiusU: 0.2, radiusV: 0.09, height: 0.04 }, // północ Skandynawii
  { u: 0.93, v: 0.42, radiusU: 0.11, radiusV: 0.34, height: 0.035 }, // wschód Europy
  { u: 0.93, v: 0.85, radiusU: 0.11, radiusV: 0.16, height: 0.055 }, // wschód Anatolii
];

const REGION_LABELS: readonly {
  text: string;
  u: number;
  v: number;
  rotate: number;
  size: number;
}[] = [
  { text: 'MARE ATLANTICVM', u: 0.155, v: 0.52, rotate: -24, size: 13 },
  { text: 'MARE BALTICVM', u: 0.585, v: 0.43, rotate: 18, size: 10 },
  { text: 'MARE MEDITERRANEVM', u: 0.43, v: 0.885, rotate: -4, size: 12 },
  { text: 'PONTVS EVXINVS', u: 0.775, v: 0.715, rotate: -8, size: 11 },
  { text: 'OCEANVS SEPTENTRIONALIS', u: 0.36, v: 0.16, rotate: 0, size: 10 },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Deterministyczny szum wartościowy — bez Math.random, relief jest zawsze taki sam. */
function hashNoise(x: number, y: number): number {
  let hash = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  hash -= Math.floor(hash);
  return hash;
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const top = hashNoise(xi, yi) * (1 - u) + hashNoise(xi + 1, yi) * u;
  const bottom =
    hashNoise(xi, yi + 1) * (1 - u) + hashNoise(xi + 1, yi + 1) * u;
  return top * (1 - v) + bottom * v;
}

function fbm(x: number, y: number): number {
  return (
    valueNoise(x, y) * 0.55 +
    valueNoise(x * 2.13, y * 2.13) * 0.3 +
    valueNoise(x * 4.41, y * 4.41) * 0.15
  );
}

/** Wygładzona maska lądu z siatki prowincji: 0 = morze, 1 = głęboki ląd. */
const landMask = ((): Float32Array => {
  const { columns, rows } = CAMPAIGN_TERRITORY_GRID;
  let mask = new Float32Array(columns * rows);
  for (let index = 0; index < mask.length; index += 1) {
    mask[index] = (campaignTerritoryCells[index] ?? -1) >= 0 ? 1 : 0;
  }
  for (let pass = 0; pass < 5; pass += 1) {
    const next = new Float32Array(mask.length);
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        let sum = 0;
        let count = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const x = column + dx;
            const y = row + dy;
            if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
            sum += mask[y * columns + x] ?? 0;
            count += 1;
          }
        }
        next[row * columns + column] = sum / count;
      }
    }
    mask = next;
  }
  return mask;
})();

function sampleLandMask(u: number, v: number): number {
  const { columns, rows } = CAMPAIGN_TERRITORY_GRID;
  const x = clamp(u, 0, 1) * (columns - 1);
  const y = clamp(v, 0, 1) * (rows - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(columns - 1, x0 + 1);
  const y1 = Math.min(rows - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const top =
    (landMask[y0 * columns + x0] ?? 0) * (1 - fx) +
    (landMask[y0 * columns + x1] ?? 0) * fx;
  const bottom =
    (landMask[y1 * columns + x0] ?? 0) * (1 - fx) +
    (landMask[y1 * columns + x1] ?? 0) * fx;
  return top * (1 - fy) + bottom * fy;
}

function distanceToSegment(
  u: number,
  v: number,
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const abx = b[0] - a[0];
  const aby = (b[1] - a[1]) * 1.5;
  const apx = u - a[0];
  const apy = (v - a[1]) * 1.5;
  const lengthSq = abx * abx + aby * aby;
  const t =
    lengthSq === 0 ? 0 : clamp((apx * abx + apy * aby) / lengthSq, 0, 1);
  const dx = apx - abx * t;
  const dy = apy - aby * t;
  return Math.hypot(dx, dy);
}

/**
 * Wysokość reliefu w punkcie mapy (u, v ∈ 0..1).
 * Morze leży poniżej zera, niziny tuż nad nim, pasma górskie najwyżej.
 */
export function campaignMapHeightAt(u: number, v: number): number {
  let land = sampleLandMask(u, v);
  let extraHeight = 0;
  for (const blob of EXTRA_LAND) {
    const dx = (u - blob.u) / blob.radiusU;
    const dy = (v - blob.v) / blob.radiusV;
    const falloff = Math.exp(-(dx * dx + dy * dy) * 1.6);
    land = Math.max(land, falloff);
    extraHeight = Math.max(extraHeight, blob.height * falloff);
  }

  const coast = smoothstep(0.18, 0.62, land);
  if (coast <= 0.001) {
    return SEA_LEVEL + fbm(u * 46, v * 46) * 0.0022;
  }

  let height =
    SEA_LEVEL +
    coast * (0.052 + land * 0.028 + extraHeight) +
    coast * (fbm(u * 34, v * 34) - 0.5) * 0.016;

  for (const ridge of MOUNTAIN_RIDGES) {
    let distance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < ridge.points.length - 1; index += 1) {
      const a = ridge.points[index];
      const b = ridge.points[index + 1];
      if (!a || !b) continue;
      distance = Math.min(distance, distanceToSegment(u, v, a, b));
    }
    const crest = Math.exp(-((distance / ridge.width) ** 2));
    const rugged = 0.72 + fbm(u * 90, v * 90) * 0.55;
    height += coast * ridge.amplitude * crest * rugged;
  }
  // Relief celowo spłaszczony: mapa ma być czytelna jak stół wojenny,
  // a pasma górskie tylko delikatnie wyniesione ponad niziny.
  return height * 0.55;
}

export function campaignMapWorldPosition(
  mapX: number,
  mapY: number,
  lift = 0,
): Vec3 {
  const u = mapX / MAP_WIDTH;
  const v = mapY / MAP_HEIGHT;
  return [
    (u - 0.5) * WORLD_WIDTH,
    campaignMapHeightAt(u, v) + lift,
    (v - 0.5) * WORLD_DEPTH,
  ];
}

/**
 * Pozycje miast na teksturze mapy. Współrzędne rozgrywki są schematyczne
 * (rozsunięte dla czytelności etykiet), więc na reliefie pinezki stawiamy
 * w geograficznych miejscach miast, np. Marsylii na wybrzeżu, a nie w morzu.
 */
const PROVINCE_MAP_OVERRIDES: Readonly<Record<string, readonly [number, number]>> = {
  stoc: [491, 222],
  kope: [463, 276],
  edyn: [308, 242],
  mars: [378, 440],
  sewi: [214, 518],
  barc: [288, 462],
  neap: [512, 500],
  aten: [604, 512],
  wene: [490, 424],
  lizb: [184, 492],
  anka: [758, 488],
};

export function campaignProvinceMapPosition(provinceId: string): readonly [number, number] {
  const override = PROVINCE_MAP_OVERRIDES[provinceId];
  if (override) return override;
  const province = CAMPAIGN_PROVINCES.find((candidate) => candidate.id === provinceId);
  if (!province) return [MAP_WIDTH / 2, MAP_HEIGHT / 2];
  return [province.x * 0.97 + 5, province.y * 0.94 + 6];
}

/* ------------------------------------------------------------------ */
/* Macierze                                                            */
/* ------------------------------------------------------------------ */

type Mat4 = Float32Array;

function perspective(
  fovY: number,
  aspect: number,
  near: number,
  far: number,
): Mat4 {
  const f = 1 / Math.tan(fovY / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

function lookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  const zx = eye[0] - target[0];
  const zy = eye[1] - target[1];
  const zz = eye[2] - target[2];
  const zLength = Math.hypot(zx, zy, zz) || 1;
  const z: Vec3 = [zx / zLength, zy / zLength, zz / zLength];
  const xRaw: Vec3 = [
    up[1] * z[2] - up[2] * z[1],
    up[2] * z[0] - up[0] * z[2],
    up[0] * z[1] - up[1] * z[0],
  ];
  const xLength = Math.hypot(...xRaw) || 1;
  const x: Vec3 = [xRaw[0] / xLength, xRaw[1] / xLength, xRaw[2] / xLength];
  const y: Vec3 = [
    z[1] * x[2] - z[2] * x[1],
    z[2] * x[0] - z[0] * x[2],
    z[0] * x[1] - z[1] * x[0],
  ];
  const out = new Float32Array(16);
  out[0] = x[0];
  out[1] = y[0];
  out[2] = z[0];
  out[4] = x[1];
  out[5] = y[1];
  out[6] = z[1];
  out[8] = x[2];
  out[9] = y[2];
  out[10] = z[2];
  out[12] = -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]);
  out[13] = -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]);
  out[14] = -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]);
  out[15] = 1;
  return out;
}

function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) {
        sum += (a[k * 4 + row] ?? 0) * (b[column * 4 + k] ?? 0);
      }
      out[column * 4 + row] = sum;
    }
  }
  return out;
}

function project(
  mvp: Mat4,
  point: Vec3,
  width: number,
  height: number,
): { x: number; y: number; depth: number; visible: boolean } {
  const [px, py, pz] = point;
  const clipX =
    (mvp[0] ?? 0) * px + (mvp[4] ?? 0) * py + (mvp[8] ?? 0) * pz + (mvp[12] ?? 0);
  const clipY =
    (mvp[1] ?? 0) * px + (mvp[5] ?? 0) * py + (mvp[9] ?? 0) * pz + (mvp[13] ?? 0);
  const clipW =
    (mvp[3] ?? 0) * px + (mvp[7] ?? 0) * py + (mvp[11] ?? 0) * pz + (mvp[15] ?? 0);
  if (clipW <= 0.0001) {
    return { x: -9999, y: -9999, depth: clipW, visible: false };
  }
  return {
    x: ((clipX / clipW) * 0.5 + 0.5) * width,
    y: (0.5 - (clipY / clipW) * 0.5) * height,
    depth: clipW,
    visible: true,
  };
}

/* ------------------------------------------------------------------ */
/* Shadery                                                             */
/* ------------------------------------------------------------------ */

const VERTEX_SHADER = `
precision highp float;
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUv;
attribute float aShade;
uniform mat4 uMvp;
uniform mediump float uTime;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vShade;
varying float vHeight;
void main() {
  vec3 position = aPosition;
  if (position.y < -0.02 && aShade < 0.5) {
    position.y += sin(position.x * 22.0 + uTime * 1.4) *
                  cos(position.z * 19.0 - uTime * 1.1) * 0.0016;
  }
  vUv = aUv;
  vNormal = aNormal;
  vWorld = position;
  vShade = aShade;
  vHeight = aPosition.y;
  gl_Position = uMvp * vec4(position, 1.0);
}
`;

const FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uMap;
uniform sampler2D uOverlay;
uniform float uHasMap;
uniform mediump float uTime;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vShade;
varying float vHeight;
void main() {
  if (vShade > 1.5) {
    float dist = length((vUv - 0.5) * vec2(1.55, 2.1));
    float alpha = smoothstep(0.72, 0.18, dist) * 0.42;
    gl_FragColor = vec4(0.02, 0.012, 0.006, alpha);
    return;
  }
  vec3 parchment = vec3(0.78, 0.68, 0.48);
  vec3 base = mix(parchment, texture2D(uMap, vUv).rgb, uHasMap);
  vec4 overlay = texture2D(uOverlay, vUv);
  base = mix(base, overlay.rgb, overlay.a);
  vec3 normal = normalize(vNormal);
  vec3 lightDir = normalize(vec3(-0.45, 0.85, 0.35));
  float diffuse = max(dot(normal, lightDir), 0.0);
  float light = 0.62 + diffuse * 0.5;
  vec3 color = base * light;
  if (vHeight < -0.02) {
    float sparkle = sin(vWorld.x * 90.0 + uTime * 2.0) *
                    sin(vWorld.z * 76.0 - uTime * 1.6);
    color += vec3(0.05, 0.07, 0.08) * smoothstep(0.82, 1.0, sparkle);
  }
  if (vHeight > 0.065) {
    color = mix(color, vec3(0.94, 0.9, 0.82), smoothstep(0.065, 0.13, vHeight) * 0.35);
  }
  vec3 wood = vec3(0.23, 0.14, 0.08) * (0.75 + diffuse * 0.45);
  color = mix(color, wood, vShade);
  float vignette = 1.0 - smoothstep(0.55, 1.05, length(vUv - 0.5) * 1.35) * 0.16;
  gl_FragColor = vec4(color * vignette, 1.0);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WebGL shader creation failed.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`WebGL shader error: ${log ?? 'unknown'}`);
  }
  return shader;
}

/* ------------------------------------------------------------------ */
/* Tekstura wpływów frakcji                                            */
/* ------------------------------------------------------------------ */

function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function buildOverlayCanvas(options: CampaignMap3dOptions): HTMLCanvasElement {
  const { columns, rows, provinceIds } = CAMPAIGN_TERRITORY_GRID;
  const scale = 4;
  const canvas = document.createElement('canvas');
  canvas.width = columns * scale;
  canvas.height = rows * scale;
  const context = canvas.getContext('2d');
  if (!context) return canvas;

  const owners = provinceIds.map((provinceId) =>
    territoryFactionId(options.ownership[provinceId]),
  );
  const image = context.createImageData(canvas.width, canvas.height);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const provinceIndex =
        campaignTerritoryCells[row * columns + column] ?? -1;
      if (provinceIndex < 0) continue;
      const factionId = owners[provinceIndex] as CampaignProvinceFactionId;
      const provinceId = provinceIds[provinceIndex] ?? '';
      const selected = provinceId === options.selectedProvinceId;
      const reachable = options.availableMoves.has(provinceId);
      const [r, g, b] = hexToRgb(
        selected
          ? '#ffe678'
          : reachable
            ? factionId === options.playerFactionId
              ? '#bbf7d0'
              : '#ff4d4d'
            : campaignTerritoryColors[factionId].fill,
      );
      const alpha = selected || reachable ? 150 : 112;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const pixel =
            ((row * scale + dy) * canvas.width + column * scale + dx) * 4;
          image.data[pixel] = r;
          image.data[pixel + 1] = g;
          image.data[pixel + 2] = b;
          image.data[pixel + 3] = alpha;
        }
      }
    }
  }
  context.putImageData(image, 0, 0);

  // Granice wpływów atramentową linią w kolorze frakcji.
  context.lineWidth = 2;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const provinceIndex =
        campaignTerritoryCells[row * columns + column] ?? -1;
      if (provinceIndex < 0) continue;
      const factionId = owners[provinceIndex] as CampaignProvinceFactionId;
      context.strokeStyle = campaignTerritoryColors[factionId].border;
      context.globalAlpha = 0.75;
      const right =
        column + 1 < columns
          ? (campaignTerritoryCells[row * columns + column + 1] ?? -1)
          : -1;
      if (right >= 0 && owners[right] !== factionId) {
        context.beginPath();
        context.moveTo((column + 1) * scale, row * scale);
        context.lineTo((column + 1) * scale, (row + 1) * scale);
        context.stroke();
      }
      const below =
        row + 1 < rows
          ? (campaignTerritoryCells[(row + 1) * columns + column] ?? -1)
          : -1;
      if (below >= 0 && owners[below] !== factionId) {
        context.beginPath();
        context.moveTo(column * scale, (row + 1) * scale);
        context.lineTo((column + 1) * scale, (row + 1) * scale);
        context.stroke();
      }
    }
  }
  context.globalAlpha = 1;

  // Teren rysowany wprost na mapie atramentem kartografa:
  // szczyty gór, łuki wzgórz i sosny lasu wokół miasta prowincji.
  const ink = 'rgba(52, 34, 16, 0.88)';
  const parchment = 'rgba(246, 232, 196, 0.55)';
  context.lineWidth = 1.6;
  context.lineJoin = 'round';
  const peak = (x: number, y: number, w: number, h: number): void => {
    context.beginPath();
    context.moveTo(x - w / 2, y);
    context.lineTo(x, y - h);
    context.lineTo(x + w / 2, y);
    context.closePath();
    context.fillStyle = parchment;
    context.fill();
    context.strokeStyle = ink;
    context.stroke();
    context.beginPath();
    context.moveTo(x - w * 0.14, y - h * 0.72);
    context.lineTo(x, y - h);
    context.lineTo(x + w * 0.14, y - h * 0.72);
    context.stroke();
  };
  const hill = (x: number, y: number, w: number, h: number): void => {
    context.beginPath();
    context.moveTo(x - w / 2, y);
    context.quadraticCurveTo(x, y - h * 1.7, x + w / 2, y);
    context.strokeStyle = ink;
    context.stroke();
  };
  const pine = (x: number, y: number, h: number): void => {
    context.strokeStyle = 'rgba(38, 62, 32, 0.92)';
    context.fillStyle = 'rgba(64, 96, 52, 0.5)';
    for (let tier = 0; tier < 3; tier += 1) {
      const tierY = y - (h / 3) * tier;
      const tierW = h * (0.62 - tier * 0.14);
      context.beginPath();
      context.moveTo(x - tierW / 2, tierY);
      context.lineTo(x, tierY - h / 2.4);
      context.lineTo(x + tierW / 2, tierY);
      context.closePath();
      context.fill();
      context.stroke();
    }
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x, y + 3);
    context.stroke();
  };
  for (const province of CAMPAIGN_PROVINCES) {
    if (province.relief === 'plain') continue;
    const [mapX, mapY] = campaignProvinceMapPosition(province.id);
    const x = (mapX / MAP_WIDTH) * canvas.width;
    const y = (mapY / MAP_HEIGHT) * canvas.height + 13;
    if (province.relief === 'mountains') {
      peak(x - 13, y, 20, 15);
      peak(x + 2, y + 2, 26, 21);
      peak(x + 16, y, 18, 13);
    } else if (province.relief === 'hills') {
      hill(x - 9, y, 24, 8);
      hill(x + 11, y + 1, 20, 7);
    } else {
      pine(x - 12, y, 17);
      pine(x, y + 2, 21);
      pine(x + 12, y, 16);
    }
  }
  return canvas;
}

/* ------------------------------------------------------------------ */
/* Geometria reliefu                                                   */
/* ------------------------------------------------------------------ */

interface TerrainGeometry {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  shades: Float32Array;
  indices: Uint16Array;
}

function buildTerrainGeometry(segmentsX: number, segmentsY: number): TerrainGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const shades: number[] = [];
  const indices: number[] = [];
  const heights: number[] = [];

  for (let row = 0; row <= segmentsY; row += 1) {
    for (let column = 0; column <= segmentsX; column += 1) {
      const u = column / segmentsX;
      const v = row / segmentsY;
      const height = campaignMapHeightAt(u, v);
      heights.push(height);
      positions.push(
        (u - 0.5) * WORLD_WIDTH,
        height,
        (v - 0.5) * WORLD_DEPTH,
      );
      uvs.push(u, v);
      shades.push(0);
      normals.push(0, 1, 0);
    }
  }

  const stride = segmentsX + 1;
  const heightAt = (column: number, row: number): number =>
    heights[
      clamp(row, 0, segmentsY) * stride + clamp(column, 0, segmentsX)
    ] ?? SEA_LEVEL;
  const stepX = WORLD_WIDTH / segmentsX;
  const stepZ = WORLD_DEPTH / segmentsY;
  for (let row = 0; row <= segmentsY; row += 1) {
    for (let column = 0; column <= segmentsX; column += 1) {
      const dx =
        (heightAt(column - 1, row) - heightAt(column + 1, row)) / (2 * stepX);
      const dz =
        (heightAt(column, row - 1) - heightAt(column, row + 1)) / (2 * stepZ);
      const length = Math.hypot(dx, 1, dz) || 1;
      const offset = (row * stride + column) * 3;
      normals[offset] = dx / length;
      normals[offset + 1] = 1 / length;
      normals[offset + 2] = dz / length;
    }
  }

  for (let row = 0; row < segmentsY; row += 1) {
    for (let column = 0; column < segmentsX; column += 1) {
      const a = row * stride + column;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Drewniany cokół: boki stołu opadające spod krawędzi mapy.
  const skirtDepth = -0.085;
  const perimeter: { column: number; row: number; normal: Vec3 }[] = [];
  for (let column = 0; column <= segmentsX; column += 1) {
    perimeter.push({ column, row: 0, normal: [0, 0, -1] });
  }
  for (let row = 1; row <= segmentsY; row += 1) {
    perimeter.push({ column: segmentsX, row, normal: [1, 0, 0] });
  }
  for (let column = segmentsX - 1; column >= 0; column -= 1) {
    perimeter.push({ column, row: segmentsY, normal: [0, 0, 1] });
  }
  for (let row = segmentsY - 1; row >= 1; row -= 1) {
    perimeter.push({ column: 0, row, normal: [-1, 0, 0] });
  }
  const skirtStart = positions.length / 3;
  for (const point of perimeter) {
    const u = point.column / segmentsX;
    const v = point.row / segmentsY;
    const x = (u - 0.5) * WORLD_WIDTH;
    const z = (v - 0.5) * WORLD_DEPTH;
    positions.push(x, heightAt(point.column, point.row), z);
    positions.push(x, skirtDepth, z);
    normals.push(...point.normal, ...point.normal);
    uvs.push(u, v, u, v);
    shades.push(1, 1);
  }
  for (let index = 0; index < perimeter.length; index += 1) {
    const current = skirtStart + index * 2;
    const next = skirtStart + ((index + 1) % perimeter.length) * 2;
    indices.push(current, next, current + 1, next, next + 1, current + 1);
  }

  // Miękki cień stołu.
  const shadowStart = positions.length / 3;
  const shadowHalfWidth = WORLD_WIDTH * 0.62;
  const shadowHalfDepth = WORLD_DEPTH * 0.66;
  const shadowCorners: Vec3[] = [
    [-shadowHalfWidth, skirtDepth - 0.012, -shadowHalfDepth],
    [shadowHalfWidth, skirtDepth - 0.012, -shadowHalfDepth],
    [-shadowHalfWidth, skirtDepth - 0.012, shadowHalfDepth],
    [shadowHalfWidth, skirtDepth - 0.012, shadowHalfDepth],
  ];
  for (const [x, y, z] of shadowCorners) {
    positions.push(x, y, z);
    normals.push(0, 1, 0);
    uvs.push(x / (shadowHalfWidth * 2) + 0.5, z / (shadowHalfDepth * 2) + 0.5);
    shades.push(2);
  }
  indices.push(
    shadowStart,
    shadowStart + 2,
    shadowStart + 1,
    shadowStart + 1,
    shadowStart + 2,
    shadowStart + 3,
  );

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    shades: new Float32Array(shades),
    indices: new Uint16Array(indices),
  };
}

/* ------------------------------------------------------------------ */
/* Montaż                                                              */
/* ------------------------------------------------------------------ */

export function mountCampaignMap3d(
  mapElement: HTMLElement,
  options: CampaignMap3dOptions,
): CampaignMap3dController | null {
  const canvas = document.createElement('canvas');
  canvas.className = 'campaign-map-3d-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: true,
    depth: true,
  }) as WebGLRenderingContext | null;
  if (!gl) {
    console.warn('Mapa 3D: WebGL jest niedostępny, używam mapy 2D.');
    return null;
  }

  let program: WebGLProgram;
  try {
    program = gl.createProgram() as WebGLProgram;
    gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER));
    gl.attachShader(
      program,
      compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER),
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? 'link failed');
    }
  } catch (error) {
    console.warn('Mapa 3D: nie udało się przygotować WebGL, używam mapy 2D.', error);
    return null;
  }
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  const labelsLayer = document.createElement('div');
  labelsLayer.className = 'campaign-map-3d-labels';
  labelsLayer.setAttribute('aria-hidden', 'true');
  const labelElements = REGION_LABELS.map((label) => {
    const element = document.createElement('span');
    element.className = 'campaign-region-label';
    element.textContent = label.text;
    element.style.setProperty('--label-rotate', `${label.rotate}deg`);
    element.style.setProperty('--label-size', `${label.size}px`);
    labelsLayer.append(element);
    return { ...label, element };
  });
  mapElement.prepend(canvas);
  mapElement.append(labelsLayer);

  const provinceById = new Map(
    CAMPAIGN_PROVINCES.map((province) => [province.id, province]),
  );
  const provinceButtons = Array.from(
    mapElement.querySelectorAll<HTMLButtonElement>('[data-province-id]'),
  );
  for (const button of provinceButtons) {
    button.dataset.map2dLeft = button.style.left;
    button.dataset.map2dTop = button.style.top;
  }
  const routeLines = Array.from(
    mapElement.querySelectorAll<SVGLineElement>('.campaign-routes line[data-from]'),
  );
  const routesSvg = mapElement.querySelector<SVGSVGElement>('.campaign-routes');
  const marchingToken =
    mapElement.querySelector<HTMLElement>('.campaign-marching-token');
  const reducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;

  /* Bufory geometrii */
  const compact = window.innerWidth <= 699;
  const geometry = buildTerrainGeometry(compact ? 132 : 176, compact ? 88 : 118);
  const makeBuffer = (
    data: Float32Array | Uint16Array,
    target: number,
  ): WebGLBuffer => {
    const buffer = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return buffer;
  };
  const positionBuffer = makeBuffer(geometry.positions, gl.ARRAY_BUFFER);
  const normalBuffer = makeBuffer(geometry.normals, gl.ARRAY_BUFFER);
  const uvBuffer = makeBuffer(geometry.uvs, gl.ARRAY_BUFFER);
  const shadeBuffer = makeBuffer(geometry.shades, gl.ARRAY_BUFFER);
  const indexBuffer = makeBuffer(geometry.indices, gl.ELEMENT_ARRAY_BUFFER);

  const bindAttribute = (
    name: string,
    buffer: WebGLBuffer,
    size: number,
  ): void => {
    const location = gl.getAttribLocation(program, name);
    if (location < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  };
  bindAttribute('aPosition', positionBuffer, 3);
  bindAttribute('aNormal', normalBuffer, 3);
  bindAttribute('aUv', uvBuffer, 2);
  bindAttribute('aShade', shadeBuffer, 1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);

  const makeTexture = (source: TexImageSource): WebGLTexture => {
    const texture = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      source,
    );
    return texture;
  };

  const overlayTexture = makeTexture(buildOverlayCanvas(options));
  const placeholder = document.createElement('canvas');
  placeholder.width = 2;
  placeholder.height = 2;
  const mapTexture = makeTexture(placeholder);
  let hasMap = 0;
  let destroyed = false;
  const mapImage = new Image();
  mapImage.decoding = 'async';
  mapImage.onload = () => {
    if (destroyed) return;
    gl.bindTexture(gl.TEXTURE_2D, mapTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      mapImage,
    );
    hasMap = 1;
  };
  mapImage.src = options.mapArtwork;

  const uniform = (name: string): WebGLUniformLocation | null =>
    gl.getUniformLocation(program, name);
  const mvpLocation = uniform('uMvp');
  const timeLocation = uniform('uTime');
  const hasMapLocation = uniform('uHasMap');
  gl.uniform1i(uniform('uMap'), 0);
  gl.uniform1i(uniform('uOverlay'), 1);

  /* Kamera */
  const defaultCamera = { azimuth: -0.08, elevation: 0.82, distance: 3.35 };
  const camera = { ...defaultCamera };
  let enabled = false;
  let frame = 0;
  let lastCameraKey = '';
  const startedAt = performance.now();

  const fitDistance = (): number => {
    const rect = mapElement.getBoundingClientRect();
    const aspect = rect.width / Math.max(rect.height, 1);
    return aspect < 0.95 ? 4.7 : aspect < 1.35 ? 3.6 : 3.35;
  };
  const cameraTarget = { x: 0, z: 0.04 };
  const resetCamera = (): void => {
    camera.azimuth = defaultCamera.azimuth;
    camera.elevation = defaultCamera.elevation;
    camera.distance = fitDistance();
    cameraTarget.x = 0;
    cameraTarget.z = 0.04;
    lastCameraKey = '';
  };

  const resize = (): void => {
    const rect = mapElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(mapElement);
  resize();
  resetCamera();

  const positionOverlays = (mvp: Mat4, width: number, height: number): void => {
    // Nazwy miast wypisane wprost na mapie (jak w Total War): najpierw
    // najważniejsze etykiety, kolidujące chowają się do samej kropki
    // miasta, a po przybliżeniu kamery wracają.
    interface LabelBox {
      button: HTMLButtonElement;
      x: number;
      y: number;
      halfWidth: number;
      priority: number;
      visible: boolean;
    }
    const labels: LabelBox[] = [];
    for (const button of provinceButtons) {
      const province = provinceById.get(button.dataset.provinceId ?? '');
      if (!province) continue;
      const point = project(
        mvp,
        campaignMapWorldPosition(...campaignProvinceMapPosition(province.id), 0.018),
        width,
        height,
      );
      const scale = clamp(3.7 / Math.max(point.depth, 0.1), 0.6, 1.55);
      button.style.left = `${point.x}px`;
      button.style.top = `${point.y}px`;
      button.style.setProperty('--pin-scale', String(scale));
      const reachable = button.classList.contains('is-reachable');
      const hasArmy = button.classList.contains('has-army');
      const priority = reachable
        ? 900
        : button.classList.contains('is-movement-target')
          ? 800
          : hasArmy
            ? 300
            : options.ownership[province.id] === options.playerFactionId
              ? 120
              : 0;
      button.style.zIndex = String(20 + priority + Math.round(point.y));
      button.style.visibility = point.visible ? '' : 'hidden';
      labels.push({
        button,
        x: point.x,
        y: point.y,
        halfWidth: ((province.name.length * 5.6 + 14) / 2) * scale,
        priority,
        visible: point.visible,
      });
    }
    const placed: Array<{ x: number; y: number; halfWidth: number }> = [];
    const collides = (x: number, y: number, halfWidth: number): boolean =>
      placed.some(
        (box) =>
          Math.abs(box.y - y) < 15 &&
          Math.abs(box.x - x) < box.halfWidth + halfWidth,
      );
    for (const label of [...labels].sort((a, b) => b.priority - a.priority)) {
      if (!label.visible) continue;
      const aboveY = label.y - 16;
      const belowY = label.y + 14;
      if (!collides(label.x, aboveY, label.halfWidth)) {
        label.button.classList.remove('label-hidden', 'label-below');
        placed.push({ x: label.x, y: aboveY, halfWidth: label.halfWidth });
      } else if (!collides(label.x, belowY, label.halfWidth)) {
        label.button.classList.remove('label-hidden');
        label.button.classList.add('label-below');
        placed.push({ x: label.x, y: belowY, halfWidth: label.halfWidth });
      } else {
        label.button.classList.add('label-hidden');
        label.button.classList.remove('label-below');
      }
    }

    if (routesSvg) {
      routesSvg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      for (const line of routeLines) {
        const from = provinceById.get(line.dataset.from ?? '');
        const to = provinceById.get(line.dataset.to ?? '');
        if (!from || !to) continue;
        const start = project(
          mvp,
          campaignMapWorldPosition(...campaignProvinceMapPosition(from.id), 0.03),
          width,
          height,
        );
        const end = project(
          mvp,
          campaignMapWorldPosition(...campaignProvinceMapPosition(to.id), 0.03),
          width,
          height,
        );
        line.setAttribute('x1', String(start.x));
        line.setAttribute('y1', String(start.y));
        line.setAttribute('x2', String(end.x));
        line.setAttribute('y2', String(end.y));
      }
    }

    for (const label of labelElements) {
      const point = project(
        mvp,
        campaignMapWorldPosition(label.u * MAP_WIDTH, label.v * MAP_HEIGHT, 0.012),
        width,
        height,
      );
      label.element.style.left = `${point.x}px`;
      label.element.style.top = `${point.y}px`;
      label.element.style.setProperty(
        '--pin-scale',
        String(clamp(3.7 / Math.max(point.depth, 0.1), 0.55, 1.45)),
      );
      label.element.style.opacity = point.visible ? '' : '0';
    }

    if (marchingToken) {
      const from = provinceById.get(marchingToken.dataset.marchFrom ?? '');
      const to = provinceById.get(marchingToken.dataset.marchTo ?? '');
      if (from && to) {
        const elapsed = (performance.now() - startedAt) / 950;
        let progress = reducedMotion ? 1 : clamp(elapsed, 0, 1);
        if (marchingToken.dataset.marchOutcome === 'repelled' && !reducedMotion) {
          progress = progress < 0.65 ? progress / 0.65 : 1 - (progress - 0.65) / 0.35;
        }
        const eased = 1 - (1 - progress) ** 3;
        const [fromX, fromY] = campaignProvinceMapPosition(from.id);
        const [toX, toY] = campaignProvinceMapPosition(to.id);
        const mapX = fromX + (toX - fromX) * eased;
        const mapY = fromY + (toY - fromY) * eased;
        const arc = Math.sin(eased * Math.PI) * 0.16;
        const point = project(
          mvp,
          campaignMapWorldPosition(mapX, mapY, 0.05 + arc),
          width,
          height,
        );
        marchingToken.style.left = `${point.x}px`;
        marchingToken.style.top = `${point.y}px`;
      }
    }
  };

  const render = (): void => {
    if (destroyed || !enabled) return;
    frame = window.requestAnimationFrame(render);
    if (document.hidden) return;
    const rect = mapElement.getBoundingClientRect();
    const width = Math.max(rect.width, 1);
    const height = Math.max(rect.height, 1);
    const eye: Vec3 = [
      cameraTarget.x +
        Math.sin(camera.azimuth) * Math.cos(camera.elevation) * camera.distance,
      Math.sin(camera.elevation) * camera.distance,
      cameraTarget.z +
        Math.cos(camera.azimuth) * Math.cos(camera.elevation) * camera.distance,
    ];
    const mvp = multiply(
      perspective(0.66, width / height, 0.1, 30),
      lookAt(eye, [cameraTarget.x, -0.02, cameraTarget.z], [0, 1, 0]),
    );
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, mapTexture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, overlayTexture);
    gl.uniformMatrix4fv(mvpLocation, false, mvp);
    gl.uniform1f(
      timeLocation,
      reducedMotion ? 0 : (performance.now() - startedAt) / 1000,
    );
    gl.uniform1f(hasMapLocation, hasMap);
    gl.drawElements(
      gl.TRIANGLES,
      geometry.indices.length,
      gl.UNSIGNED_SHORT,
      0,
    );
    // Pozycje pinezek przeliczamy tylko, gdy kamera faktycznie się ruszyła
    // (albo maszeruje armia) — inaczej co klatkę przepisywalibyśmy style
    // 35 przycisków bez żadnej zmiany na ekranie.
    const cameraKey = `${camera.azimuth.toFixed(4)}|${camera.elevation.toFixed(4)}|${camera.distance.toFixed(4)}|${cameraTarget.x.toFixed(3)}|${cameraTarget.z.toFixed(3)}|${width}x${height}`;
    if (cameraKey !== lastCameraKey || marchingToken) {
      lastCameraKey = cameraKey;
      mapElement.dataset.cameraAzimuth = camera.azimuth.toFixed(3);
      mapElement.dataset.cameraDistance = camera.distance.toFixed(3);
      mapElement.dataset.cameraTarget = `${cameraTarget.x.toFixed(3)},${cameraTarget.z.toFixed(3)}`;
      mapElement.classList.toggle(
        'labels-compact',
        camera.distance > 3.05 && width < 760,
      );
      positionOverlays(mvp, width, height);
    }
  };

  /* Sterowanie kamerą: przeciąganie, kółko i szczypanie. */
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDistance = 0;
  const onPointerDown = (event: PointerEvent): void => {
    if (!enabled) return;
    if ((event.target as Element).closest('button')) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    mapElement.setPointerCapture?.(event.pointerId);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      if (a && b) pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (!enabled || !pointers.has(event.pointerId)) return;
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      if (a && b) {
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDistance > 0) {
          camera.distance = clamp(
            camera.distance * (pinchDistance / Math.max(distance, 1)),
            0.75,
            7.2,
          );
        }
        pinchDistance = distance;
      }
      return;
    }
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    if (event.shiftKey || event.buttons === 2) {
      camera.azimuth = clamp(camera.azimuth - dx * 0.005, -0.62, 0.62);
      camera.elevation = clamp(camera.elevation + dy * 0.004, 0.52, 1.28);
      return;
    }
    // Przeciąganie przesuwa mapę pod palcem (jak w Total War);
    // obrót stołu: Shift + przeciąganie albo prawy przycisk myszy.
    const rect = mapElement.getBoundingClientRect();
    const worldPerPixel =
      (camera.distance * 1.15) / Math.max(rect.height, 1);
    const cos = Math.cos(camera.azimuth);
    const sin = Math.sin(camera.azimuth);
    cameraTarget.x = clamp(
      cameraTarget.x - (dx * cos - dy * sin) * worldPerPixel,
      -1.45,
      1.45,
    );
    cameraTarget.z = clamp(
      cameraTarget.z - (dx * sin + dy * cos) * worldPerPixel * 0.8,
      -0.95,
      0.95,
    );
  };
  const endPointer = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
    pinchDistance = 0;
  };
  const onWheel = (event: WheelEvent): void => {
    if (!enabled) return;
    event.preventDefault();
    camera.distance = clamp(
      camera.distance * Math.exp(event.deltaY * 0.0012),
      0.75,
      7.2,
    );
  };
  const onDoubleClick = (event: MouseEvent): void => {
    if (!enabled || (event.target as Element).closest('button')) return;
    camera.distance = clamp(camera.distance * 0.55, 0.75, 7.2);
  };
  mapElement.addEventListener('pointerdown', onPointerDown);
  mapElement.addEventListener('pointermove', onPointerMove);
  mapElement.addEventListener('pointerup', endPointer);
  mapElement.addEventListener('pointercancel', endPointer);
  mapElement.addEventListener('wheel', onWheel, { passive: false });
  mapElement.addEventListener('dblclick', onDoubleClick);

  const restore2dOverlays = (): void => {
    for (const button of provinceButtons) {
      button.style.left = button.dataset.map2dLeft ?? '';
      button.style.top = button.dataset.map2dTop ?? '';
      button.style.zIndex = '';
      button.style.visibility = '';
      button.style.removeProperty('--pin-scale');
    }
    if (routesSvg) {
      routesSvg.setAttribute('viewBox', `0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`);
      for (const line of routeLines) {
        const from = provinceById.get(line.dataset.from ?? '');
        const to = provinceById.get(line.dataset.to ?? '');
        if (!from || !to) continue;
        line.setAttribute('x1', String(from.x));
        line.setAttribute('y1', String(from.y));
        line.setAttribute('x2', String(to.x));
        line.setAttribute('y2', String(to.y));
      }
    }
    if (marchingToken) {
      marchingToken.style.left = '';
      marchingToken.style.top = '';
    }
  };

  return {
    setEnabled(next: boolean): boolean {
      enabled = next;
      mapElement.classList.toggle('is-3d', enabled);
      canvas.style.display = enabled ? '' : 'none';
      labelsLayer.style.display = enabled ? '' : 'none';
      window.cancelAnimationFrame(frame);
      if (enabled) {
        lastCameraKey = '';
        resize();
        resetCamera();
        frame = window.requestAnimationFrame(render);
      } else {
        restore2dOverlays();
      }
      return enabled;
    },
    isEnabled: () => enabled,
    resetCamera,
    zoomBy(factor: number): void {
      camera.distance = clamp(camera.distance * factor, 0.75, 7.2);
    },
    focusProvince(provinceId: string): void {
      const [x, , z] = campaignMapWorldPosition(
        ...campaignProvinceMapPosition(provinceId),
      );
      cameraTarget.x = clamp(x, -1.1, 1.1);
      cameraTarget.z = clamp(z, -0.7, 0.7);
      camera.distance = Math.min(camera.distance, 1.7);
      lastCameraKey = '';
    },
    destroy(): void {
      destroyed = true;
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      mapElement.removeEventListener('pointerdown', onPointerDown);
      mapElement.removeEventListener('pointermove', onPointerMove);
      mapElement.removeEventListener('pointerup', endPointer);
      mapElement.removeEventListener('pointercancel', endPointer);
      mapElement.removeEventListener('wheel', onWheel);
      mapElement.removeEventListener('dblclick', onDoubleClick);
      mapImage.onload = null;
      gl.deleteBuffer(positionBuffer);
      gl.deleteBuffer(normalBuffer);
      gl.deleteBuffer(uvBuffer);
      gl.deleteBuffer(shadeBuffer);
      gl.deleteBuffer(indexBuffer);
      gl.deleteTexture(mapTexture);
      gl.deleteTexture(overlayTexture);
      gl.deleteProgram(program);
      canvas.remove();
      labelsLayer.remove();
      mapElement.classList.remove('is-3d');
    },
  };
}
