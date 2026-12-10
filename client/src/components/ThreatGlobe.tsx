import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import { Vector2 } from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { oceanTexture, withAlpha, type GlobePalette } from "../lib/theme";
import {
  arcMeaning,
  escapeHtml,
  formatValue,
  locationName,
  resolvePoint,
  valueCaption,
} from "../lib/utils";
import type {
  Centroids,
  CountryFeature,
  Layer,
  PairObservation,
  Selection,
  SourceMeta,
} from "../types";

// ============================================================================================
// The 3D globe, drawn with react-globe.gl (which uses three.js / WebGL).
//
// We hand the globe lists of things to draw, one list per "layer" of the globe:
//   polygonsData  the countries (raised 3D shapes)
//   arcsData      the attack arcs (each pair is drawn twice: a soft glow + a bright moving laser)
//   ringsData     pulsing rings where attacks land (targets)
//   pointsData    small dots at origins and targets
// For each list we also pass "accessor" functions: the globe calls them for every item to ask
// "what colour / size / label should this item have?".
//
// Performance note: react-globe.gl re-processes a whole list every time one of its accessor
// functions is a NEW function. In React, a function written inside a component is new on every
// render. So:
//   - accessors that only look at the item live OUTSIDE the component (see the bottom of the file)
//   - accessors that also use state are wrapped in useCallback, which keeps the same function
//     until something in its [dependency list] changes
// This way, hovering one arc only recolours arcs, instead of rebuilding all ~400 of them.
// ============================================================================================

interface Props {
  layer: Layer;
  pairs: PairObservation[];
  meta: SourceMeta | null;
  countries: CountryFeature[];
  centroids: Centroids;
  palette: GlobePalette;
  selection: Selection | null;
  animate: boolean; // moving lasers and pulsing rings on/off
  speed: number; // animation speed: 1 = normal, 2 = twice as fast, 0.5 = half speed
  rotate: boolean; // slow automatic spin on/off
  glow: boolean; // bloom glow on (only works when the palette has bloom, i.e. dark theme)
  onSelect: (selection: Selection) => void;
  onUserInteract: () => void; // the visitor grabbed the globe (App stops the auto-spin)
}

// One item in arcsData
interface ArcItem {
  kind: "glow" | "laser"; // glow = wide soft tube (also the hover/click target); laser = moving streak
  pair: PairObservation;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  stroke: number; // thickness
  phase: number; // 0..1, where along the arc this laser starts (so lasers don't fire in sync)
  placeholder: boolean; // Tor / unknown end: drawn grey
}

// One item in pointsData / ringsData: a country as an origin or as a target
interface SpotItem {
  code: string;
  name: string;
  lat: number;
  lng: number;
  role: "target" | "origin";
  total: number; // sum of the values of all pairs this country is in (in this role)
  rel: number; // total compared with the biggest spot of the same role: 0..1
  placeholder: boolean;
}

// Camera positions. altitude = distance from the surface, in globe radiuses.
const START_VIEW = { lat: 25, lng: -20, altitude: 2.3 };
const PHONE_START_ALTITUDE = 3.6; // further away on narrow screens, so the whole globe fits
const COUNTRY_VIEW_ALTITUDE = 1.5;

// react-globe.gl gives each item back to our accessors as a plain `object`.
// These tell TypeScript which of our item types it really is.
const asArc = (item: object) => item as ArcItem;
const asSpot = (item: object) => item as SpotItem;
const asCountry = (item: object) => item as CountryFeature;

export function ThreatGlobe({
  layer,
  pairs,
  meta,
  countries,
  centroids,
  palette,
  selection,
  animate,
  speed,
  rotate,
  glow,
  onSelect,
  onUserInteract,
}: Props) {
  // globeRef.current = the globe's own methods (camera, controls, lights, ...), once it exists
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [ready, setReady] = useState(false); // true once the globe has finished setting up
  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null); // country code
  const [hoveredArc, setHoveredArc] = useState<number | null>(null); // rank of the hovered pair

  const color = palette.layer[layer];
  // Painting the sea is slow-ish, so only redo it when the palette (theme) changes
  const texture = useMemo(() => oceanTexture(palette), [palette]);

  // ---------- Setting up the globe ----------

  // Keep the canvas the same size as its container (the whole screen)
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      setSize({ width: element.clientWidth, height: element.clientHeight });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Once ready: starting camera, sharpness, spin speed, and "the visitor grabbed the globe"
  useEffect(() => {
    const globe = globeRef.current;
    if (!ready || !globe) return;

    const isPhone = window.innerWidth < 640;
    globe.pointOfView(
      isPhone ? { ...START_VIEW, altitude: PHONE_START_ALTITUDE } : START_VIEW,
      0,
    );

    // High-DPI screens (2–3×) would draw 4–9× the pixels. 1.5× looks the same on a moving
    // 3D scene and keeps the animation smooth.
    globe.renderer().setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

    const controls = globe.controls(); // the mouse/touch controls
    controls.autoRotateSpeed = 0.35;
    controls.addEventListener("start", onUserInteract); // 'start' = the visitor started dragging
    return () => controls.removeEventListener("start", onUserInteract);
  }, [ready, onUserInteract]);

  // Auto-spin on/off
  useEffect(() => {
    const globe = globeRef.current;
    if (ready && globe) globe.controls().autoRotate = rotate;
  }, [ready, rotate]);

  // Lighting for the theme (the light theme needs more light, or the globe looks grey)
  useEffect(() => {
    const globe = globeRef.current;
    if (!ready || !globe) return;
    for (const light of globe.lights()) {
      if (light.type === "AmbientLight") light.intensity = palette.ambientLight;
      if (light.type === "DirectionalLight") light.intensity = palette.sunLight;
    }
  }, [ready, palette]);

  // Bloom: makes bright lasers and rings glow, like light on a dark screen (dark theme only).
  // three.js draws the scene, then this extra "pass" adds the glow on top.
  const bloom = glow ? palette.bloom : null;
  useEffect(() => {
    const globe = globeRef.current;
    if (!ready || !globe || !bloom || size.width === 0) return;
    const composer = globe.postProcessingComposer();
    const bloomPass = new UnrealBloomPass(
      new Vector2(size.width, size.height),
      bloom.strength,
      bloom.radius,
      bloom.threshold,
    );
    composer.addPass(bloomPass);
    // Cleanup: remove it again when glow is turned off, the theme changes, or the size changes
    return () => {
      composer.removePass(bloomPass);
      bloomPass.dispose();
    };
  }, [ready, bloom, size.width, size.height]);

  // Fly the camera to whatever was selected
  useEffect(() => {
    const globe = globeRef.current;
    if (!ready || !globe || !selection) return;

    if (selection.kind === "country") {
      const point = resolvePoint(selection.code, centroids);
      if (point)
        globe.pointOfView({ ...point, altitude: COUNTRY_VIEW_ALTITUDE }, 1000);
    } else {
      // A pair: look at the middle of its arc (it may be on the far side of the globe)
      const start = resolvePoint(selection.pair.originCode, centroids);
      const end = resolvePoint(selection.pair.targetCode, centroids);
      if (start && end) globe.pointOfView(viewOfArc(start, end), 1000);
    }
  }, [ready, selection, centroids]);

  // ---------- What to draw ----------

  // Turn the pairs into arcs and spots (only redone when the data changes)
  const { arcs, spots } = useMemo(
    () => buildGlobeData(pairs, centroids),
    [pairs, centroids],
  );

  // Countries that appear in the current pairs get a slightly lighter top
  const activeCodes = useMemo(() => {
    const codes = new Set<string>();
    for (const pair of pairs) {
      codes.add(pair.originCode);
      codes.add(pair.targetCode);
    }
    return codes;
  }, [pairs]);

  // With something selected, only ITS arcs, rings and dots are drawn: the same globe, filtered.
  const selectedCode = selection?.kind === "country" ? selection.code : null;
  const selectedRank = selection?.kind === "pair" ? selection.pair.rank : null;

  const { shownArcs, shownSpots } = useMemo(() => {
    if (selectedCode === null && selectedRank === null)
      return { shownArcs: arcs, shownSpots: spots };

    // Is this pair part of the selection?
    const isSelected = (pair: PairObservation) =>
      selectedCode !== null
        ? pair.originCode === selectedCode || pair.targetCode === selectedCode
        : pair.rank === selectedRank;

    // Spots to keep, as "role:code" keys, e.g. "target:US"
    const keep = new Set<string>();
    for (const pair of pairs.filter(isSelected)) {
      keep.add(`target:${pair.targetCode}`);
      keep.add(`origin:${pair.originCode}`);
    }

    return {
      shownArcs: arcs.filter((arc) => isSelected(arc.pair)),
      shownSpots: spots.filter((spot) => keep.has(`${spot.role}:${spot.code}`)),
    };
  }, [arcs, spots, pairs, selectedCode, selectedRank]);

  // Rings pulse at targets only, and only while animation is on
  const shownRings = useMemo(
    () => (animate ? shownSpots.filter((spot) => spot.role === "target") : []),
    [animate, shownSpots],
  );

  // ---------- Accessors that use state (see the performance note at the top) ----------

  // Arc colours: a gradient [colour at origin, colour at target].
  // Hovering brightens only the hovered pair's glow, so just two arcs change per hover.
  const arcColor = useCallback(
    (item: object) => {
      const arc = asArc(item);
      const base = arc.placeholder ? palette.placeholder : color;
      let alphas = palette.laserAlpha;
      if (arc.kind === "glow") {
        alphas = hoveredArc === arc.pair.rank ? [0.35, 0.7] : palette.glowAlpha;
      }
      return [withAlpha(base, alphas[0]), withAlpha(base, alphas[1])];
    },
    [palette, color, hoveredArc],
  );

  // How long one laser streak takes to travel its arc, in ms (0 = not moving).
  // Each laser gets a slightly different time; a higher speed means less time.
  const arcDashAnimateTime = useCallback(
    (item: object) => {
      const arc = asArc(item);
      if (arc.kind === "glow" || !animate) return 0;
      return (1300 + arc.phase * 900) / speed;
    },
    [animate, speed],
  );

  // Tooltip when hovering an arc (HTML text; names are escaped, see escapeHtml)
  const arcLabel = useCallback(
    (item: object) => {
      const arc = asArc(item);
      const pair = arc.pair;
      const origin = locationName(pair.originCode, pair.originName);
      const target = locationName(pair.targetCode, pair.targetName);
      const value = meta ? formatValue(pair.value, meta) : String(pair.value);
      const caption = meta ? valueCaption(meta, layer) : "";
      const note = arc.placeholder
        ? '<div class="tt-note">No geographic location: drawn from a placeholder point in Antarctica.</div>'
        : "";
      return `<div class="tt">
        <div class="tt-title">#${pair.rank} · ${escapeHtml(origin)} → ${escapeHtml(target)}</div>
        <div class="tt-value">${escapeHtml(value)} <span>${escapeHtml(caption)}</span></div>
        <div class="tt-text">${escapeHtml(arcMeaning(layer, origin, target))}</div>
        ${note}
      </div>`;
    },
    [meta, layer],
  );

  const onArcHover = useCallback((item: object | null) => {
    setHoveredArc(item ? asArc(item).pair.rank : null);
  }, []);

  const onArcClick = useCallback(
    (item: object) => onSelect({ kind: "pair", pair: asArc(item).pair }),
    [onSelect],
  );

  // Countries: the selected one is raised highest, the hovered one a little
  const polygonAltitude = useCallback(
    (item: object) => {
      const code = asCountry(item).properties.code;
      if (code === selectedCode) return 0.035;
      if (code === hoveredCountry) return 0.024;
      return 0.012;
    },
    [selectedCode, hoveredCountry],
  );

  const polygonCapColor = useCallback(
    (item: object) => {
      const code = asCountry(item).properties.code;
      if (code === selectedCode) return withAlpha(color, 0.45);
      if (code === hoveredCountry) return palette.landCapHover;
      if (activeCodes.has(code)) return palette.landCapActive;
      return palette.landCap;
    },
    [selectedCode, hoveredCountry, color, palette, activeCodes],
  );

  const polygonSideColor = useCallback(() => palette.landSide, [palette]);
  const polygonStrokeColor = useCallback(() => palette.landStroke, [palette]);

  const onPolygonHover = useCallback((item: object | null) => {
    setHoveredCountry(item ? asCountry(item).properties.code : null);
  }, []);

  const onPolygonClick = useCallback(
    (item: object) => {
      const country = asCountry(item);
      onSelect({
        kind: "country",
        code: country.properties.code,
        name: country.properties.name,
      });
    },
    [onSelect],
  );

  // Rings: the globe calls the returned function with t = 0 (centre) … 1 (edge), so they fade out
  const ringColor = useCallback(
    (item: object) => {
      const base = asSpot(item).placeholder ? palette.placeholder : color;
      return (t: number) => withAlpha(base, Math.sqrt(1 - t));
    },
    [palette, color],
  );

  // Ring speed and how often a new ring starts: bigger targets pulse faster
  const ringPropagationSpeed = useCallback(
    (item: object) => (1.2 + 1.8 * asSpot(item).rel) * speed,
    [speed],
  );
  const ringRepeatPeriod = useCallback(
    (item: object) => (1400 - 600 * asSpot(item).rel) / speed,
    [speed],
  );

  // Dots: full colour at targets, fainter at origins
  const pointColor = useCallback(
    (item: object) => {
      const spot = asSpot(item);
      const base = spot.placeholder ? palette.placeholder : color;
      return spot.role === "target" ? base : withAlpha(base, 0.55);
    },
    [palette, color],
  );

  // Tooltip when hovering a dot
  const pointLabel = useCallback(
    (item: object) => {
      const spot = asSpot(item);
      const roleText = spot.role === "target" ? "Target" : "Origin";
      const lines = [
        `<div class="tt-title">${escapeHtml(spot.name)}</div>`,
        `<div class="tt-text">${roleText} in the top ${pairs.length} ${layer} pairs shown</div>`,
      ];

      // A pair inside one country (e.g. US → US) has no arc, so mention it on the target's dot
      const sameCountry =
        spot.role === "target"
          ? pairs.find(
              (p) => p.originCode === spot.code && p.targetCode === spot.code,
            )
          : undefined;
      if (sameCountry && meta) {
        const value = `${formatValue(sameCountry.value, meta)} ${valueCaption(meta, layer)}`;
        lines.push(
          `<div class="tt-text">Same-country pair: ${escapeHtml(value)}</div>`,
        );
      }

      if (spot.placeholder) {
        lines.push(
          '<div class="tt-note">Placeholder point: this location has no geography.</div>',
        );
      }
      lines.push('<div class="tt-hint">Click for details</div>');
      return `<div class="tt">${lines.join("")}</div>`;
    },
    [pairs, layer, meta],
  );

  const onPointClick = useCallback(
    (item: object) => {
      const spot = asSpot(item);
      onSelect({ kind: "country", code: spot.code, name: spot.name });
    },
    [onSelect],
  );

  const onGlobeReady = useCallback(() => setReady(true), []);

  return (
    <div ref={containerRef} className="globe-area absolute inset-0">
      {/* Wait until we know the size, so the globe isn't drawn at 0 × 0 first */}
      {size.width > 0 && (
        <Globe
          ref={globeRef}
          width={size.width}
          height={size.height}
          onGlobeReady={onGlobeReady}
          backgroundColor="rgba(0,0,0,0)"
          globeImageUrl={texture}
          showAtmosphere
          atmosphereColor={palette.atmosphere}
          atmosphereAltitude={0.18}
          // Only check what can be hovered (skips the thin laser streaks)
          pointerEventsFilter={isInteractive}
          // Raised 3D countries
          polygonsData={countries}
          polygonGeoJsonGeometry="geometry"
          polygonAltitude={polygonAltitude}
          polygonCapColor={polygonCapColor}
          polygonSideColor={polygonSideColor}
          polygonStrokeColor={polygonStrokeColor}
          polygonsTransitionDuration={250}
          polygonLabel={polygonLabel}
          onPolygonHover={onPolygonHover}
          onPolygonClick={onPolygonClick}
          // Attack arcs: a wide soft glow (easy to hover/click) plus a bright streak moving along it
          arcsData={shownArcs}
          arcColor={arcColor}
          arcStroke={arcStroke}
          arcAltitudeAutoScale={0.45}
          arcCurveResolution={32}
          arcCircularResolution={4}
          arcDashLength={arcDashLength}
          arcDashGap={arcDashGap}
          arcDashInitialGap={arcDashInitialGap}
          arcDashAnimateTime={arcDashAnimateTime}
          arcsTransitionDuration={0}
          arcLabel={arcLabel}
          onArcHover={onArcHover}
          onArcClick={onArcClick}
          // Impact rings: pulses at each target, bigger for bigger shares
          ringsData={shownRings}
          ringAltitude={0.04} // above the raised countries (max 0.035), or the land hides them
          ringColor={ringColor}
          ringMaxRadius={ringMaxRadius}
          ringPropagationSpeed={ringPropagationSpeed}
          ringRepeatPeriod={ringRepeatPeriod}
          // Dots: bright at targets, small at origins (also easy click targets for small countries)
          pointsData={shownSpots}
          pointColor={pointColor}
          pointAltitude={pointAltitude}
          pointRadius={pointRadius}
          pointsTransitionDuration={0}
          pointLabel={pointLabel}
          onPointClick={onPointClick}
        />
      )}
    </div>
  );
}

// ---------- Accessors that only look at the item (outside the component, so they never change) ----------

const arcStroke = (item: object) => asArc(item).stroke;

// The glow is one solid tube (dash = whole length, no gap).
// The laser is a short dash (14% of the arc) followed by a long gap, starting at its own phase.
const arcDashLength = (item: object) =>
  asArc(item).kind === "glow" ? 1 : 0.14;
const arcDashGap = (item: object) => (asArc(item).kind === "glow" ? 0 : 0.6);
const arcDashInitialGap = (item: object) =>
  asArc(item).kind === "glow" ? 0 : asArc(item).phase;

const ringMaxRadius = (item: object) => 2 + 6 * Math.sqrt(asSpot(item).rel);

const pointAltitude = (item: object) =>
  asSpot(item).role === "target" ? 0.02 : 0.013;

const pointRadius = (item: object) => {
  const spot = asSpot(item);
  return spot.role === "target" ? 0.35 + 0.5 * spot.rel : 0.22;
};

const polygonLabel = (item: object) => {
  const name = escapeHtml(asCountry(item).properties.name);
  return `<div class="tt"><div class="tt-title">${name}</div><div class="tt-hint">Click for details</div></div>`;
};

// Which 3D objects the mouse should check. Lasers are skipped: the wide glow of the same pair is
// the hover/click target anyway, and this halves the work on every mouse move.
// Objects without data (the globe sphere itself) stay checked, so it still blocks arcs behind it.
function isInteractive(_object: unknown, data?: object) {
  if (!data) return true;
  return (data as ArcItem).kind !== "laser";
}

// ---------- Plain helper functions ----------

// A "random-looking" number from 0 to 1 that is always the same for the same rank.
// (A well-known trick: take the decimal part of a big multiple of sin().) It gives each laser
// its own starting point, so they don't all fire in sync, and it doesn't change between renders.
function phaseOf(rank: number) {
  return Math.abs((Math.sin(rank * 12.9898) * 43758.5453) % 1);
}

// Turn the list of pairs into what the globe draws:
//   arcs   two per pair (glow + laser), skipping pairs we can't place on the map
//   spots  one per country per role, with the total of all its pairs
function buildGlobeData(pairs: PairObservation[], centroids: Centroids) {
  const biggestValue = Math.max(...pairs.map((p) => p.value), Number.EPSILON); // EPSILON: never 0
  const arcs: ArcItem[] = [];
  const spotsByKey = new Map<string, SpotItem>(); // key "role:code", e.g. "target:US"

  // Add a pair's value to a country's spot (creating the spot the first time)
  function addToSpot(
    code: string,
    name: string,
    role: "target" | "origin",
    value: number,
  ) {
    const point = resolvePoint(code, centroids);
    if (!point) return; // no coordinates: table only

    const key = `${role}:${code}`;
    const spot = spotsByKey.get(key);
    if (spot) {
      spot.total += value;
      return;
    }
    spotsByKey.set(key, {
      code,
      name: locationName(code, name),
      lat: point.lat,
      lng: point.lng,
      role,
      total: value,
      rel: 0, // filled in below, once all totals are known
      placeholder: point.placeholder,
    });
  }

  for (const pair of pairs) {
    addToSpot(pair.targetCode, pair.targetName, "target", pair.value);
    addToSpot(pair.originCode, pair.originName, "origin", pair.value);

    // A pair inside one country can't be an arc; it shows as that country's ring instead
    if (pair.originCode === pair.targetCode) continue;

    const start = resolvePoint(pair.originCode, centroids);
    const end = resolvePoint(pair.targetCode, centroids);
    if (!start || !end) continue;

    // Thickness: square root, so small pairs stay visible next to big ones (0..1)
    const share = Math.sqrt(pair.value / biggestValue);
    const arc = {
      pair,
      startLat: start.lat,
      startLng: start.lng,
      endLat: end.lat,
      endLng: end.lng,
      phase: phaseOf(pair.rank),
      placeholder: start.placeholder || end.placeholder,
    };
    arcs.push({ ...arc, kind: "glow", stroke: 0.8 + 2.4 * share });
    arcs.push({ ...arc, kind: "laser", stroke: 0.3 + 1.1 * share });
  }

  // rel = each spot's total compared with the biggest spot of the same role (0..1)
  const spots = [...spotsByKey.values()];
  const biggestTotal = (role: "target" | "origin") =>
    Math.max(
      ...spots.filter((s) => s.role === role).map((s) => s.total),
      Number.EPSILON,
    );
  const biggestTarget = biggestTotal("target");
  const biggestOrigin = biggestTotal("origin");
  for (const spot of spots) {
    spot.rel =
      spot.total / (spot.role === "target" ? biggestTarget : biggestOrigin);
  }

  return { arcs, spots };
}

// A camera position above the middle of an arc, far enough away to see the whole arc.
// (Latitude/longitude can't simply be averaged on a sphere, e.g. across the 180° line, so we
// turn both ends into 3D points, add them, and turn the sum back into latitude/longitude.)
function viewOfArc(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
) {
  const toPoint = (lat: number, lng: number) => {
    const latRad = (lat * Math.PI) / 180;
    const lngRad = (lng * Math.PI) / 180;
    return {
      x: Math.cos(latRad) * Math.cos(lngRad),
      y: Math.cos(latRad) * Math.sin(lngRad),
      z: Math.sin(latRad),
    };
  };
  const p1 = toPoint(a.lat, a.lng);
  const p2 = toPoint(b.lat, b.lng);

  // How far apart the two ends are, as an angle (0 … π)
  const angle = Math.acos(Math.min(1, p1.x * p2.x + p1.y * p2.y + p1.z * p2.z));

  const middle = { x: p1.x + p2.x, y: p1.y + p2.y, z: p1.z + p2.z };
  const length = Math.hypot(middle.x, middle.y, middle.z);
  if (length < 1e-6) return { lat: a.lat, lng: a.lng, altitude: 3 }; // exact opposite sides of the Earth

  return {
    lat: (Math.asin(middle.z / length) * 180) / Math.PI,
    lng: (Math.atan2(middle.y, middle.x) * 180) / Math.PI,
    altitude: 1.4 + angle * 0.55, // further away for longer arcs
  };
}
