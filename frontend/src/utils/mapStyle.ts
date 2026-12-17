import { setWorkerUrl, type Map as MapLibreMap } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

// Ensure Vite/Vercel production bundles resolve the MapLibre Web Worker as a real JS asset
// instead of falling back to /assets/maplibre-gl-worker.mjs (which hits the SPA index.html rewrite).
setWorkerUrl(maplibreWorkerUrl);

// Centered directly on the NH-30 Raipur-Simga corridor (coords: [81.6523, 21.1341] to [81.6697, 21.2080])
export const RAIPUR_CENTER: [number, number] = [81.6610, 21.1711];

export type MapTheme = 'default' | 'satellite';

export const DARK_BASEMAP_ID = 'esri-dark-base';
export const DARK_REF_ID = 'esri-dark-ref';
export const LIGHT_BASEMAP_ID = 'gmaps-default-layer';
export const SATELLITE_LAYER_ID = 'gmaps-satellite-layer';
export const DEFAULT_LAYER_ID = LIGHT_BASEMAP_ID;

// Multi-layer basemap style containing Dark Gray, Light Roads, and Satellite.
// Toggle layer visibility via applyMapTheme() without rebuilding GeoJSON overlays.
export const MAP_STYLE = {
  version: 8 as const,
  sources: {
    'esri-dark': {
      type: 'raster' as const,
      tiles: [
        'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
      ],
      tileSize: 256,
      maxzoom: 16,
      attribution: '&copy; Esri, DeLorme, NAVTEQ'
    },
    'esri-dark-ref': {
      type: 'raster' as const,
      tiles: [
        'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}'
      ],
      tileSize: 256,
      maxzoom: 16,
      attribution: '&copy; Esri'
    },
    'gmaps-default': {
      type: 'raster' as const,
      tiles: [
        'https://mt0.google.com/vt/lyrs=m&hl=en&scale=2&x={x}&y={y}&z={z}',
        'https://mt1.google.com/vt/lyrs=m&hl=en&scale=2&x={x}&y={y}&z={z}',
        'https://mt2.google.com/vt/lyrs=m&hl=en&scale=2&x={x}&y={y}&z={z}',
        'https://mt3.google.com/vt/lyrs=m&hl=en&scale=2&x={x}&y={y}&z={z}'
      ],
      tileSize: 256,
      maxzoom: 20,
      attribution: 'Map data &copy; Google'
    },
    'gmaps-satellite': {
      type: 'raster' as const,
      tiles: [
        'https://mt0.google.com/vt/lyrs=y&hl=en&scale=2&x={x}&y={y}&z={z}',
        'https://mt1.google.com/vt/lyrs=y&hl=en&scale=2&x={x}&y={y}&z={z}',
        'https://mt2.google.com/vt/lyrs=y&hl=en&scale=2&x={x}&y={y}&z={z}',
        'https://mt3.google.com/vt/lyrs=y&hl=en&scale=2&x={x}&y={y}&z={z}'
      ],
      tileSize: 256,
      maxzoom: 20,
      attribution: 'Imagery &copy; Google'
    }
  },
  layers: [
    {
      id: DARK_BASEMAP_ID,
      type: 'raster' as const,
      source: 'esri-dark',
      layout: { visibility: 'visible' as const }
    },
    {
      id: DARK_REF_ID,
      type: 'raster' as const,
      source: 'esri-dark-ref',
      layout: { visibility: 'visible' as const }
    },
    {
      id: LIGHT_BASEMAP_ID,
      type: 'raster' as const,
      source: 'gmaps-default',
      layout: { visibility: 'none' as const }
    },
    {
      id: SATELLITE_LAYER_ID,
      type: 'raster' as const,
      source: 'gmaps-satellite',
      layout: { visibility: 'none' as const }
    }
  ]
};

export const DARK_MAP_STYLE = MAP_STYLE;

export function applyMapTheme(
  map: MapLibreMap,
  mapTheme: MapTheme = 'default',
  appTheme: 'dark' | 'light' = 'dark'
) {
  const isSatellite = mapTheme === 'satellite';
  const isDark = appTheme === 'dark';

  if (map.getLayer(SATELLITE_LAYER_ID)) {
    map.setLayoutProperty(SATELLITE_LAYER_ID, 'visibility', isSatellite ? 'visible' : 'none');
  }

  if (map.getLayer(DARK_BASEMAP_ID)) {
    map.setLayoutProperty(
      DARK_BASEMAP_ID,
      'visibility',
      !isSatellite && isDark ? 'visible' : 'none'
    );
  }

  if (map.getLayer(DARK_REF_ID)) {
    map.setLayoutProperty(
      DARK_REF_ID,
      'visibility',
      !isSatellite && isDark ? 'visible' : 'none'
    );
  }

  if (map.getLayer(LIGHT_BASEMAP_ID)) {
    map.setLayoutProperty(
      LIGHT_BASEMAP_ID,
      'visibility',
      !isSatellite && !isDark ? 'visible' : 'none'
    );
  }
}
