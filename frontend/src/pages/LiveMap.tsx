import { useEffect, useRef, useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Map as MapLibreMap, NavigationControl, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { fetchBuses, type Bus } from '../services/buses';
import { fetchRoutes } from '../services/routes';
import { fetchJourneys, type Journey } from '../services/journeys';
import { LoadingState } from '../components/ui/LoadingState';
import { ErrorState } from '../components/ui/ErrorState';
import { MAP_STYLE, RAIPUR_CENTER, applyMapTheme, type MapTheme } from '../utils/mapStyle';
import {
  parseRouteCoords,
  fitRouteBounds,
  renderRouteCorridorLayers,
  createBusMarkerElement,
} from '../utils/mapRouteLayers';
import { MOCK_ROUTES, MOCK_JOURNEYS, MOCK_BUSES } from '../services/mockData';
import { WorkOrderModal, type WorkOrderData } from '../components/ui/WorkOrderModal';
import { useLiveStream } from '../services/useLiveStream';
import { useTheme } from '../context/ThemeContext';
import { GlassPanel } from '../components/ui/GlassPanel';
import { Button } from '../components/ui/Button';
import { StatusDot } from '../components/ui/StatusDot';
import {
  Bus as BusIcon,
  Route as RouteIcon,
  X,
  FileText,
  Map as MapIcon,
  Satellite,
} from 'lucide-react';

function FleetPanel({
  buses,
  journeys,
  selectedJourneyId,
  onSelectJourney,
}: {
  buses: Bus[];
  journeys: Journey[];
  selectedJourneyId: number | null;
  onSelectJourney: (j: Journey | null) => void;
}) {
  return (
    <GlassPanel className="p-3.5 w-[280px] flex flex-col gap-2.5 shadow-xl">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
        <h3 className="text-xs font-semibold text-[var(--text-primary)]">
          Fleet corridors
        </h3>
        <span className="font-mono text-[10px] tabular-nums text-[var(--text-secondary)] font-medium">
          {buses.length} vehicles
        </span>
      </div>

      <div className="flex flex-col gap-1.5 max-h-[360px] overflow-y-auto pr-0.5">
        {buses.map((bus) => {
          const journey = journeys.find((j) => j.bus.name === bus.name);
          const isSelected = journey && journey.id === selectedJourneyId;
          const isCompleted = journey?.status === 'COMPLETED';

          return (
            <div
              key={bus.id}
              onClick={() =>
                journey ? onSelectJourney(isSelected ? null : journey) : undefined
              }
              className={`flex items-center justify-between cursor-pointer transition-colors rounded-lg px-2.5 py-2 ${
                isSelected
                  ? 'bg-[var(--accent-subtle)] border border-[var(--accent)] text-[var(--text-primary)] shadow-xs'
                  : 'bg-[var(--surface-raised)]/90 border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 pr-1">
                <BusIcon className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.5} />
                <div className="min-w-0">
                  <div className="font-mono text-xs font-bold text-[var(--text-primary)] truncate">
                    {bus.name}
                  </div>
                  {journey && (
                    <div className="text-[11px] text-[var(--text-secondary)] truncate font-medium">
                      {journey.route.name}
                    </div>
                  )}
                </div>
              </div>

              <StatusDot
                status={isCompleted ? 'success' : bus.status === 'IDLE' ? 'neutral' : 'info'}
                label={isCompleted ? 'Completed' : bus.status === 'IDLE' ? 'Idle' : 'Active'}
              />
            </div>
          );
        })}
      </div>
    </GlassPanel>
  );
}

function RoadConditionsPanel() {
  return (
    <GlassPanel className="p-3.5 w-[220px] shadow-xl">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 mb-2.5">
        <h4 className="text-xs font-semibold text-[var(--text-primary)]">
          Road conditions
        </h4>
        <span className="w-2 h-2 rounded-full bg-[#34D399]" />
      </div>

      <ul className="space-y-2 text-xs">
        <li className="flex items-center gap-2 text-[var(--text-secondary)] font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-[#22c55e]" />
          <span>Smooth pavement</span>
        </li>
        <li className="flex items-center gap-2 text-[var(--text-secondary)] font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]" />
          <span>Potholes</span>
        </li>
        <li className="flex items-center gap-2 text-[var(--text-secondary)] font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-[#3b82f6]" />
          <span>Waterlogging</span>
        </li>
        <li className="flex items-center gap-2 text-[var(--text-secondary)] font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-[#eab308]" />
          <span>Congestion</span>
        </li>
        <li className="flex items-center gap-2 text-[var(--text-secondary)] font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-[#a855f7]" />
          <span>Combined defects</span>
        </li>
      </ul>
    </GlassPanel>
  );
}

function RouteInfoPopup({
  journey,
  onClose,
  onOpenReport,
}: {
  journey: Journey;
  onClose: () => void;
  onOpenReport: () => void;
}) {
  const defects = journey.detections.filter(
    (d) => d.type === 'ROAD_DEFECT' || d.type === 'ROAD_BLOCKAGE'
  ).length;
  const traffic = journey.detections.filter((d) => d.type === 'TRAFFIC').length;
  const safety = journey.detections.filter((d) => d.type === 'SAFETY').length;

  return (
    <GlassPanel className="p-4 w-[320px] shadow-2xl">
      <div className="flex items-start justify-between border-b border-[var(--border-subtle)] pb-2.5 mb-3">
        <div className="flex flex-col min-w-0 pr-2">
          <div className="flex items-center gap-1.5">
            <RouteIcon className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.5} />
            <span className="font-mono text-xs font-bold text-[var(--text-primary)] truncate">
              {journey.bus.name} · {journey.route.name}
            </span>
          </div>
          <span className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5 font-medium">
            {journey.route.description}
          </span>
        </div>
        <button
          onClick={onClose}
          className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer p-0.5"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-2.5 mb-3.5">
        <div className="flex justify-between items-center text-xs">
          <span className="text-[var(--text-secondary)] font-medium">Status</span>
          <StatusDot
            status={journey.status === 'COMPLETED' ? 'success' : 'info'}
            label={journey.status === 'COMPLETED' ? 'Completed' : 'In transit'}
          />
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-[var(--text-secondary)] font-medium">Distance</span>
          <span className="font-mono text-[var(--text-primary)] font-bold">
            {journey.route.distance_km} km · 33 min
          </span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-[var(--text-secondary)] font-medium">Findings</span>
          <span className="font-mono font-bold text-[var(--text-primary)]">
            {journey.detections.length} detections
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
          <div className="bg-[var(--surface-raised)]/90 p-2 rounded-lg border border-[var(--border-subtle)] shadow-xs">
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">Defects</div>
            <div className="font-mono text-sm font-bold text-[#F87171]">{defects}</div>
          </div>
          <div className="bg-[var(--surface-raised)]/90 p-2 rounded-lg border border-[var(--border-subtle)] shadow-xs">
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">Traffic</div>
            <div className="font-mono text-sm font-bold text-[#FBBF24]">{traffic}</div>
          </div>
          <div className="bg-[var(--surface-raised)]/90 p-2 rounded-lg border border-[var(--border-subtle)] shadow-xs">
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">Safety</div>
            <div className="font-mono text-sm font-bold text-[var(--accent)]">{safety}</div>
          </div>
        </div>
      </div>

      <Button
        variant="secondary"
        size="sm"
        fullWidth
        icon={<FileText className="w-3.5 h-3.5" />}
        onClick={onOpenReport}
      >
        View route report
      </Button>
    </GlassPanel>
  );
}

export function LiveMap() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapTheme, setMapTheme] = useState<MapTheme>('default');
  const [searchParams] = useSearchParams();
  const [selectedJourney, setSelectedJourney] = useState<Journey | null>(null);
  const busMarkerRef = useRef<Marker | null>(null);
  const [workOrderData, setWorkOrderData] = useState<WorkOrderData | null>(null);
  const [isWorkOrderOpen, setIsWorkOrderOpen] = useState(false);
  const { theme } = useTheme();
  useLiveStream();

  const { data: buses, isLoading: busesLoading, error: busesError, refetch: refetchBuses } = useQuery({
    queryKey: ['buses'],
    queryFn: fetchBuses,
  });

  const { data: routes, isLoading: routesLoading } = useQuery({
    queryKey: ['routes'],
    queryFn: fetchRoutes,
  });

  const { data: journeys, isLoading: journeysLoading } = useQuery({
    queryKey: ['journeys'],
    queryFn: fetchJourneys,
  });

  const safeBuses = buses?.length ? buses : MOCK_BUSES;
  const safeRoutes = routes?.length ? routes : MOCK_ROUTES;
  const safeJourneys = journeys?.length ? journeys : MOCK_JOURNEYS;
  const isLoading = busesLoading || routesLoading || journeysLoading;

  const setMapContainer = useCallback((el: HTMLDivElement | null) => {
    mapContainerRef.current = el;
    if (el && !mapRef.current) {
      const map = new MapLibreMap({
        container: el,
        style: MAP_STYLE as any,
        center: RAIPUR_CENTER,
        zoom: 12.5,
        attributionControl: false,
      });

      map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');

      const markReady = () => {
        setMapReady(true);
        map.resize();
      };
      map.on('load', markReady);
      map.on('styledata', () => {
        if (map.isStyleLoaded()) markReady();
      });
      if (map.isStyleLoaded()) markReady();

      mapRef.current = map;
    }
  }, []);

  // Cleanup map on unmount
  useEffect(() => {
    const handleResize = () => mapRef.current?.resize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (busMarkerRef.current) {
        busMarkerRef.current.remove();
        busMarkerRef.current = null;
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      setMapReady(false);
    };
  }, []);

  // Update theme when changed
  useEffect(() => {
    if (!mapRef.current || !mapReady) return;
    applyMapTheme(mapRef.current, mapTheme, theme);
  }, [mapTheme, theme, mapReady]);

  // Select journey from URL query (?journey=1)
  useEffect(() => {
    const journeyId = searchParams.get('journey');
    if (journeyId && safeJourneys.length > 0) {
      const match = safeJourneys.find((j) => j.id === Number(journeyId));
      if (match) setSelectedJourney(match);
    }
  }, [searchParams, safeJourneys]);

  // Auto-fit route corridor on load
  const hasAutoFittedRef = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || hasAutoFittedRef.current) return;

    const targetRoute = selectedJourney?.route || safeJourneys[0]?.route || safeRoutes[0];
    const coords = parseRouteCoords(targetRoute?.geojson_path);
    if (coords.length > 1) {
      return fitRouteBounds(map, coords, { padding: 40, maxZoom: 15, duration: 1200 }, () => {
        hasAutoFittedRef.current = true;
      });
    }
  }, [mapReady, safeRoutes, safeJourneys, selectedJourney]);

  const handleSelectRouteRef = useRef<(routeId: number) => void>(() => {});
  handleSelectRouteRef.current = (routeId: number) => {
    const j = safeJourneys.find((item) => item.route_id === routeId) || null;
    setSelectedJourney(j);
  };

  // Render Routes and Condition Corridors
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !safeRoutes.length) return;

    const renderLayers = () => {
      renderRouteCorridorLayers({
        map,
        prefix: 'lm',
        routes: safeRoutes,
        journeys: safeJourneys,
        selectedRouteId: selectedJourney?.route_id ?? null,
        onSelectRouteRef: handleSelectRouteRef,
      });
    };

    renderLayers();
    const t1 = window.setTimeout(renderLayers, 200);
    const t2 = window.setTimeout(renderLayers, 600);
    map.on('idle', renderLayers);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      map.off('idle', renderLayers);
    };
  }, [mapReady, mapTheme, theme, safeRoutes, safeJourneys, selectedJourney]);

  // Sync Bus Marker and live telemetry updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !safeBuses.length) return;

    const bus01 = safeBuses[0];
    const activeJourney = safeJourneys.find((j) => j.bus.name === bus01.name) || safeJourneys[0] || null;
    const fallbackCoord = parseRouteCoords(activeJourney?.route?.geojson_path)[0] || [81.6658, 21.1342];
    const busPos: [number, number] = [
      bus01.last_lon || fallbackCoord[0],
      bus01.last_lat || fallbackCoord[1],
    ];

    if (!busMarkerRef.current) {
      const busEl = createBusMarkerElement(bus01.name || 'BUS-01', (e) => {
        e.stopPropagation();
        if (activeJourney) setSelectedJourney(activeJourney);
      });
      busMarkerRef.current = new Marker({ element: busEl }).setLngLat(busPos).addTo(map);
    } else {
      busMarkerRef.current.setLngLat(busPos);
    }

    const handleBusTelemetry = (e: any) => {
      const coords = e.detail?.coordinates;
      if (!coords || !busMarkerRef.current) return;
      busMarkerRef.current.setLngLat([coords[0], coords[1]]);
      map.triggerRepaint();
    };
    window.addEventListener('flint:bus-telemetry', handleBusTelemetry);
    return () => window.removeEventListener('flint:bus-telemetry', handleBusTelemetry);
  }, [mapReady, safeBuses, safeJourneys]);

  if (busesError) {
    return <ErrorState message="Could not load corridor map data." onRetry={() => refetchBuses()} />;
  }

  return (
    <div className="h-full w-full relative overflow-hidden bg-[var(--bg-base)]">
      {/* Full-Bleed Map Canvas */}
      <div ref={setMapContainer} className="absolute inset-0 w-full h-full" />

      {isLoading && (
        <div className="absolute inset-0 z-30 bg-[var(--bg-base)]/50 backdrop-blur-xs flex items-center justify-center">
          <LoadingState message="Loading geographic telemetry..." />
        </div>
      )}

      {/* Floating Basemap Controls (Top-Right) */}
      <div className="absolute top-3 right-3 z-20 pointer-events-auto">
        <GlassPanel className="p-1 flex items-center gap-1 shadow-lg">
          <button
            onClick={() => setMapTheme('default')}
            title="Roads view"
            className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              mapTheme === 'default'
                ? 'bg-[var(--surface-raised)] text-[var(--text-primary)] font-semibold shadow-xs border border-[var(--border-subtle)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" strokeWidth={1.5} />
            Roads
          </button>
          <button
            onClick={() => setMapTheme('satellite')}
            title="Satellite view"
            className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              mapTheme === 'satellite'
                ? 'bg-[var(--surface-raised)] text-[var(--text-primary)] font-semibold shadow-xs border border-[var(--border-subtle)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Satellite className="w-3.5 h-3.5" strokeWidth={1.5} />
            Satellite
          </button>
        </GlassPanel>
      </div>

      {/* Floating Left: Fleet Corridors */}
      <div className="absolute top-3 left-3 z-20 pointer-events-auto">
        <FleetPanel
          buses={safeBuses}
          journeys={safeJourneys}
          selectedJourneyId={selectedJourney?.id || null}
          onSelectJourney={setSelectedJourney}
        />
      </div>

      {/* Floating Bottom Left: Road Conditions Legend */}
      <div className="absolute bottom-4 left-4 z-10 pointer-events-auto">
        <RoadConditionsPanel />
      </div>

      {/* Selected Route Info Popup */}
      {selectedJourney && (
        <div className="absolute bottom-4 left-64 z-30 pointer-events-auto">
          <RouteInfoPopup
            journey={selectedJourney}
            onClose={() => setSelectedJourney(null)}
            onOpenReport={() => {
              const det = selectedJourney.detections?.[0];
              setWorkOrderData({
                ticketId: `PWD-RAI-2026-${String(det?.id || 1042)}`,
                defectType: det?.type || 'ROAD_DEFECT',
                severity: (det?.severity as any) || 'CRITICAL',
                lat: det?.lat || 21.2514,
                lon: det?.lon || 81.6296,
                streetName: `${selectedJourney.route.name} (${selectedJourney.route.description})`,
                confidence: det?.confidence || 0.94,
                evidenceUrl: det?.evidence_url,
                videoTimestamp: (det as any)?.video_timestamp_sec,
                trafficWeight: 3.0,
                detectedAt: det?.timestamp || new Date().toISOString(),
                busId: selectedJourney.bus.name,
              });
              setIsWorkOrderOpen(true);
            }}
          />
        </div>
      )}

      {/* Work Order Modal */}
      <WorkOrderModal
        isOpen={isWorkOrderOpen}
        onClose={() => setIsWorkOrderOpen(false)}
        data={workOrderData}
      />
    </div>
  );
}
