import { LngLatBounds, type Map as MapLibreMap } from 'maplibre-gl';
import type { Route } from '../services/routes';
import type { Journey } from '../services/journeys';
import { MOCK_ROUTES } from '../services/mockData';
import { computePotholeTrafficSegments } from './trafficHeatmap';

export const RAW_ROUTE_COORDS: [number, number][] = (() => {
  try {
    const raw = MOCK_ROUTES[0]?.geojson_path;
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
})();

/**
 * Safely parses route coordinates from a GeoJSON coordinate string or array,
 * falling back to the primary NH-30 corridor when unavailable.
 */
export function parseRouteCoords(
  geojsonPath?: string | [number, number][] | null
): [number, number][] {
  let coords: [number, number][] = [];
  if (typeof geojsonPath === 'string') {
    try {
      coords = JSON.parse(geojsonPath);
    } catch {
      coords = RAW_ROUTE_COORDS;
    }
  } else if (Array.isArray(geojsonPath)) {
    coords = geojsonPath;
  }

  if (!Array.isArray(coords) || coords.length < 2) {
    return RAW_ROUTE_COORDS;
  }
  return coords;
}

/**
 * Fits the MapLibre camera to a route polyline once the canvas container has
 * settled its layout dimensions. Returns a cleanup function for pending retries.
 */
export function fitRouteBounds(
  map: MapLibreMap,
  coords: [number, number][],
  options: { padding?: number; maxZoom?: number; duration?: number } = {},
  onFitted?: () => void
): () => void {
  let cancelled = false;
  let retryTimer: number | undefined;

  const attemptFit = () => {
    if (cancelled || !coords || coords.length < 2) return;
    const container = map.getContainer();
    if (!container || container.clientWidth < 50 || container.clientHeight < 50) {
      retryTimer = window.setTimeout(attemptFit, 150);
      return;
    }

    try {
      map.resize();
      const bounds = coords.reduce(
        (b, coord) => b.extend(coord),
        new LngLatBounds(coords[0], coords[0])
      );
      map.fitBounds(bounds, {
        padding: options.padding ?? 40,
        maxZoom: options.maxZoom ?? 15,
        duration: options.duration ?? 1200,
      });
      onFitted?.();
    } catch (err) {
      console.warn('[FLINT Map] Failed to fit route bounds:', err);
    }
  };

  retryTimer = window.setTimeout(attemptFit, 100);
  return () => {
    cancelled = true;
    if (retryTimer !== undefined) {
      window.clearTimeout(retryTimer);
    }
  };
}

interface RenderCorridorParams {
  map: MapLibreMap;
  prefix: string;
  routes: Route[];
  journeys: Journey[];
  selectedRouteId: number | null;
  onSelectRouteRef?: { current: (routeId: number) => void };
}

/**
 * Upserts baseline highway casing/core layers, pothole/condition segmented lines,
 * and an interactive click hitbox for all routes on a MapLibre instance.
 */
export function renderRouteCorridorLayers({
  map,
  prefix,
  routes,
  journeys,
  selectedRouteId,
  onSelectRouteRef,
}: RenderCorridorParams): void {
  const allDetections = journeys.flatMap((j) => j.detections || []);
  const primaryRouteId = routes[0]?.id || 1;

  const colorExpression: any = [
    'case',
    ['has', 'color'],
    ['to-color', ['get', 'color']],
    ['to-color', '#22c55e'],
  ];

  routes.forEach((route) => {
    const baseSourceId = `${prefix}-base-src-${route.id}`;
    const baseCasingLayerId = `${prefix}-base-casing-${route.id}`;
    const baseCoreLayerId = `${prefix}-base-core-${route.id}`;
    const trafficSourceId = `${prefix}-traffic-src-${route.id}`;
    const trafficLineLayerId = `${prefix}-traffic-line-${route.id}`;
    const hitboxLayerId = `${prefix}-hitbox-${route.id}`;

    const isSelected = selectedRouteId === route.id;
    const isActiveCorridor = isSelected || (!selectedRouteId && route.id === primaryRouteId);
    const casingWidth = isSelected ? 8.5 : isActiveCorridor ? 7.0 : 5.5;
    const coreWidth = isSelected ? 5.5 : isActiveCorridor ? 4.2 : 3.2;

    const coords = parseRouteCoords(route.geojson_path);
    if (!coords || coords.length < 2) return;

    const baseFeatureCollection = {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: { routeId: route.id },
          geometry: {
            type: 'LineString' as const,
            coordinates: coords,
          },
        },
      ],
    };

    try {
      const existingBaseSource = map.getSource(baseSourceId) as any;
      if (!existingBaseSource) {
        map.addSource(baseSourceId, { type: 'geojson', data: baseFeatureCollection });
      } else {
        existingBaseSource.setData(baseFeatureCollection);
      }

      if (!map.getLayer(baseCasingLayerId)) {
        map.addLayer({
          id: baseCasingLayerId,
          type: 'line',
          source: baseSourceId,
          paint: {
            'line-color': '#0F172A',
            'line-width': casingWidth,
            'line-opacity': 0.85,
          },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
      } else {
        map.setPaintProperty(baseCasingLayerId, 'line-width', casingWidth);
      }

      if (!map.getLayer(baseCoreLayerId)) {
        map.addLayer({
          id: baseCoreLayerId,
          type: 'line',
          source: baseSourceId,
          paint: {
            'line-color': '#4C8DFF',
            'line-width': coreWidth,
            'line-opacity': 0.9,
          },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
      } else {
        map.setPaintProperty(baseCoreLayerId, 'line-width', coreWidth);
      }

      const routeDetections = allDetections.filter(
        (d) =>
          journeys.find((j) => j.id === d.journey_id)?.route_id === route.id || route.id === 1
      );
      const segments = computePotholeTrafficSegments(coords, routeDetections, 60);

      const trafficFeatureCollection = {
        type: 'FeatureCollection' as const,
        features: segments.map((seg) => ({
          type: 'Feature' as const,
          properties: {
            color: seg.color,
            potholeCount: seg.potholeCount,
            statusLabel: seg.statusLabel,
          },
          geometry: {
            type: 'LineString' as const,
            coordinates: seg.coordinates,
          },
        })),
      };

      const existingTrafficSource = map.getSource(trafficSourceId) as any;
      if (!existingTrafficSource) {
        map.addSource(trafficSourceId, { type: 'geojson', data: trafficFeatureCollection });
      } else {
        existingTrafficSource.setData(trafficFeatureCollection);
      }

      if (!map.getLayer(trafficLineLayerId)) {
        map.addLayer({
          id: trafficLineLayerId,
          type: 'line',
          source: trafficSourceId,
          paint: {
            'line-color': colorExpression,
            'line-width': coreWidth,
            'line-opacity': 1.0,
          },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
      } else {
        map.setPaintProperty(trafficLineLayerId, 'line-color', colorExpression);
        map.setPaintProperty(trafficLineLayerId, 'line-width', coreWidth);
        map.setPaintProperty(trafficLineLayerId, 'line-opacity', 1.0);
      }

      if (!map.getLayer(hitboxLayerId)) {
        map.addLayer({
          id: hitboxLayerId,
          type: 'line',
          source: baseSourceId,
          paint: {
            'line-color': '#000000',
            'line-width': 28,
            'line-opacity': 0.001,
          },
        });

        const handleSelect = () => onSelectRouteRef?.current(route.id);
        map.on('click', hitboxLayerId, handleSelect);
        map.on('click', baseCoreLayerId, handleSelect);
        map.on('click', trafficLineLayerId, handleSelect);
        map.on('mouseenter', hitboxLayerId, () => {
          map.getCanvas().style.cursor = 'pointer';
        });
        map.on('mouseleave', hitboxLayerId, () => {
          map.getCanvas().style.cursor = '';
        });
      }
    } catch (err) {
      console.warn('[FLINT Map] Layer op skipped:', err);
    }
  });

  map.triggerRepaint();
}

/**
 * Builds the DOM marker element for an active bus unit on map views.
 */
export function createBusMarkerElement(
  busName: string,
  onClick?: (e: MouseEvent) => void
): HTMLDivElement {
  const busEl = document.createElement('div');
  busEl.className = 'flex flex-col items-center cursor-pointer group z-30 select-none';
  busEl.innerHTML = `
    <div class="w-6 h-6 rounded-md bg-[var(--surface)] border border-[var(--border-strong)] flex items-center justify-center shadow-md relative">
      <svg class="w-3.5 h-3.5 text-[var(--accent)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M8 6v6M15 6v6M2 12h19.6M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.6-.3-1.1-.8-1.4-.4-.2-1-.3-1.6-.3H4.4c-.6 0-1.2.1-1.6.3-.5.3-.8.8-.8 1.4 0 .4.1.8.2 1.2L3 18h3m12 0a2 2 0 1 1-4 0m-8 0a2 2 0 1 1-4 0"/>
      </svg>
      <span class="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#34D399] animate-bus-pulse"></span>
    </div>
    <div class="mt-0.5 bg-[var(--surface)] border border-[var(--border-subtle)] rounded px-1.5 py-0.2 text-[10px] font-mono text-[var(--text-primary)] font-medium shadow-xs">
      ${busName}
    </div>
  `;
  if (onClick) {
    busEl.addEventListener('click', onClick);
  }
  return busEl;
}
