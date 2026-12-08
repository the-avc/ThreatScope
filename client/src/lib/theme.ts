import type { Layer } from '../types/api';

export type Theme = 'dark' | 'light';

/** Colours and lighting used inside the WebGL globe (Tailwind classes cannot reach it). */
export interface GlobePalette {
  ocean: string;
  oceanGrid: string;
  atmosphere: string;
  landCap: string;
  landCapActive: string;
  landCapHover: string;
  landSide: string;
  landStroke: string;
  layer: Record<Layer, string>;
  placeholder: string;
  /** Alpha of the soft glow tube under each laser, [at origin, at target]. */
  glowAlpha: [number, number];
  /** Alpha of the laser streak, [at origin, at target]. */
  laserAlpha: [number, number];
  /** Scene lights (globe.gl defaults are ambient π and directional 0.6π). */
  ambientLight: number;
  sunLight: number;
  /** Bloom post-processing (glow); null = off. Only used on dark backgrounds. */
  bloom: { strength: number; radius: number; threshold: number } | null;
}

export const PALETTES: Record<Theme, GlobePalette> = {
  dark: {
    ocean: '#081221',
    oceanGrid: 'rgba(56, 189, 248, 0.08)',
    atmosphere: '#2563eb',
    landCap: '#1a2435',
    landCapActive: '#233250',
    landCapHover: '#30446a',
    landSide: '#0c1320',
    landStroke: '#3a4d6b',
    layer: { L3: '#22d3ee', L7: '#ff4fd8' },
    placeholder: '#94a3b8',
    glowAlpha: [0.03, 0.13],
    laserAlpha: [0.55, 1],
    ambientLight: Math.PI,
    sunLight: 0.6 * Math.PI,
    bloom: { strength: 0.75, radius: 0.4, threshold: 0.3 },
  },
  light: {
    // Brighter light and paler surfaces so the globe doesn't shade to grey,
    // with darker, saturated arcs that stand out on a light background.
    ocean: '#bcd3ee',
    oceanGrid: 'rgba(37, 99, 235, 0.12)',
    atmosphere: '#60a5fa',
    landCap: '#ffffff',
    landCapActive: '#eef3fa',
    landCapHover: '#dde7f4',
    landSide: '#93a6c0',
    landStroke: '#7b8ca5',
    layer: { L3: '#0369a1', L7: '#c0129a' },
    placeholder: '#475569',
    glowAlpha: [0.1, 0.35],
    laserAlpha: [0.7, 1],
    ambientLight: 1.35 * Math.PI,
    sunLight: 0.35 * Math.PI,
    bloom: null,
  },
};

/** "#rrggbb" + alpha → "rgba(r, g, b, a)". */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Ocean texture with a faint 5° lat/long grid, generated so it follows the theme. */
export function oceanTexture(palette: GlobePalette): string {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = palette.ocean;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = palette.oceanGrid;
  ctx.lineWidth = 1;
  const step = canvas.width / 72;
  for (let x = 0; x <= canvas.width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }
  return canvas.toDataURL('image/png');
}
