import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Globe, { type GlobeMethods } from 'react-globe.gl';
import { Vector2 } from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { escapeHtml, formatValue, locationName, valueCaption } from '../../lib/format';
import { resolvePoint, type Centroids, type CountryFeature } from '../../lib/geo';
import { arcMeaning } from '../../lib/layers';
import { oceanTexture, withAlpha, type GlobePalette } from '../../lib/theme';
import type { Layer, PairObservation, SourceMeta } from '../../types/api';
import type { Selection } from '../../types/ui';

interface Props {
  layer: Layer;
  pairs: PairObservation[];
  meta: SourceMeta | null;
  countries: CountryFeature[];
  centroids: Centroids;
  palette: GlobePalette;
  selection: Selection | null;
  animate: boolean;
  /** Animation speed: 1 = normal, 2 = twice as fast, 0.5 = half speed. */
  speed: number;
  rotate: boolean;
  /** Bloom glow on (only takes effect when the palette supports it, i.e. dark theme). */
  glow: boolean;
  onSelect: (selection: Selection) => void;
  onUserInteract: () => void;
}

/**
 * Each pair is drawn twice: a wide, soft "glow" tube (which is also the easy-to-hit click and
 * hover target) and a thinner, bright "laser" whose dashes travel from origin to target.
 */
interface ArcDatum {
  kind: 'glow' | 'laser';
  pair: PairObservation;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  stroke: number;
  phase: number;
  placeholder: boolean;
}

interface SpotDatum {
  code: string;
  name: string;
  lat: number;
  lng: number;
  role: 'target' | 'origin';
  total: number; // sum of the layer's pair values involving this spot (same units, same layer)
  rel: number; // total / largest total, 0..1
  placeholder: boolean;
}

const DEFAULT_VIEW = { lat: 25, lng: -20, altitude: 2.3 };
/** On narrow (phone) screens start further away, so the whole globe fits. */
const NARROW_VIEW_ALTITUDE = 3.6;
const COUNTRY_VIEW_ALTITUDE = 1.5;

/** react-globe.gl passes data back as `object`; these narrow it to our types. */
const asArc = (d: object) => d as ArcDatum;
const asSpot = (d: object) => d as SpotDatum;
const asCountry = (d: object) => d as CountryFeature;

/** Stable pseudo-random 0..1 from a number, so lasers don't all fire in sync. */
const phaseOf = (n: number) => (Math.sin(n * 12.9898) * 43758.5453) % 1;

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
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [ready, setReady] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [hoveredArc, setHoveredArc] = useState<number | null>(null);

  const color = palette.layer[layer];
  const texture = useMemo(() => oceanTexture(palette), [palette]);

  // Keep the canvas the size of its container.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Initial camera, auto-rotation, and "user grabbed the globe" detection.
  useEffect(() => {
    const globe = globeRef.current;
    if (!ready || !globe) return;
    const narrow = window.innerWidth < 640;
    globe.pointOfView(
      narrow ? { ...DEFAULT_VIEW, altitude: NARROW_VIEW_ALTITUDE } : DEFAULT_VIEW,
      0,
    );
    // High-DPI screens (2–3×) would render, and bloom, 4–9× the pixels; 1.5× looks the same
    // on a moving 3D scene and keeps frames smooth.
    globe.renderer().setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    const controls = globe.controls();
    controls.autoRotateSpeed = 0.35;
    controls.addEventListener('start', onUserInteract);
    return () => controls.removeEventListener('start', onUserInteract);
  }, [ready, onUserInteract]);

  useEffect(() => {
    const globe = globeRef.current;
    if (ready && globe) globe.controls().autoRotate = rotate;
  }, [ready, rotate]);

  // Theme-specific lighting: the light theme needs more ambient light so it does not shade grey.
  useEffect(() => {
    const globe = globeRef.current;
    if (!ready || !globe) return;
    for (const light of globe.lights()) {
      if (light.type === 'AmbientLight') light.intensity = palette.ambientLight;
      if (light.type === 'DirectionalLight') light.intensity = palette.sunLight;
    }
  }, [ready, palette]);

  // Bloom: bright laser streaks and rings glow, like light on a dark screen (dark theme only).
  const bloom = glow ? palette.bloom : null;
  useEffect(() => {
    const globe = globeRef.current;
    if (!ready || !globe || !bloom || size.width === 0) return;
    const composer = globe.postProcessingComposer();
    const pass = new UnrealBloomPass(
      new Vector2(size.width, size.height),
      bloom.strength,
      bloom.radius,
      bloom.threshold,
    );
    composer.addPass(pass);
    return () => {
      composer.removePass(pass);
      pass.dispose();
    };
  }, [ready, bloom, size.width, size.height]);

  // Fly to a country when it is selected.
  const selectedCode = selection?.kind === 'country' ? selection.code : null;
  useEffect(() => {
    const globe = globeRef.current;
    if (!ready || !globe || !selectedCode) return;
    const point = resolvePoint(selectedCode, centroids);
    if (point) globe.pointOfView({ ...point, altitude: COUNTRY_VIEW_ALTITUDE }, 1000);
  }, [ready, selectedCode, centroids]);

  // Fly to a selected pair, so its arc is in view (it may be on the far side of the globe).
  const selectedPair = selection?.kind === 'pair' ? selection.pair : null;
  useEffect(() => {
    const globe = globeRef.current;
    if (!ready || !globe || !selectedPair) return;
    const a = resolvePoint(selectedPair.originCode, centroids);
    const b = resolvePoint(selectedPair.targetCode, centroids);
    if (a && b) globe.pointOfView(viewOfArc(a, b), 1000);
  }, [ready, selectedPair, centroids]);

  // --- Data for the layers --------------------------------------------------------------

  const { arcs, spots } = useMemo(() => {
    const maxValue = Math.max(...pairs.map((p) => p.value), Number.EPSILON);
    const arcs: ArcDatum[] = [];
    const totals = new Map<string, Omit<SpotDatum, 'rel'>>();

    const addSpot = (code: string, name: string, role: SpotDatum['role'], value: number) => {
      const point = resolvePoint(code, centroids);
      if (!point) return;
      const key = `${role}:${code}`;
      const prev = totals.get(key);
      totals.set(key, {
        code,
        name: locationName(code, name),
        lat: point.lat,
        lng: point.lng,
        role,
        total: (prev?.total ?? 0) + value,
        placeholder: point.placeholder,
      });
    };

    for (const pair of pairs) {
      addSpot(pair.targetCode, pair.targetName, 'target', pair.value);
      addSpot(pair.originCode, pair.originName, 'origin', pair.value);

      // Same-country pairs can't be an arc; they show as the target's ring.
      if (pair.originCode === pair.targetCode) continue;
      const start = resolvePoint(pair.originCode, centroids);
      const end = resolvePoint(pair.targetCode, centroids);
      if (!start || !end) continue;

      const base = {
        pair,
        startLat: start.lat,
        startLng: start.lng,
        endLat: end.lat,
        endLng: end.lng,
        phase: Math.abs(phaseOf(pair.rank)),
        placeholder: start.placeholder || end.placeholder,
      };
      const share = Math.sqrt(pair.value / maxValue); // 0..1, sqrt so small pairs stay visible
      arcs.push(
        { ...base, kind: 'glow', stroke: 0.8 + 2.4 * share },
        { ...base, kind: 'laser', stroke: 0.3 + 1.1 * share },
      );
    }

    const list = [...totals.values()];
    const maxTotal = (role: SpotDatum['role']) =>
      Math.max(...list.filter((s) => s.role === role).map((s) => s.total), Number.EPSILON);
    const maxTarget = maxTotal('target');
    const maxOrigin = maxTotal('origin');
    const spots: SpotDatum[] = list.map((s) => ({
      ...s,
      rel: s.total / (s.role === 'target' ? maxTarget : maxOrigin),
    }));
    return { arcs, spots };
  }, [pairs, centroids]);

  // Countries that appear in the current pairs get a slightly lighter cap.
  const activeCodes = useMemo(
    () => new Set(pairs.flatMap((p) => [p.originCode, p.targetCode])),
    [pairs],
  );

  // --- Layer accessors ---------------------------------------------------------------------
  // react-globe.gl re-processes a whole layer whenever one of its accessor props changes
  // identity, so every accessor is memoised with only the state it really depends on.
  // Hovering then touches just the hovered objects instead of rebuilding all ~400 arcs.

  const selectedPairRank = selection?.kind === 'pair' ? selection.pair.rank : null;
  const filtering = selectedCode !== null || selectedPairRank !== null;

  /** Is this pair part of the selection? With nothing selected, every pair is. */
  const isInvolved = useCallback(
    (pair: PairObservation) => {
      if (selectedCode) return pair.originCode === selectedCode || pair.targetCode === selectedCode;
      if (selectedPairRank !== null) return pair.rank === selectedPairRank;
      return true;
    },
    [selectedCode, selectedPairRank],
  );

  // With a selection, only its arcs, rings and dots are drawn: the same globe, filtered.
  const shownArcs = useMemo(
    () => (filtering ? arcs.filter((a) => isInvolved(a.pair)) : arcs),
    [arcs, filtering, isInvolved],
  );
  const shownSpots = useMemo(() => {
    if (!filtering) return spots;
    const keep = new Set(
      pairs.filter(isInvolved).flatMap((p) => [`target:${p.targetCode}`, `origin:${p.originCode}`]),
    );
    return spots.filter((s) => keep.has(`${s.role}:${s.code}`));
  }, [spots, pairs, filtering, isInvolved]);
  const shownTargets = useMemo(() => shownSpots.filter((s) => s.role === 'target'), [shownSpots]);

  // Hover only brightens the hovered arc, so just two arcs change colour per hover.
  const arcColor = useCallback(
    (d: object) => {
      const arc = asArc(d);
      const c = arc.placeholder ? palette.placeholder : color;
      const isHovered = hoveredArc === arc.pair.rank;
      // Selected arcs use exactly the default colours; only hovering brightens the glow.
      const [a0, a1] =
        arc.kind === 'glow' ? (isHovered ? [0.35, 0.7] : palette.glowAlpha) : palette.laserAlpha;
      return [withAlpha(c, a0), withAlpha(c, a1)];
    },
    [palette, color, hoveredArc],
  );

  // Time for one laser streak to travel its arc (ms); a higher speed means less time.
  const arcDashAnimateTime = useCallback(
    (d: object) =>
      asArc(d).kind === 'glow' || !animate ? 0 : (1300 + asArc(d).phase * 900) / speed,
    [animate, speed],
  );
  const ringPropagationSpeed = useCallback(
    (d: object) => (1.2 + 1.8 * asSpot(d).rel) * speed,
    [speed],
  );
  const ringRepeatPeriod = useCallback(
    (d: object) => (1400 - 600 * asSpot(d).rel) / speed,
    [speed],
  );

  const arcLabel = useCallback(
    (d: object) => {
      const pair = asArc(d).pair;
      const origin = locationName(pair.originCode, pair.originName);
      const target = locationName(pair.targetCode, pair.targetName);
      const value = meta ? formatValue(pair.value, meta) : String(pair.value);
      const caption = meta ? valueCaption(meta, layer) : '';
      const note = asArc(d).placeholder
        ? '<div class="tt-note">No geographic location: drawn from a placeholder point in Antarctica.</div>'
        : '';
      return `<div class="tt">
        <div class="tt-title">#${pair.rank} · ${escapeHtml(origin)} → ${escapeHtml(target)}</div>
        <div class="tt-value">${escapeHtml(value)} <span>${escapeHtml(caption)}</span></div>
        <div class="tt-text">${escapeHtml(arcMeaning(layer, origin, target))}</div>
        ${note}
      </div>`;
    },
    [meta, layer],
  );

  const onArcHover = useCallback(
    (d: object | null) => setHoveredArc(d ? asArc(d).pair.rank : null),
    [],
  );
  const onArcClick = useCallback(
    (d: object) => onSelect({ kind: 'pair', pair: asArc(d).pair }),
    [onSelect],
  );

  const polygonAltitude = useCallback(
    (d: object) => {
      const code = asCountry(d).properties.code;
      if (code === selectedCode) return 0.035;
      if (code === hovered) return 0.024;
      return 0.012;
    },
    [selectedCode, hovered],
  );
  const polygonCapColor = useCallback(
    (d: object) => {
      const code = asCountry(d).properties.code;
      if (code === selectedCode) return withAlpha(color, 0.45);
      if (code === hovered) return palette.landCapHover;
      return activeCodes.has(code) ? palette.landCapActive : palette.landCap;
    },
    [selectedCode, hovered, color, palette, activeCodes],
  );
  const polygonSideColor = useCallback(() => palette.landSide, [palette]);
  const polygonStrokeColor = useCallback(() => palette.landStroke, [palette]);
  const onPolygonHover = useCallback(
    (d: object | null) => setHovered(d ? asCountry(d).properties.code : null),
    [],
  );
  const onPolygonClick = useCallback(
    (d: object) => {
      const f = asCountry(d);
      onSelect({ kind: 'country', code: f.properties.code, name: f.properties.name });
    },
    [onSelect],
  );

  const ringColor = useCallback(
    (d: object) => {
      const c = asSpot(d).placeholder ? palette.placeholder : color;
      return (t: number) => withAlpha(c, Math.sqrt(1 - t));
    },
    [palette, color],
  );

  const pointColor = useCallback(
    (d: object) => {
      const s = asSpot(d);
      const c = s.placeholder ? palette.placeholder : color;
      return s.role === 'target' ? c : withAlpha(c, 0.55);
    },
    [palette, color],
  );
  const pointLabel = useCallback(
    (d: object) => {
      const s = asSpot(d);
      const sameCountry =
        s.role === 'target'
          ? pairs.find((p) => p.originCode === s.code && p.targetCode === s.code)
          : undefined;
      const lines = [
        `<div class="tt-title">${escapeHtml(s.name)}</div>`,
        `<div class="tt-text">${s.role === 'target' ? 'Target' : 'Origin'} in the top ${pairs.length} ${layer} pairs shown</div>`,
      ];
      if (sameCountry && meta) {
        lines.push(
          `<div class="tt-text">Same-country pair: ${escapeHtml(formatValue(sameCountry.value, meta))} ${escapeHtml(valueCaption(meta, layer))}</div>`,
        );
      }
      if (s.placeholder) {
        lines.push('<div class="tt-note">Placeholder point: this location has no geography.</div>');
      }
      lines.push('<div class="tt-hint">Click for details</div>');
      return `<div class="tt">${lines.join('')}</div>`;
    },
    [pairs, layer, meta],
  );
  const onPointClick = useCallback(
    (d: object) => {
      const s = asSpot(d);
      onSelect({ kind: 'country', code: s.code, name: s.name });
    },
    [onSelect],
  );

  const ringsData = useMemo(() => (animate ? shownTargets : []), [animate, shownTargets]);
  const onGlobeReady = useCallback(() => setReady(true), []);

  return (
    <div ref={containerRef} className="absolute inset-0">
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
          // Hit-test only what can be hovered (skips the thin laser streaks)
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
          // Laser arcs: a wide soft glow (easy to hover/click) plus bright streaks firing along it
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
          // Impact rings: concentric pulses at each target, larger for bigger shares
          ringsData={ringsData}
          // Above the raised countries (max 0.035), otherwise the land hides the rings
          ringAltitude={0.04}
          ringColor={ringColor}
          ringMaxRadius={ringMaxRadius}
          ringPropagationSpeed={ringPropagationSpeed}
          ringRepeatPeriod={ringRepeatPeriod}
          // Glowing dots: bright at targets, small at origins (also click targets for small countries)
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

// Accessors that depend only on the datum live outside the component, so they never change.
const arcStroke = (d: object) => asArc(d).stroke;
const arcDashLength = (d: object) => (asArc(d).kind === 'glow' ? 1 : 0.14);
const arcDashGap = (d: object) => (asArc(d).kind === 'glow' ? 0 : 0.6);
const arcDashInitialGap = (d: object) => (asArc(d).kind === 'glow' ? 0 : asArc(d).phase);
const ringMaxRadius = (d: object) => 2 + 6 * Math.sqrt(asSpot(d).rel);
const pointAltitude = (d: object) => (asSpot(d).role === 'target' ? 0.02 : 0.013);
const pointRadius = (d: object) =>
  asSpot(d).role === 'target' ? 0.35 + 0.5 * asSpot(d).rel : 0.22;
const polygonLabel = (d: object) =>
  `<div class="tt"><div class="tt-title">${escapeHtml(asCountry(d).properties.name)}</div><div class="tt-hint">Click for details</div></div>`;

/**
 * Skip the thin laser streaks when hit-testing: the wide glow tube of the same pair is the
 * hover/click target, so this halves the arc geometry tested on every pointer move.
 * Objects without data (the globe sphere) stay testable so it still blocks arcs behind it.
 */
const isInteractive = (_obj: unknown, data?: object) =>
  !(data && 'kind' in data && (data as ArcDatum).kind === 'laser');

/** A camera position above the middle of an arc, far enough away to see the whole arc. */
function viewOfArc(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toVector = ({ lat, lng }: { lat: number; lng: number }) => {
    const latRad = (lat * Math.PI) / 180;
    const lngRad = (lng * Math.PI) / 180;
    return [
      Math.cos(latRad) * Math.cos(lngRad),
      Math.cos(latRad) * Math.sin(lngRad),
      Math.sin(latRad),
    ] as const;
  };
  const [x1, y1, z1] = toVector(a);
  const [x2, y2, z2] = toVector(b);
  const angle = Math.acos(Math.min(1, x1 * x2 + y1 * y2 + z1 * z2)); // 0 … π radians apart
  const [x, y, z] = [x1 + x2, y1 + y2, z1 + z2];
  const length = Math.hypot(x, y, z);
  if (length < 1e-6) return { ...a, altitude: 3 }; // opposite sides of the Earth
  return {
    lat: (Math.asin(z / length) * 180) / Math.PI,
    lng: (Math.atan2(y, x) * 180) / Math.PI,
    altitude: 1.4 + angle * 0.55,
  };
}
