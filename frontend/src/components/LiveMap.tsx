import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Circle,
  GoogleMap,
  OverlayView,
  Polyline,
  useJsApiLoader,
} from '@react-google-maps/api'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Coffee, Fuel, Navigation, Toilet, Zap } from 'lucide-react'
import {
  CORRIDOR_CENTER,
  CORRIDOR_HOTSPOTS,
  CORRIDOR_PIT_STOPS,
  CORRIDOR_STORES,
  CorridorAmenity,
  CorridorRider,
  computeNh648RoadPath,
  interpolateCorridorPath,
  LatLng,
  NH648_WAYPOINTS,
} from '../data/corridorTwin'
import {
  GraphNode,
  interpolatePolylinePoint,
  PRIMARY_CORRIDOR_HUBS,
} from '../data/corridorGraph'
import { OptimizeRouteResponse } from '../services/corridorApi'

export type SimulationPhase = 'exploring' | 'pinning' | 'traversing'

export interface LiveMapProps {
  fatigueDispatchActive: boolean
  orderBatchingActive: boolean
  optimizedRouteActive: boolean
  demandForecastActive: boolean
  surgeWaveActive: boolean
  riderPositioningActive: boolean
  riders: CorridorRider[]
  optimizedRoute: OptimizeRouteResponse | null
  batchStops: LatLng[]
  startId: string
  endId: string
  showGreedyOverlay: boolean
  mapClickMode: 'start' | 'end'
  simulationRunKey: number
  onSelectHubFromMap: (nodeId: string) => void
  onTelemetryTick?: (telemetry: {
    phase: SimulationPhase
    progress01: number
    traveledKm: number
    totalKm: number
    speedKmh: number
    remainingMin: number
  }) => void
}

const GOOGLE_MAP_LIBRARIES: ('geometry' | 'places')[] = ['geometry', 'places']
const PLACEHOLDER_GMAPS_KEYS = new Set([
  '',
  'your_google_maps_api_key_here',
  'YOUR_GOOGLE_MAPS_API_KEY',
  'changeme',
])

const DARK_MAP_STYLES: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#070B17' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#05070F' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#94A3B8' }] },
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#172033' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#1E293B' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#04060E' }] },
]

const centerOffset = (width: number, height: number) => ({
  x: -(width / 2),
  y: -(height / 2),
})

const directionsCache = new Map<string, LatLng[]>()

function useSimulationPhases(
  optimizedRoute: OptimizeRouteResponse | null,
  simulationRunKey: number,
  activePolyline: LatLng[],
  onTelemetryTick?: LiveMapProps['onTelemetryTick'],
) {
  const [phase, setPhase] = useState<SimulationPhase>('traversing')
  const [riderProgress, setRiderProgress] = useState(0)

  useEffect(() => {
    if (!optimizedRoute) return
    setPhase('exploring')
    setRiderProgress(0)

    const tPin = window.setTimeout(() => setPhase('pinning'), 600)
    const tTraverse = window.setTimeout(() => setPhase('traversing'), 1100)
    return () => {
      window.clearTimeout(tPin)
      window.clearTimeout(tTraverse)
    }
  }, [optimizedRoute?.startId, optimizedRoute?.endId, simulationRunKey])

  useEffect(() => {
    if (phase !== 'traversing' || !optimizedRoute) return
    const timer = window.setInterval(() => {
      setRiderProgress((prev) => (prev >= 1 ? 0 : Math.min(1, prev + 0.014)))
    }, 100)
    return () => window.clearInterval(timer)
  }, [phase, optimizedRoute])

  const totalKm = optimizedRoute?.routeDistanceKm ?? 0
  const baseSpeed = optimizedRoute?.optimizedPath.speedKmh ?? 26
  const totalEta = optimizedRoute?.updatedEtaMin ?? 0
  const activeRiderPos = useMemo(
    () => interpolatePolylinePoint(activePolyline, riderProgress),
    [activePolyline, riderProgress],
  )
  const traveledKm = Number((totalKm * riderProgress).toFixed(2))
  const currentSpeedKmh =
    phase === 'traversing'
      ? Math.min(28, Math.round(baseSpeed - Math.sin(riderProgress * Math.PI * 3) * 2))
      : 0
  const remainingMin = Number(Math.max(0.5, totalEta * (1 - riderProgress * 0.92)).toFixed(1))

  useEffect(() => {
    if (!onTelemetryTick || !optimizedRoute) return
    onTelemetryTick({
      phase,
      progress01: riderProgress,
      traveledKm,
      totalKm,
      speedKmh: currentSpeedKmh,
      remainingMin,
    })
  }, [phase, riderProgress, traveledKm, totalKm, currentSpeedKmh, remainingMin, optimizedRoute, onTelemetryTick])

  return {
    phase,
    riderProgress,
    activeRiderPos,
    traveledKm,
    totalKm,
    currentSpeedKmh,
    remainingMin,
  }
}

function useSmoothCorridorRiders(
  riders: CorridorRider[],
  fatigueDispatchActive: boolean,
  riderPositioningActive: boolean,
) {
  const [phaseTick, setPhaseTick] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPhaseTick((p) => (p + 1) % 10000)
    }, 240)
    return () => window.clearInterval(timer)
  }, [])

  return useMemo(() => {
    return riders.map((rider, idx) => {
      const isFatigued = rider.fatigue > 75
      const pit = CORRIDOR_PIT_STOPS[idx % CORRIDOR_PIT_STOPS.length]
      const hotspot = CORRIDOR_HOTSPOTS[(idx + 1) % CORRIDOR_HOTSPOTS.length]

      const destLat =
        fatigueDispatchActive && isFatigued
          ? pit.lat
          : riderPositioningActive && rider.status === 'idle'
            ? hotspot.lat
            : rider.targetLat
      const destLng =
        fatigueDispatchActive && isFatigued
          ? pit.lng
          : riderPositioningActive && rider.status === 'idle'
            ? hotspot.lng
            : rider.targetLng

      const path = computeNh648RoadPath(rider.lat, rider.lng, destLat, destLng)
      if (rider.status === 'pit_stop' && !fatigueDispatchActive) {
        return { rider, pos: { lat: rider.lat, lng: rider.lng }, path, isFatigued }
      }
      const t = ((phaseTick * 0.02 + idx * 0.07) % 0.85) + 0.08
      const pos = interpolateCorridorPath(path, t)
      return { rider, pos, path, isFatigued }
    })
  }, [riders, fatigueDispatchActive, riderPositioningActive, phaseTick])
}

/* -------------------------------------------------------------------------- */
/* Keyless OpenStreetMap Fallback (dark filter applied ONLY to tile pane)     */
/* -------------------------------------------------------------------------- */
const DarkOsmFallbackPane: React.FC<LiveMapProps> = ({
  fatigueDispatchActive,
  orderBatchingActive,
  optimizedRouteActive,
  demandForecastActive,
  surgeWaveActive,
  riderPositioningActive,
  riders,
  optimizedRoute,
  batchStops,
  startId,
  endId,
  showGreedyOverlay,
  simulationRunKey,
  onSelectHubFromMap,
  onTelemetryTick,
}) => {
  const mapElRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const [selectedResource, setSelectedResource] = useState<CorridorAmenity | null>(null)

  const smoothRiders = useSmoothCorridorRiders(
    riders,
    fatigueDispatchActive,
    riderPositioningActive,
  )

  const activePolyline = useMemo(() => {
    if (optimizedRoute?.optimizedPath?.coords?.length) {
      return optimizedRoute.optimizedPath.coords
    }
    return NH648_WAYPOINTS
  }, [optimizedRoute])

  const {
    phase,
    activeRiderPos,
    traveledKm,
    totalKm,
    currentSpeedKmh,
    remainingMin,
  } = useSimulationPhases(optimizedRoute, simulationRunKey, activePolyline, onTelemetryTick)

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return
    const map = L.map(mapElRef.current, {
      center: [CORRIDOR_CENTER.lat, CORRIDOR_CENTER.lng],
      zoom: 11,
      zoomControl: true,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map)
    map.fitBounds(
      L.latLngBounds(CORRIDOR_STORES.map((s) => [s.lat, s.lng] as [number, number])),
      { padding: [36, 36] },
    )
    const group = L.layerGroup().addTo(map)
    mapRef.current = map
    layerRef.current = group

    return () => {
      map.remove()
      mapRef.current = null
      layerRef.current = null
    }
  }, [])

  useEffect(() => {
    const group = layerRef.current
    if (!group) return
    group.clearLayers()

    // Base NH-648 corridor spine
    L.polyline(
      NH648_WAYPOINTS.map((p) => [p.lat, p.lng] as [number, number]),
      { color: '#334155', weight: 3.5, opacity: 0.55 },
    ).addTo(group)

    // Demand forecasting circles (zero hexagons)
    if (demandForecastActive) {
      CORRIDOR_HOTSPOTS.forEach((hs) => {
        L.circle([hs.lat, hs.lng], {
          radius: surgeWaveActive ? 1600 : 1050,
          color: '#FF5722',
          weight: 1.2,
          opacity: 0.55,
          fillColor: '#FF5722',
          fillOpacity: surgeWaveActive ? 0.18 : 0.08,
        })
          .bindTooltip(
            `${hs.name} • ${surgeWaveActive ? hs.surgeOrdersHr : hs.baseOrdersHr} orders/hr`,
          )
          .addTo(group)
      })
    }

    // Background rider vectors (subtle)
    smoothRiders.slice(0, 10).forEach((sr) => {
      if (fatigueDispatchActive && sr.isFatigued) {
        L.polyline(
          sr.path.map((p) => [p.lat, p.lng] as [number, number]),
          { color: '#10B981', weight: 1.8, opacity: 0.5, dashArray: '4 4' },
        ).addTo(group)
      } else if (riderPositioningActive && sr.rider.status === 'idle') {
        L.polyline(
          sr.path.map((p) => [p.lat, p.lng] as [number, number]),
          { color: '#38BDF8', weight: 1.5, opacity: 0.4, dashArray: '5 5' },
        ).addTo(group)
      }
    })

    // Phase 1: Flash explored A* graph edges (0.6s)
    if (phase === 'exploring' && optimizedRoute?.exploredEdges?.length) {
      optimizedRoute.exploredEdges.forEach(([a, b]) => {
        L.polyline(
          [
            [a.lat, a.lng],
            [b.lat, b.lng],
          ],
          { color: '#F59E0B', weight: 3.5, opacity: 0.9, dashArray: '4 4' },
        ).addTo(group)
      })
    }

    // Greedy Baseline Path overlay (dashed red)
    if (showGreedyOverlay && optimizedRoute?.greedyPath?.coords?.length) {
      L.polyline(
        optimizedRoute.greedyPath.coords.map((p) => [p.lat, p.lng] as [number, number]),
        { color: '#EF4444', weight: 3.2, opacity: 0.85, dashArray: '8 6' },
      )
        .bindTooltip(
          `Greedy Baseline: ${optimizedRoute.greedyPath.distanceKm} km • ${optimizedRoute.greedyPath.etaMin} min (ignores welfare)`,
        )
        .addTo(group)
    }

    // SwiftOps Constrained A* Winning Route (glowing cyan #00F0FF)
    if (phase !== 'exploring' && activePolyline.length > 1) {
      L.polyline(
        activePolyline.map((p) => [p.lat, p.lng] as [number, number]),
        { color: '#00F0FF', weight: 7, opacity: 0.28 },
      ).addTo(group)
      L.polyline(
        activePolyline.map((p) => [p.lat, p.lng] as [number, number]),
        { color: '#00F0FF', weight: 4.2, opacity: 0.98 },
      )
        .bindTooltip(
          `SwiftOps A* Optimal: ${optimizedRoute?.routeDistanceKm ?? 0} km • ${optimizedRoute?.updatedEtaMin ?? 0} min`,
        )
        .addTo(group)
    }

    // Order batching intermediate drop numbers
    if (orderBatchingActive && phase !== 'exploring') {
      batchStops.forEach((stop, idx) => {
        const stopIcon = L.divIcon({
          className: 'swiftops-stop',
          html: `<div style="background:#FF5722;color:#0A0A0A;border:2px solid #FFFFFF;border-radius:9999px;width:18px;height:18px;display:flex;align-items:center;justify-content:center;font-family:monospace;font-size:9px;font-weight:800;">${idx + 1}</div>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        })
        L.marker([stop.lat, stop.lng], { icon: stopIcon })
          .bindTooltip(`Batch Drop #${idx + 1} (${optimizedRoute?.batchSize || 3}x Batch)`)
          .addTo(group)
      })
    }

    // Phase 2 & 3: Verified EV Charging, Public Bathrooms & Rider Pit-Stops along winning route
    if (phase !== 'exploring' && optimizedRouteActive && optimizedRoute?.matchedResources?.length) {
      optimizedRoute.matchedResources.forEach((res) => {
        const badge =
          res.type === 'ev_charging'
            ? '⚡ EV'
            : res.type === 'public_toilet'
              ? '🚻 WC'
              : '☕ Pit'
        const borderCol =
          res.type === 'ev_charging'
            ? '#00F0FF'
            : res.type === 'public_toilet'
              ? '#A855F7'
              : '#10B981'
        const resIcon = L.divIcon({
          className: 'swiftops-resource',
          html: `<div style="white-space:nowrap;background:#070B14;border:1.5px solid ${borderCol};color:#FFFFFF;padding:2px 6px;border-radius:6px;font-family:monospace;font-size:9px;font-weight:700;box-shadow:0 2px 10px rgba(0,0,0,0.65);">${badge}</div>`,
          iconSize: [54, 20],
          iconAnchor: [27, 10],
        })
        const marker = L.marker([res.lat, res.lng], { icon: resIcon })
          .bindTooltip(`${res.name} • ${res.status}`)
          .addTo(group)
        marker.on('click', () => setSelectedResource(res))
      })
    }

    // Selectable Corridor Hubs (clickable to set Start / Destination)
    PRIMARY_CORRIDOR_HUBS.forEach((hub: GraphNode) => {
      const isStart = hub.id === startId
      const isEnd = hub.id === endId
      const border = isStart ? '#00F0FF' : isEnd ? '#FF5722' : '#334155'
      const tag = isStart ? 'START • ' : isEnd ? 'DEST • ' : ''
      const hubIcon = L.divIcon({
        className: 'swiftops-hub',
        html: `<div style="cursor:pointer;white-space:nowrap;background:#05070F;border:1.5px solid ${border};color:#FFFFFF;padding:2px 7px;border-radius:6px;font-size:10px;font-weight:700;box-shadow:0 2px 8px rgba(0,0,0,0.6);">${tag}${hub.shortName}</div>`,
        iconSize: [128, 22],
        iconAnchor: [64, 11],
      })
      const marker = L.marker([hub.lat, hub.lng], { icon: hubIcon })
        .bindTooltip(`Click to set ${hub.name}`)
        .addTo(group)
      marker.on('click', () => onSelectHubFromMap(hub.id))
    })

    // Background 35 fleet riders (dimmed slightly so active A* rider stands out)
    smoothRiders.forEach(({ rider, pos, isFatigued }) => {
      const color = isFatigued
        ? '#10B981'
        : rider.status === 'idle'
          ? '#38BDF8'
          : '#FF5722'
      const rIcon = L.divIcon({
        className: 'swiftops-rider',
        html: `<div style="width:8px;height:8px;border-radius:9999px;background:${color};opacity:0.7;border:1.5px solid #05070F;"></div>`,
        iconSize: [8, 8],
        iconAnchor: [4, 4],
      })
      L.marker([pos.lat, pos.lng], { icon: rIcon })
        .bindTooltip(`${rider.id} • ${rider.name} • Fatigue ${rider.fatigue}%`)
        .addTo(group)
    })

    // Phase 3: Active Glowing Simulation Rider moving along exact A* polyline
    if (phase === 'traversing' && optimizedRoute) {
      const activeIcon = L.divIcon({
        className: 'swiftops-active-rider',
        html: `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:9999px;background:#00F0FF;border:2.5px solid #FFFFFF;box-shadow:0 0 18px #00F0FF,0 0 32px rgba(0,240,255,0.65);"></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      })
      L.marker([activeRiderPos.lat, activeRiderPos.lng], { icon: activeIcon, zIndexOffset: 1000 })
        .bindTooltip(
          `${optimizedRoute.assignedRiderId} • ${currentSpeedKmh} km/h • ETA ${remainingMin}m`,
        )
        .addTo(group)
    }
  }, [
    fatigueDispatchActive,
    orderBatchingActive,
    optimizedRouteActive,
    demandForecastActive,
    surgeWaveActive,
    riderPositioningActive,
    smoothRiders,
    optimizedRoute,
    batchStops,
    phase,
    activePolyline,
    activeRiderPos,
    showGreedyOverlay,
    startId,
    endId,
    currentSpeedKmh,
    remainingMin,
    onSelectHubFromMap,
  ])

  return (
    <div className="dark-osm-map relative h-[480px] w-full overflow-hidden border border-white/10 bg-[#05070F]">
      <div ref={mapElRef} className="h-full w-full" />
      <SimulationHudOverlay
        phase={phase}
        traveledKm={traveledKm}
        totalKm={totalKm}
        currentSpeedKmh={currentSpeedKmh}
        remainingMin={remainingMin}
        optimizedRoute={optimizedRoute}
        selectedResource={selectedResource}
        onClearResource={() => setSelectedResource(null)}
      />
      <MapLegendOverlay
        showGreedyOverlay={showGreedyOverlay}
        demandForecastActive={demandForecastActive}
        engine="OpenStreetMap"
      />
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Google Maps Corridor Pane (@react-google-maps/api + DirectionsService)     */
/* -------------------------------------------------------------------------- */
const GoogleCorridorPane: React.FC<
  LiveMapProps & { apiKey: string; onAuthError: () => void }
> = ({
  apiKey,
  onAuthError,
  fatigueDispatchActive,
  orderBatchingActive,
  optimizedRouteActive,
  demandForecastActive,
  surgeWaveActive,
  riderPositioningActive,
  riders,
  optimizedRoute,
  batchStops,
  startId,
  endId,
  showGreedyOverlay,
  simulationRunKey,
  onSelectHubFromMap,
  onTelemetryTick,
}) => {
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: apiKey,
    libraries: GOOGLE_MAP_LIBRARIES,
  })
  const [snappedPath, setSnappedPath] = useState<LatLng[] | null>(null)
  const [selectedResource, setSelectedResource] = useState<CorridorAmenity | null>(null)

  const smoothRiders = useSmoothCorridorRiders(
    riders,
    fatigueDispatchActive,
    riderPositioningActive,
  )

  useEffect(() => {
    const win = window as unknown as { gm_authFailure?: () => void }
    const prev = win.gm_authFailure
    win.gm_authFailure = () => {
      onAuthError()
      if (prev) prev()
    }
    return () => {
      win.gm_authFailure = prev
    }
  }, [onAuthError])

  // Snap winning A* path to real Google Maps road polyline via DirectionsService (cached)
  useEffect(() => {
    if (!isLoaded || !optimizedRoute || typeof google === 'undefined') {
      setSnappedPath(null)
      return
    }
    const cacheKey = `${optimizedRoute.startId}|${optimizedRoute.endId}|${optimizedRoute.matchedResources.map((r) => r.id).join(',')}`
    const cached = directionsCache.get(cacheKey)
    if (cached) {
      setSnappedPath(cached)
      return
    }

    let cancelled = false
    try {
      const service = new google.maps.DirectionsService()
      const waypoints = optimizedRoute.matchedResources.slice(0, 3).map((res) => ({
        location: { lat: res.lat, lng: res.lng },
        stopover: false,
      }))
      service.route(
        {
          origin: { lat: optimizedRoute.originLat, lng: optimizedRoute.originLng },
          destination: { lat: optimizedRoute.destLat, lng: optimizedRoute.destLng },
          waypoints,
          travelMode: google.maps.TravelMode.DRIVING,
        },
        (result, status) => {
          if (cancelled) return
          if (status === google.maps.DirectionsStatus.OK && result?.routes?.[0]?.overview_path) {
            const pts = result.routes[0].overview_path.map((pt) => ({
              lat: pt.lat(),
              lng: pt.lng(),
            }))
            directionsCache.set(cacheKey, pts)
            setSnappedPath(pts)
          } else {
            setSnappedPath(null)
          }
        },
      )
    } catch {
      setSnappedPath(null)
    }

    return () => {
      cancelled = true
    }
  }, [isLoaded, optimizedRoute])

  const activePolyline = useMemo(() => {
    if (snappedPath && snappedPath.length > 1) return snappedPath
    if (optimizedRoute?.optimizedPath?.coords?.length) {
      return optimizedRoute.optimizedPath.coords
    }
    return NH648_WAYPOINTS
  }, [snappedPath, optimizedRoute])

  const {
    phase,
    activeRiderPos,
    traveledKm,
    totalKm,
    currentSpeedKmh,
    remainingMin,
  } = useSimulationPhases(optimizedRoute, simulationRunKey, activePolyline, onTelemetryTick)

  const handleLoad = useCallback((map: google.maps.Map) => {
    if (typeof google !== 'undefined') {
      const bounds = new google.maps.LatLngBounds()
      CORRIDOR_STORES.forEach((s) => bounds.extend({ lat: s.lat, lng: s.lng }))
      map.fitBounds(bounds, 40)
    }
  }, [])

  if (loadError) {
    return (
      <DarkOsmFallbackPane
        fatigueDispatchActive={fatigueDispatchActive}
        orderBatchingActive={orderBatchingActive}
        optimizedRouteActive={optimizedRouteActive}
        demandForecastActive={demandForecastActive}
        surgeWaveActive={surgeWaveActive}
        riderPositioningActive={riderPositioningActive}
        riders={riders}
        optimizedRoute={optimizedRoute}
        batchStops={batchStops}
        startId={startId}
        endId={endId}
        showGreedyOverlay={showGreedyOverlay}
        mapClickMode="end"
        simulationRunKey={simulationRunKey}
        onSelectHubFromMap={onSelectHubFromMap}
        onTelemetryTick={onTelemetryTick}
      />
    )
  }

  return (
    <div className="relative h-[480px] w-full overflow-hidden border border-white/10 bg-[#05070F]">
      {!isLoaded ? (
        <div className="flex h-full w-full items-center justify-center font-mono text-xs text-slate-400">
          Loading NH-648 Yelahanka–Doddaballapur Google Map...
        </div>
      ) : (
        <GoogleMap
          mapContainerStyle={{ width: '100%', height: '100%' }}
          center={CORRIDOR_CENTER}
          zoom={11}
          onLoad={handleLoad}
          options={{
            styles: DARK_MAP_STYLES,
            streetViewControl: false,
            mapTypeControl: false,
            fullscreenControl: false,
            clickableIcons: false,
          }}
        >
          <Polyline
            path={NH648_WAYPOINTS}
            options={{ strokeColor: '#334155', strokeOpacity: 0.55, strokeWeight: 3.5 }}
          />

          {demandForecastActive &&
            CORRIDOR_HOTSPOTS.map((hs) => (
              <Circle
                key={hs.id}
                center={{ lat: hs.lat, lng: hs.lng }}
                radius={surgeWaveActive ? 1600 : 1050}
                options={{
                  strokeColor: '#FF5722',
                  strokeOpacity: 0.55,
                  strokeWeight: 1.2,
                  fillColor: '#FF5722',
                  fillOpacity: surgeWaveActive ? 0.18 : 0.08,
                }}
              />
            ))}

          {/* Phase 1: Candidate A* explored edges flash */}
          {phase === 'exploring' &&
            optimizedRoute?.exploredEdges?.map(([a, b], idx) => (
              <Polyline
                key={`exp-${idx}`}
                path={[a, b]}
                options={{ strokeColor: '#F59E0B', strokeOpacity: 0.9, strokeWeight: 3.5 }}
              />
            ))}

          {/* Greedy Baseline Path (dashed red) */}
          {showGreedyOverlay &&
            optimizedRoute?.greedyPath?.coords &&
            optimizedRoute.greedyPath.coords.length > 1 && (
              <Polyline
                path={optimizedRoute.greedyPath.coords}
                options={{
                  strokeColor: '#EF4444',
                  strokeOpacity: 0,
                  strokeWeight: 3.2,
                  icons: [
                    {
                      icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.85, scale: 3 },
                      offset: '0',
                      repeat: '12px',
                    },
                  ],
                }}
              />
            )}

          {/* SwiftOps A* Optimal Route (glowing cyan #00F0FF) */}
          {phase !== 'exploring' && activePolyline.length > 1 && (
            <>
              <Polyline
                path={activePolyline}
                options={{ strokeColor: '#00F0FF', strokeOpacity: 0.28, strokeWeight: 8 }}
              />
              <Polyline
                path={activePolyline}
                options={{ strokeColor: '#00F0FF', strokeOpacity: 0.98, strokeWeight: 4.2 }}
              />
            </>
          )}

          {orderBatchingActive &&
            phase !== 'exploring' &&
            batchStops.map((stop, idx) => (
              <OverlayView
                key={`bstop-${idx}`}
                position={stop}
                mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
                getPixelPositionOffset={centerOffset}
              >
                <div className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#FF5722] font-mono text-[10px] font-bold text-[#0A0A0A]">
                  {idx + 1}
                </div>
              </OverlayView>
            ))}

          {/* Phase 2 & 3: Verified EV Charging, Public Bathrooms & Rider Pit-Stops */}
          {phase !== 'exploring' &&
            optimizedRouteActive &&
            optimizedRoute?.matchedResources?.map((am) => (
              <OverlayView
                key={am.id}
                position={{ lat: am.lat, lng: am.lng }}
                mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
                getPixelPositionOffset={centerOffset}
              >
                <button
                  type="button"
                  onClick={() => setSelectedResource(am)}
                  title={`${am.name} (${am.status})`}
                  className={`flex items-center gap-1 whitespace-nowrap rounded border bg-[#070B14]/95 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white shadow-md transition hover:scale-105 ${
                    am.type === 'ev_charging'
                      ? 'border-cyan-400'
                      : am.type === 'public_toilet'
                        ? 'border-purple-400'
                        : 'border-emerald-400'
                  }`}
                >
                  {am.type === 'ev_charging' ? (
                    <Zap className="h-2.5 w-2.5 text-cyan-400" />
                  ) : am.type === 'public_toilet' ? (
                    <Toilet className="h-2.5 w-2.5 text-purple-400" />
                  ) : (
                    <Coffee className="h-2.5 w-2.5 text-emerald-400" />
                  )}
                  <span>{am.label}</span>
                </button>
              </OverlayView>
            ))}

          {/* Clickable Corridor Hubs */}
          {PRIMARY_CORRIDOR_HUBS.map((hub) => {
            const isStart = hub.id === startId
            const isEnd = hub.id === endId
            return (
              <OverlayView
                key={hub.id}
                position={{ lat: hub.lat, lng: hub.lng }}
                mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
                getPixelPositionOffset={centerOffset}
              >
                <button
                  type="button"
                  onClick={() => onSelectHubFromMap(hub.id)}
                  title={`Click to set ${hub.name}`}
                  className={`flex items-center gap-1 whitespace-nowrap rounded border bg-[#05070F]/95 px-2 py-0.5 text-[10px] font-bold text-white shadow transition hover:scale-105 ${
                    isStart
                      ? 'border-[#00F0FF]'
                      : isEnd
                        ? 'border-[#FF5722]'
                        : 'border-slate-700'
                  }`}
                >
                  {isStart && <span className="font-mono text-[9px] text-cyan-400">START</span>}
                  {isEnd && <span className="font-mono text-[9px] text-[#FF5722]">DEST</span>}
                  <span>{hub.shortName}</span>
                </button>
              </OverlayView>
            )
          })}

          {smoothRiders.map(({ rider, pos, isFatigued }) => {
            const color = isFatigued
              ? '#10B981'
              : rider.status === 'idle'
                ? '#38BDF8'
                : '#FF5722'
            return (
              <OverlayView
                key={rider.id}
                position={pos}
                mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
                getPixelPositionOffset={centerOffset}
              >
                <div
                  title={`${rider.id} • ${rider.name} • Fatigue ${rider.fatigue}%`}
                  className="h-2 w-2 rounded-full border border-[#05070F] opacity-75"
                  style={{ backgroundColor: color }}
                />
              </OverlayView>
            )
          })}

          {/* Phase 3: Active Glowing Rider traversing exact A* route */}
          {phase === 'traversing' && optimizedRoute && (
            <OverlayView
              position={activeRiderPos}
              mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
              getPixelPositionOffset={centerOffset}
            >
              <div
                title={`${optimizedRoute.assignedRiderId} • ${currentSpeedKmh} km/h • ETA ${remainingMin} min`}
                className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#00F0FF] shadow-[0_0_18px_#00F0FF]"
              >
                <Navigation className="h-2.5 w-2.5 text-[#05070F]" />
              </div>
            </OverlayView>
          )}
        </GoogleMap>
      )}
      <SimulationHudOverlay
        phase={phase}
        traveledKm={traveledKm}
        totalKm={totalKm}
        currentSpeedKmh={currentSpeedKmh}
        remainingMin={remainingMin}
        optimizedRoute={optimizedRoute}
        selectedResource={selectedResource}
        onClearResource={() => setSelectedResource(null)}
      />
      <MapLegendOverlay
        showGreedyOverlay={showGreedyOverlay}
        demandForecastActive={demandForecastActive}
        engine="Google Maps"
      />
    </div>
  )
}

const SimulationHudOverlay: React.FC<{
  phase: SimulationPhase
  traveledKm: number
  totalKm: number
  currentSpeedKmh: number
  remainingMin: number
  optimizedRoute: OptimizeRouteResponse | null
  selectedResource: CorridorAmenity | null
  onClearResource: () => void
}> = ({
  phase,
  traveledKm,
  totalKm,
  currentSpeedKmh,
  remainingMin,
  optimizedRoute,
  selectedResource,
  onClearResource,
}) => {
  if (!optimizedRoute) return null
  const phaseLabel =
    phase === 'exploring'
      ? `Phase 1 • Exploring A* Graph (${optimizedRoute.visitedNodesCount} states)`
      : phase === 'pinning'
        ? `Phase 2 • Pinning ${optimizedRoute.matchedResources.length} Welfare Checkpoints`
        : `Phase 3 • Live Traversal (${optimizedRoute.assignedRiderId})`

  return (
    <div className="pointer-events-none absolute right-3 top-3 z-[500] flex max-w-xs flex-col gap-2">
      <div className="pointer-events-auto border border-white/15 bg-[#070B14]/90 px-3 py-2 font-mono text-[10px] text-slate-200 shadow-lg backdrop-blur-md">
        <div className="flex items-center gap-1.5 font-semibold text-cyan-400">
          <span
            className={`h-2 w-2 rounded-full ${
              phase === 'exploring'
                ? 'animate-ping bg-amber-400'
                : phase === 'pinning'
                  ? 'bg-[#FF5722]'
                  : 'bg-cyan-400'
            }`}
          />
          <span>{phaseLabel}</span>
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
          <span className="text-slate-400">
            Dist: <strong className="text-white">{traveledKm}/{totalKm} km</strong>
          </span>
          <span className="text-slate-400">
            Speed: <strong className="text-emerald-400">{currentSpeedKmh} km/h</strong>
          </span>
          <span className="text-slate-400">
            Pins: <strong className="text-white">{optimizedRoute.matchedResources.length} matched</strong>
          </span>
          <span className="text-slate-400">
            ETA: <strong className="text-[#FF5722]">{remainingMin}m rem</strong>
          </span>
        </div>
      </div>

      {selectedResource && (
        <div className="pointer-events-auto border border-cyan-400/50 bg-[#070B14]/95 px-3 py-2 font-mono text-[10px] text-white shadow-lg backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-cyan-300">{selectedResource.label}</span>
            <button
              type="button"
              onClick={onClearResource}
              className="text-slate-400 hover:text-white"
            >
              ✕
            </button>
          </div>
          <div className="mt-0.5 font-sans text-xs font-medium text-white">
            {selectedResource.name}
          </div>
          <div className="mt-0.5 text-slate-400">{selectedResource.status}</div>
        </div>
      )}
    </div>
  )
}

const MapLegendOverlay: React.FC<{
  showGreedyOverlay: boolean
  demandForecastActive: boolean
  engine: string
}> = ({ showGreedyOverlay, demandForecastActive, engine }) => (
  <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-[500] flex flex-wrap items-center justify-between gap-2">
    <div className="pointer-events-auto flex flex-wrap items-center gap-3 border border-white/10 bg-[#070B14]/85 px-3 py-1.5 font-mono text-[10px] text-slate-300 backdrop-blur-md">
      <span className="text-white">{engine} • NH-648</span>
      <span className="flex items-center gap-1 text-cyan-400">
        <span className="h-2 w-3 rounded-sm bg-[#00F0FF]" /> SwiftOps A* Optimal
      </span>
      {showGreedyOverlay && (
        <span className="flex items-center gap-1 text-red-400">
          <span className="h-0.5 w-3 border-t-2 border-dashed border-red-400" /> Greedy Baseline
        </span>
      )}
      <span className="flex items-center gap-1 text-slate-200">
        <Zap className="h-2.5 w-2.5 text-cyan-400" /> EV
        <Toilet className="ml-1 h-2.5 w-2.5 text-purple-400" /> Toilet
        <Fuel className="ml-1 h-2.5 w-2.5 text-emerald-400" /> Pit-Stop
      </span>
      {demandForecastActive && (
        <span className="text-[#FF5722]">• Demand Pulses</span>
      )}
    </div>
  </div>
)

export const LiveMap: React.FC<LiveMapProps> = (props) => {
  const [authFailed, setAuthFailed] = useState(false)
  const apiKey = (
    (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || ''
  ).trim()
  const useGoogleMaps = !PLACEHOLDER_GMAPS_KEYS.has(apiKey) && !authFailed

  if (useGoogleMaps) {
    return (
      <GoogleCorridorPane
        {...props}
        apiKey={apiKey}
        onAuthError={() => setAuthFailed(true)}
      />
    )
  }

  return <DarkOsmFallbackPane {...props} />
}
