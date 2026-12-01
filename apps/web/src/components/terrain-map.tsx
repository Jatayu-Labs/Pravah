'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Globe, Layers, Mountain, RotateCcw } from 'lucide-react';
import {
  RISK_COLORS,
  type RiskLevel,
  type ZoneFeatureCollection,
  type ZoneProperties,
} from '@/lib/types';
import { cn } from '@/lib/utils';

type BasemapMode = 'satellite' | 'topo' | 'dark';

interface TerrainMapProps {
  geojson: ZoneFeatureCollection | null;
  selectedZoneId: string | null;
  onSelectZone: (zoneId: string) => void;
  regionFilter: string;
  onRegionFilterChange: (region: string) => void;
  flyToCenter?: [number, number] | null;
}

const REGION_VIEWS: Record<string, { center: [number, number]; zoom: number }> = {
  All: { center: [79.15, 30.55], zoom: 9.6 },
  Chamoli: { center: [79.28, 30.56], zoom: 10.2 },
  Rudraprayag: { center: [79.08, 30.43], zoom: 10.4 },
  Uttarkashi: { center: [78.92, 30.62], zoom: 10.2 },
};

const TERRAIN_SPEC = {
  source: 'terrain-dem',
  exaggeration: 1.8,
};

export function TerrainMap({
  geojson,
  selectedZoneId,
  onSelectZone,
  regionFilter,
  onRegionFilterChange,
  flyToCenter,
}: TerrainMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const is3DRef = useRef(true);
  const [mapReady, setMapReady] = useState(false);
  const [is3D, setIs3D] = useState(true);
  const [isGlobeZoom, setIsGlobeZoom] = useState(false);
  const [basemap, setBasemap] = useState<BasemapMode>('satellite');
  const [hovered, setHovered] = useState<{
    props: ZoneProperties;
    x: number;
    y: number;
  } | null>(null);

  const onSelectRef = useRef(onSelectZone);
  onSelectRef.current = onSelectZone;
  is3DRef.current = is3D;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    setWorkerUrl('/maplibre-gl-worker.mjs');

    const map = new MapLibreMap({
      container: el,
      style: {
        version: 8,
        projection: { type: 'globe' },
        sky: {
          'sky-color': '#090d16',
          'horizon-color': '#1d2d44',
          'fog-color': '#131b29',
          'atmosphere-blend': 0.85,
        },
        sources: {
          'esri-satellite': {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 18,
            attribution: '&copy; Esri, Maxar, Earthstar Geographics',
          },
          'osm-topo': {
            type: 'raster',
            tiles: ['https://a.tile.opentopomap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            maxzoom: 16,
            attribution: '&copy; OpenTopoMap (CC-BY-SA)',
          },
          'carto-dark': {
            type: 'raster',
            tiles: [
              'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
              'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
            ],
            tileSize: 256,
            attribution: '&copy; OpenStreetMap &copy; CARTO',
          },
          'carto-labels': {
            type: 'raster',
            tiles: [
              'https://a.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png',
              'https://b.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png',
            ],
            tileSize: 256,
          },
          'terrain-dem': {
            type: 'raster-dem',
            tiles: [
              'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
            ],
            tileSize: 256,
            maxzoom: 14,
            encoding: 'terrarium',
          },
          'hillshade-dem': {
            type: 'raster-dem',
            tiles: [
              'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
            ],
            tileSize: 256,
            maxzoom: 14,
            encoding: 'terrarium',
          },
        },
        layers: [
          {
            id: 'basemap-satellite',
            type: 'raster',
            source: 'esri-satellite',
            layout: { visibility: 'visible' },
          },
          {
            id: 'basemap-topo',
            type: 'raster',
            source: 'osm-topo',
            layout: { visibility: 'none' },
          },
          {
            id: 'basemap-dark',
            type: 'raster',
            source: 'carto-dark',
            layout: { visibility: 'none' },
          },
          {
            id: 'hillshade',
            type: 'hillshade',
            source: 'hillshade-dem',
            paint: {
              'hillshade-exaggeration': 0.38,
              'hillshade-shadow-color': '#0b0a09',
              'hillshade-highlight-color': '#faf9f5',
              'hillshade-accent-color': '#cc785c',
            },
          },
        ],
        terrain: TERRAIN_SPEC,
      },
      center: REGION_VIEWS.All.center,
      zoom: REGION_VIEWS.All.zoom,
      pitch: 56,
      bearing: -18,
      maxPitch: 75,
    });

    map.addControl(new NavigationControl({ visualizePitch: true }), 'bottom-right');

    // Keep DEM terrain disabled at planetary zoom (< 6) so the 3D Earth sphere stays a crisp 1:1 circle
    const syncTerrainByZoom = () => {
      const z = map.getZoom();
      const wantTerrain = is3DRef.current && z >= 6;
      const hasTerrain = Boolean(map.getTerrain());
      if (wantTerrain && !hasTerrain) {
        map.setTerrain(TERRAIN_SPEC);
        if (map.getLayer('hillshade')) {
          map.setLayoutProperty('hillshade', 'visibility', 'visible');
        }
      } else if (!wantTerrain && hasTerrain) {
        map.setTerrain(null);
        if (map.getLayer('hillshade')) {
          map.setLayoutProperty('hillshade', 'visibility', 'none');
        }
      }
      setIsGlobeZoom(z < 5.5);
    };

    map.on('zoomend', syncTerrainByZoom);

    map.on('load', () => {
      map.resize();

      map.addSource('zones', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'zones-fill',
        type: 'fill',
        source: 'zones',
        paint: {
          'fill-color': [
            'match',
            ['get', 'level'],
            'red',
            RISK_COLORS.red.fill,
            'orange',
            RISK_COLORS.orange.fill,
            'yellow',
            RISK_COLORS.yellow.fill,
            RISK_COLORS.green.fill,
          ],
          'fill-opacity': [
            'case',
            ['==', ['get', 'id'], ''],
            0.62,
            0.34,
          ],
        },
      });

      map.addLayer({
        id: 'zones-outline',
        type: 'line',
        source: 'zones',
        paint: {
          'line-color': [
            'match',
            ['get', 'level'],
            'red',
            RISK_COLORS.red.fill,
            'orange',
            RISK_COLORS.orange.fill,
            'yellow',
            RISK_COLORS.yellow.fill,
            'rgba(250, 249, 245, 0.42)',
          ],
          'line-width': 1.25,
        },
      });

      map.addLayer({
        id: 'zones-selected',
        type: 'line',
        source: 'zones',
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'line-color': '#faf9f5',
          'line-width': 3,
        },
      });

      map.addLayer({
        id: 'labels-overlay',
        type: 'raster',
        source: 'carto-labels',
        layout: { visibility: 'visible' },
        paint: {
          'raster-opacity': 0.92,
        },
      });

      map.on('mousemove', 'zones-fill', (e) => {
        map.getCanvas().style.cursor = 'pointer';
        const feat = e.features?.[0];
        if (!feat || !feat.properties) return;
        const props = feat.properties as unknown as ZoneProperties;
        setHovered({
          props,
          x: e.point.x,
          y: e.point.y,
        });
      });

      map.on('mouseleave', 'zones-fill', () => {
        map.getCanvas().style.cursor = '';
        setHovered(null);
      });

      map.on('click', 'zones-fill', (e) => {
        const feat = e.features?.[0];
        const id = feat?.properties?.id;
        if (typeof id === 'string') {
          onSelectRef.current(id);
        }
      });

      setMapReady(true);
    });

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(el);

    mapRef.current = map;

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemap mode (Satellite Earth / Topographic / Dark)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.setLayoutProperty(
      'basemap-satellite',
      'visibility',
      basemap === 'satellite' ? 'visible' : 'none'
    );
    map.setLayoutProperty(
      'basemap-topo',
      'visibility',
      basemap === 'topo' ? 'visible' : 'none'
    );
    map.setLayoutProperty(
      'basemap-dark',
      'visibility',
      basemap === 'dark' ? 'visible' : 'none'
    );
    map.setLayoutProperty(
      'labels-overlay',
      'visibility',
      basemap === 'satellite' ? 'visible' : 'none'
    );
  }, [basemap, mapReady]);

  // Sync GeoJSON data & region filter
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !geojson) return;

    const filtered: ZoneFeatureCollection =
      regionFilter === 'All'
        ? geojson
        : {
            type: 'FeatureCollection',
            features: geojson.features.filter(
              (f) => f.properties.region === regionFilter
            ),
          };

    const source = map.getSource('zones') as GeoJSONSource | undefined;
    source?.setData(filtered as GeoJSON.FeatureCollection);
  }, [geojson, mapReady, regionFilter]);

  // Highlight selected zone
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const id = selectedZoneId ?? '';
    if (map.getLayer('zones-selected')) {
      map.setFilter('zones-selected', ['==', ['get', 'id'], id]);
    }
    if (map.getLayer('zones-fill')) {
      map.setPaintProperty('zones-fill', 'fill-opacity', [
        'case',
        ['==', ['get', 'id'], id],
        0.66,
        0.34,
      ]);
    }
  }, [selectedZoneId, mapReady]);

  useEffect(() => {
    if (!flyToCenter || !mapReady || !mapRef.current) return;
    setIsGlobeZoom(false);
    if (is3D) {
      mapRef.current.setTerrain(TERRAIN_SPEC);
    }
    mapRef.current.flyTo({
      center: flyToCenter,
      zoom: 10.3,
      pitch: is3D ? 56 : 0,
      bearing: is3D ? -18 : 0,
      duration: 1100,
    });
  }, [flyToCenter, mapReady, is3D]);

  const handleRegionClick = (region: string) => {
    const map = mapRef.current;
    setIsGlobeZoom(false);
    onRegionFilterChange(region);
    if (map && is3D) {
      map.setTerrain(TERRAIN_SPEC);
      if (map.getLayer('hillshade')) {
        map.setLayoutProperty('hillshade', 'visibility', 'visible');
      }
    }
    const view = REGION_VIEWS[region] ?? REGION_VIEWS.All;
    map?.flyTo({
      center: view.center,
      zoom: view.zoom,
      pitch: is3D ? 56 : 0,
      bearing: is3D ? -18 : 0,
      duration: 1000,
    });
  };

  const toggleGlobeSpaceView = () => {
    const map = mapRef.current;
    if (!map) return;
    if (!isGlobeZoom) {
      setIsGlobeZoom(true);
      // Disable DEM terrain extrusion when viewing full planet sphere so ratio stays 1:1 round
      map.setTerrain(null);
      if (map.getLayer('hillshade')) {
        map.setLayoutProperty('hillshade', 'visibility', 'none');
      }
      map.flyTo({
        center: [79.0, 23.0],
        zoom: 2.0,
        pitch: 0,
        bearing: 0,
        duration: 1300,
      });
    } else {
      setIsGlobeZoom(false);
      if (is3D) {
        map.setTerrain(TERRAIN_SPEC);
        if (map.getLayer('hillshade')) {
          map.setLayoutProperty('hillshade', 'visibility', 'visible');
        }
      }
      const view = REGION_VIEWS[regionFilter] ?? REGION_VIEWS.All;
      map.flyTo({
        center: view.center,
        zoom: view.zoom,
        pitch: is3D ? 56 : 0,
        bearing: is3D ? -18 : 0,
        duration: 1300,
      });
    }
  };

  const toggle3D = () => {
    const map = mapRef.current;
    if (!map) return;
    const next = !is3D;
    setIs3D(next);
    if (next && map.getZoom() >= 6) {
      map.setTerrain(TERRAIN_SPEC);
      if (map.getLayer('hillshade')) {
        map.setLayoutProperty('hillshade', 'visibility', 'visible');
      }
      map.easeTo({ pitch: 56, bearing: -18, duration: 600 });
    } else {
      map.setTerrain(null);
      if (map.getLayer('hillshade')) {
        map.setLayoutProperty('hillshade', 'visibility', 'none');
      }
      map.easeTo({ pitch: 0, bearing: 0, duration: 600 });
    }
  };

  const resetView = () => {
    const map = mapRef.current;
    if (!map) return;
    setIsGlobeZoom(false);
    if (is3D) {
      map.setTerrain(TERRAIN_SPEC);
      if (map.getLayer('hillshade')) {
        map.setLayoutProperty('hillshade', 'visibility', 'visible');
      }
    }
    const view = REGION_VIEWS[regionFilter] ?? REGION_VIEWS.All;
    map.flyTo({
      center: view.center,
      zoom: view.zoom,
      pitch: is3D ? 56 : 0,
      bearing: is3D ? -18 : 0,
      duration: 900,
    });
  };

  return (
    <div className="relative h-[540px] lg:h-[660px] w-full overflow-hidden rounded-2xl border border-[#252320] bg-[#090d16] shadow-lg">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top Controls Overlay (non-overlapping responsive flex) */}
      <div className="pointer-events-none absolute top-3 inset-x-3 z-10 flex flex-wrap items-center justify-between gap-2">
        {/* Region Jump Pills */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-full border border-white/15 bg-[#181715]/88 p-1 backdrop-blur-md">
          {(['All', 'Chamoli', 'Rudraprayag', 'Uttarkashi'] as const).map((region) => (
            <button
              key={region}
              type="button"
              onClick={() => handleRegionClick(region)}
              className={cn(
                'rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                regionFilter === region && !isGlobeZoom
                  ? 'bg-[#cc785c] text-white'
                  : 'text-[#d5d2cb] hover:text-white'
              )}
            >
              {region === 'All' ? 'All Belt' : region}
            </button>
          ))}
        </div>

        {/* Basemap Switcher + Earth Globe + 3D Relief */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded-lg border border-white/15 bg-[#181715]/88 p-0.5 backdrop-blur-md">
            <Layers className="ml-1.5 mr-1 h-3.5 w-3.5 text-[#cc785c]" />
            {(
              [
                ['satellite', 'Earth'],
                ['topo', 'Topo'],
                ['dark', 'Dark'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBasemap(mode)}
                className={cn(
                  'rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                  basemap === mode
                    ? 'bg-[#cc785c] text-white'
                    : 'text-[#a09d96] hover:text-white'
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleGlobeSpaceView}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium backdrop-blur-md transition-colors cursor-pointer',
              isGlobeZoom
                ? 'border-[#cc785c] bg-[#cc785c] text-white'
                : 'border-white/15 bg-[#181715]/88 text-[#d5d2cb] hover:text-white'
            )}
            title="Zoom out to 3D Earth Globe"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{isGlobeZoom ? 'Zoom to Belt' : '3D Earth'}</span>
          </button>

          <button
            type="button"
            onClick={toggle3D}
            className={cn(
              'inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium backdrop-blur-md transition-colors cursor-pointer',
              is3D
                ? 'border-[#cc785c]/60 bg-[#cc785c]/25 text-[#faf9f5]'
                : 'border-white/15 bg-[#181715]/88 text-[#a09d96] hover:text-white'
            )}
            title="Toggle 3D Terrain"
          >
            <Mountain className="h-3.5 w-3.5" />
            <span>{is3D ? '3D' : '2D'}</span>
          </button>

          <button
            type="button"
            onClick={resetView}
            className="inline-flex items-center justify-center rounded-lg border border-white/15 bg-[#181715]/88 p-1.5 text-[#a09d96] backdrop-blur-md hover:text-white cursor-pointer"
            title="Reset camera"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom-left Risk Legend */}
      <div className="absolute bottom-3.5 left-3.5 z-10 rounded-xl border border-white/15 bg-[#181715]/88 px-3.5 py-2.5 backdrop-blur-md">
        <div className="text-[10px] font-medium uppercase tracking-[1.4px] text-[#a09d96] mb-1.5">
          Flash Flood Risk
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[#faf9f5]">
          {(['green', 'yellow', 'orange', 'red'] as RiskLevel[]).map((lvl) => (
            <div key={lvl} className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: RISK_COLORS[lvl].fill }}
              />
              <span className="capitalize">{lvl}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Hover Tooltip */}
      {hovered && (
        <div
          className="pointer-events-none absolute z-20 w-52 rounded-xl border border-white/15 bg-[#181715]/95 p-3 text-xs text-[#faf9f5] shadow-2xl backdrop-blur-md"
          style={{
            left: Math.min(hovered.x + 14, 420),
            top: Math.max(hovered.y - 10, 12),
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold text-white">
              {hovered.props.name}
            </span>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase"
              style={{
                backgroundColor: `${RISK_COLORS[hovered.props.level]?.fill ?? '#5db872'}33`,
                color: RISK_COLORS[hovered.props.level]?.fill ?? '#5db872',
              }}
            >
              {hovered.props.level}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-[#a09d96]">
            {hovered.props.region} District
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-white/10 pt-2 font-mono text-[11px]">
            <div>
              <span className="text-[#a09d96]">Score </span>
              <span className="text-white">
                {Number(hovered.props.risk_score ?? 0).toFixed(2)}
              </span>
            </div>
            <div>
              <span className="text-[#a09d96]">Slope </span>
              <span className="text-white">
                {Number(hovered.props.slope_mean ?? 0).toFixed(1)}&deg;
              </span>
            </div>
            <div>
              <span className="text-[#a09d96]">Elev </span>
              <span className="text-white">
                {Math.round(Number(hovered.props.elevation_mean ?? 0))}m
              </span>
            </div>
            <div>
              <span className="text-[#a09d96]">Relief </span>
              <span className="text-white">
                {Math.round(Number(hovered.props.relief ?? 0))}m
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
