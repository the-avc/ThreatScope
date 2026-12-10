// Colours and lighting for the 3D globe.
// The globe is drawn by WebGL on a <canvas>, so Tailwind classes can't style it. Instead,
// ThreatGlobe.tsx reads these values, one set for the dark theme and one for the light theme.

export type Theme = "dark" | "light";

// The shape of one colour set
export interface GlobePalette {
  ocean: string; // the sea
  oceanGrid: string; // the faint latitude/longitude lines on the sea
  atmosphere: string; // the glow around the edge of the globe
  landCap: string; // top of a country
  landCapActive: string; // top of a country that appears in the current attack pairs
  landCapHover: string; // top of the country under the mouse
  landSide: string; // the raised sides of the countries
  landStroke: string; // country borders
  layer: { L3: string; L7: string }; // arc colour for each layer
  placeholder: string; // grey, for Tor / unknown locations
  glowAlpha: [number, number]; // see-through-ness of the soft glow under each arc: [at origin, at target]
  laserAlpha: [number, number]; // see-through-ness of the bright moving streak: [at origin, at target]
  ambientLight: number; // light from everywhere (globe.gl's default is π)
  sunLight: number; // light from one direction (globe.gl's default is 0.6π)
  bloom: { strength: number; radius: number; threshold: number } | null; // the glow effect; null = off
}

export const PALETTES: { dark: GlobePalette; light: GlobePalette } = {
  dark: {
    ocean: "#081221",
    oceanGrid: "rgba(56, 189, 248, 0.08)",
    atmosphere: "#2563eb",
    landCap: "#1a2435",
    landCapActive: "#233250",
    landCapHover: "#30446a",
    landSide: "#0c1320",
    landStroke: "#3a4d6b",
    layer: { L3: "#22d3ee", L7: "#ff4fd8" },
    placeholder: "#94a3b8",
    glowAlpha: [0.03, 0.13],
    laserAlpha: [0.55, 1],
    ambientLight: Math.PI,
    sunLight: 0.6 * Math.PI,
    bloom: { strength: 0.75, radius: 0.4, threshold: 0.3 },
  },
  light: {
    // Brighter light and paler surfaces so the globe doesn't shade to grey,
    // with darker, saturated arcs that stand out on a light background.
    ocean: "#bcd3ee",
    oceanGrid: "rgba(37, 99, 235, 0.12)",
    atmosphere: "#60a5fa",
    landCap: "#ffffff",
    landCapActive: "#eef3fa",
    landCapHover: "#dde7f4",
    landSide: "#93a6c0",
    landStroke: "#7b8ca5",
    layer: { L3: "#0369a1", L7: "#c0129a" },
    placeholder: "#475569",
    glowAlpha: [0.1, 0.35],
    laserAlpha: [0.7, 1],
    ambientLight: 1.35 * Math.PI,
    sunLight: 0.35 * Math.PI,
    bloom: null, // the glow effect only looks right on a dark background
  },
};

// Add see-through-ness to a colour: withAlpha('#22d3ee', 0.5) → 'rgba(34, 211, 238, 0.5)'
export function withAlpha(hex: string, alpha: number) {
  const red = parseInt(hex.slice(1, 3), 16); // "22" in base 16 → 34
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

// Paint the sea: a plain colour with a faint grid every 5°, drawn on a hidden <canvas>.
// Returns the picture as a data URL that the globe uses as its surface image.
// (Drawn in code so it follows the theme's colours.)
export function oceanTexture(palette: GlobePalette) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048; // 360° across
  canvas.height = 1024; // 180° down
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = palette.ocean;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = palette.oceanGrid;
  ctx.lineWidth = 1;
  const step = canvas.width / 72; // 360° / 72 = a line every 5°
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
  return canvas.toDataURL("image/png");
}
