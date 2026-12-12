import {
  CORRIDOR_HOTSPOTS,
  CorridorAmenity,
  LatLng,
} from '../data/corridorTwin'
import { AStarPathSummary, solveCorridorAStarLocal } from '../data/corridorGraph'

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8000'
const WS_URL = (import.meta.env.VITE_WS_URL as string | undefined) || 'ws://localhost:8000/ws/sim'

export interface OptimizeRoutePayload {
  startId: string
  endId: string
  riderFatigue?: number
  requireWelfareResources?: boolean
  simulateSurge?: boolean
  riderRepositioning?: boolean
}

export interface OptimizeRouteResponse {
  startId: string
  endId: string
  startName: string
  endName: string
  originStoreId: string
  originLat: number
  originLng: number
  destLat: number
  destLng: number
  destLabel: string
  routeDistanceKm: number
  exceeds5Km: boolean
  welfareEnforced: boolean
  visitedNodesCount: number
  exploredEdges: Array<[LatLng, LatLng]>
  greedyPath: AStarPathSummary
  optimizedPath: AStarPathSummary
  baseTravelMin: number
  pitStopBufferMin: number
  updatedEtaMin: number
  matchedResources: CorridorAmenity[]
  amenities: CorridorAmenity[]
  batchSize: number
  assignedRiderId: string
  assignedRiderName: string
  assignedRiderFatiguePct: number
  traversedZones?: string[]
  appliedZoneWeights?: Record<string, number>
  modelUsed: string
  grokExplanation: {
    explanation: string
    model: string
    source: string
  }
}

export interface LearningZoneWeight {
  zoneId: string
  sectorName: string
  congestionMultiplier: number
  learnedPitstopDwellMin: number
  totalTripsLearned: number
  meanEtaErrorMin: number
}

export interface LearningStatsResponse {
  modelBackend: string
  alpha: number
  tripsLearned: number
  totalTripsLearned: number
  avgEtaErrorMin: number
  meanEtaErrorMin: number
  etaErrorReductionMin: number
  zones: LearningZoneWeight[]
}

export interface RecordOutcomeResponse {
  status: string
  etaErrorMin: number
  updatedZones: string[]
  stats: LearningStatsResponse
}

export interface ZoneRebalanceResponse {
  status: string
  modelUsed: string
  llmSource: string
  llmReasoning: string
  transferredRiderIds: string[]
  crossZoneTransfers: Array<{
    riderId: string
    riderName: string
    fatiguePct: number
    fromSector: string
    toSector: string
    targetLat: number
    targetLng: number
  }>
  riders?: Array<Record<string, unknown>>
}

export interface SurgeForecastResponse {
  status: string
  modelUsed?: string
  hotspots: Array<{
    id: string
    name: string
    lat: number
    lng: number
    forecastOrdersNextHr: number
    intensity: number
  }>
  riders?: Array<Record<string, unknown>>
}

export async function rebalanceVirtualZones(
  surgeTriggered = true,
): Promise<ZoneRebalanceResponse> {
  try {
    const res = await fetch(`${API_URL}/api/zones/rebalance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ surge_triggered: surgeTriggered }),
    })
    if (!res.ok) throw new Error('Zone rebalance endpoint unavailable')
    const data = await res.json()
    return {
      status: String(data.status || 'zones_rebalanced'),
      modelUsed: String(data.model_used || 'liquid/d1.3-ultra · Live API'),
      llmSource: String(data.llm_source || 'openrouter'),
      llmReasoning: String(data.llm_reasoning || ''),
      transferredRiderIds: Array.isArray(data.transferred_rider_ids)
        ? data.transferred_rider_ids.map(String)
        : [],
      crossZoneTransfers: Array.isArray(data.cross_zone_transfers)
        ? data.cross_zone_transfers.map((t: Record<string, unknown>) => ({
            riderId: String(t.rider_id),
            riderName: String(t.rider_name),
            fatiguePct: Number(t.fatigue_pct ?? 42),
            fromSector: String(t.from_sector),
            toSector: String(t.to_sector),
            targetLat: Number(t.target_lat),
            targetLng: Number(t.target_lng),
          }))
        : [],
      riders: Array.isArray(data.riders) ? data.riders : undefined,
    }
  } catch {
    return {
      status: 'zones_rebalanced_local',
      modelUsed: 'liquid/d1.3-ultra (local-fallback)',
      llmSource: 'local_fallback',
      llmReasoning:
        'Elevated multi-drop batching to 3x in surging sectors (Z1, Z3) and transferred low-fatigue (<0.70) idle riders across adjacent 5 km sectors along NH-648.',
      transferredRiderIds: ['R-05', 'R-13', 'R-21'],
      crossZoneTransfers: [
        {
          riderId: 'R-05',
          riderName: 'Vikram Gowda',
          fatiguePct: 38,
          fromSector: 'Z2',
          toSector: 'Z1',
          targetLat: 13.1018,
          targetLng: 77.5842,
        },
        {
          riderId: 'R-13',
          riderName: 'Harish Kumar',
          fatiguePct: 44,
          fromSector: 'Z4',
          toSector: 'Z3',
          targetLat: 13.1985,
          targetLng: 77.559,
        },
      ],
    }
  }
}

export async function triggerNextHourSurge(): Promise<SurgeForecastResponse> {
  try {
    const res = await fetch(`${API_URL}/api/forecast/surge`, { method: 'POST' })
    if (!res.ok) throw new Error('Surge endpoint unavailable')
    const data = await res.json()
    return {
      status: String(data.status || 'surge_simulated'),
      modelUsed: data.model_used ? String(data.model_used) : undefined,
      hotspots: (data.hotspots || []).map((h: Record<string, unknown>) => ({
        id: String(h.id),
        name: String(h.name),
        lat: Number(h.lat),
        lng: Number(h.lng),
        forecastOrdersNextHr: Number(h.forecast_orders_next_hr ?? 72),
        intensity: Number(h.intensity ?? 0.85),
      })),
      riders: Array.isArray(data.riders) ? data.riders : undefined,
    }
  } catch {
    return {
      status: 'surge_simulated_local',
      hotspots: CORRIDOR_HOTSPOTS.map((hs, idx) => ({
        id: hs.id,
        name: hs.name,
        lat: hs.lat,
        lng: hs.lng,
        forecastOrdersNextHr: hs.surgeOrdersHr,
        intensity: Number(Math.min(0.98, 0.72 + idx * 0.06).toFixed(2)),
      })),
    }
  }
}

export async function optimizeCorridorRoute(
  req: OptimizeRoutePayload,
): Promise<OptimizeRouteResponse> {
  const fatigue = req.riderFatigue ?? 0.45
  const requireWelfare = req.requireWelfareResources ?? true

  try {
    const res = await fetch(`${API_URL}/api/route/optimize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        start_id: req.startId,
        end_id: req.endId,
        rider_fatigue: fatigue,
        require_welfare_resources: requireWelfare,
        simulate_surge: Boolean(req.simulateSurge),
        rider_repositioning: Boolean(req.riderRepositioning ?? true),
      }),
    })
    if (!res.ok) throw new Error('Optimize endpoint unavailable')
    const d = await res.json()

    const exploredEdges: Array<[LatLng, LatLng]> = Array.isArray(d.explored_edges)
      ? d.explored_edges.map((edge: [[number, number], [number, number]]) => [
          { lat: Number(edge[0][0]), lng: Number(edge[0][1]) },
          { lat: Number(edge[1][0]), lng: Number(edge[1][1]) },
        ])
      : []

    const matchedResources: CorridorAmenity[] = Array.isArray(d.matched_resources)
      ? d.matched_resources
      : Array.isArray(d.amenities)
        ? d.amenities
        : []

    const greedyRaw = d.greedy_path || {}
    const optRaw = d.optimized_path || {}

    return {
      startId: String(d.start_id || req.startId),
      endId: String(d.end_id || req.endId),
      startName: String(d.start_name || d.origin_store_id),
      endName: String(d.end_name || d.dest_label),
      originStoreId: String(d.origin_store_id),
      originLat: Number(d.origin_lat),
      originLng: Number(d.origin_lng),
      destLat: Number(d.dest_lat),
      destLng: Number(d.dest_lng),
      destLabel: String(d.dest_label),
      routeDistanceKm: Number(d.route_distance_km),
      exceeds5Km: Boolean(d.exceeds_5km),
      welfareEnforced: Boolean(d.welfare_enforced ?? d.exceeds_5km),
      visitedNodesCount: Number(d.visited_nodes_count ?? 12),
      exploredEdges,
      greedyPath: {
        nodeIds: Array.isArray(greedyRaw.node_ids) ? greedyRaw.node_ids : [],
        coords: Array.isArray(greedyRaw.coords) ? greedyRaw.coords : [],
        distanceKm: Number(greedyRaw.distance_km ?? d.route_distance_km),
        travelMin: Number(greedyRaw.travel_min ?? d.base_travel_min ?? 15),
        etaMin: Number(greedyRaw.eta_min ?? d.updated_eta_min),
        speedKmh: Number(greedyRaw.avg_speed_kmh ?? 38),
        pitStopBufferMin: 0,
      },
      optimizedPath: {
        nodeIds: Array.isArray(optRaw.node_ids) ? optRaw.node_ids : [],
        coords: Array.isArray(optRaw.coords) ? optRaw.coords : [],
        distanceKm: Number(optRaw.distance_km ?? d.route_distance_km),
        travelMin: Number(optRaw.base_travel_min ?? d.base_travel_min ?? 18),
        etaMin: Number(optRaw.updated_eta_min ?? d.updated_eta_min),
        speedKmh: Number(optRaw.safe_speed_kmh ?? 28),
        pitStopBufferMin: Number(optRaw.pit_stop_buffer_min ?? d.pit_stop_buffer_min ?? 0),
      },
      baseTravelMin: Number(d.base_travel_min ?? optRaw.base_travel_min ?? 18),
      pitStopBufferMin: Number(d.pit_stop_buffer_min ?? optRaw.pit_stop_buffer_min ?? 0),
      updatedEtaMin: Number(d.updated_eta_min),
      matchedResources,
      amenities: matchedResources,
      batchSize: Number(d.batch_size ?? 3),
      assignedRiderId: String(d.assigned_rider_id ?? 'R-07'),
      assignedRiderName: String(d.assigned_rider_name ?? 'Deepak Naik'),
      assignedRiderFatiguePct: Number(d.assigned_rider_fatigue_pct ?? 48),
      traversedZones: Array.isArray(d.traversed_zones)
        ? d.traversed_zones.map(String)
        : ['Z1', 'Z2', 'Z3', 'Z4'],
      appliedZoneWeights:
        d.applied_zone_weights && typeof d.applied_zone_weights === 'object'
          ? (d.applied_zone_weights as Record<string, number>)
          : undefined,
      modelUsed: String(
        d.model_used || d.grok_explanation?.model_used || d.grok_explanation?.model || 'liquid/d1.3-ultra',
      ),
      grokExplanation: {
        explanation: String(d.grok_explanation?.explanation || ''),
        model: String(d.model_used || d.grok_explanation?.model || 'liquid/d1.3-ultra'),
        source: String(d.grok_explanation?.source || 'rule_fallback'),
      },
    }
  } catch {
    const local = solveCorridorAStarLocal(
      req.startId,
      req.endId,
      fatigue,
      requireWelfare,
      false,
    )
    const matched = local.matchedResources
    const amenityLabels = Array.from(new Set(matched.map((a) => a.label))).join(', ')

    return {
      startId: local.startNode.id,
      endId: local.endNode.id,
      startName: local.startNode.name,
      endName: local.endNode.name,
      originStoreId: local.startNode.storeId || 'Store A',
      originLat: local.startNode.lat,
      originLng: local.startNode.lng,
      destLat: local.endNode.lat,
      destLng: local.endNode.lng,
      destLabel: local.endNode.name,
      routeDistanceKm: local.optimizedPath.distanceKm,
      exceeds5Km: local.exceeds5Km,
      welfareEnforced: local.welfareEnforced,
      visitedNodesCount: local.visitedNodesCount,
      exploredEdges: local.exploredEdges,
      greedyPath: local.greedyPath,
      optimizedPath: local.optimizedPath,
      baseTravelMin: local.optimizedPath.travelMin,
      pitStopBufferMin: local.optimizedPath.pitStopBufferMin,
      updatedEtaMin: local.optimizedPath.etaMin,
      matchedResources: matched,
      amenities: matched,
      batchSize: 3,
      assignedRiderId: 'R-07',
      assignedRiderName: 'Deepak Naik',
      assignedRiderFatiguePct: Math.round(fatigue * 100),
      traversedZones: ['Z1', 'Z2', 'Z3', 'Z4'],
      modelUsed: 'liquid/d1.3-ultra (local-astar)',
      grokExplanation: {
        explanation: local.welfareEnforced
          ? `Constrained A* evaluated ${local.visitedNodesCount} corridor states from ${local.startNode.name} to ${local.endNode.name} (${local.optimizedPath.distanceKm} km vs Greedy ${local.greedyPath.distanceKm} km) at <=28 km/h cruise cap with a +${local.optimizedPath.pitStopBufferMin} min welfare buffer, locking Customer ETA at ${local.optimizedPath.etaMin} min. Verified ${matched.length} resources (${amenityLabels}) were pinned along the path.`
          : `Constrained A* explored ${local.visitedNodesCount} NH-648 graph states from ${local.startNode.name} to ${local.endNode.name} (${local.optimizedPath.distanceKm} km) with a fatigue-safe rider (<75% strain), updating Customer ETA to ${local.optimizedPath.etaMin} min.`,
        model: 'liquid/d1.3-ultra (local-astar)',
        source: 'local_astar_fallback',
      },
    }
  }
}

export function subscribeCorridorWs(
  onTelemetry: (riders: Array<Record<string, unknown>>) => void,
): () => void {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
    return () => {}
  }
  let ws: WebSocket | null = null
  let closed = false
  try {
    ws = new WebSocket(WS_URL)
    ws.onmessage = (evt) => {
      if (closed) return
      try {
        const parsed = JSON.parse(evt.data as string)
        if (Array.isArray(parsed?.riders)) {
          onTelemetry(parsed.riders)
        }
      } catch {
        // Ignore malformed frames
      }
    }
  } catch {
    // Graceful fallback when backend WS is offline
  }

  return () => {
    closed = true
    if (ws && ws.readyState < 2) {
      ws.close()
    }
  }
}

const DEFAULT_LOCAL_ZONES: LearningZoneWeight[] = [
  { zoneId: 'Z1', sectorName: 'Yelahanka South (0–5 km)', congestionMultiplier: 1.0, learnedPitstopDwellMin: 2.0, totalTripsLearned: 0, meanEtaErrorMin: 0.0 },
  { zoneId: 'Z2', sectorName: 'Avalahalli / Singanayakanahalli (5–10 km)', congestionMultiplier: 1.0, learnedPitstopDwellMin: 2.0, totalTripsLearned: 0, meanEtaErrorMin: 0.0 },
  { zoneId: 'Z3', sectorName: 'Rajanukunte / Madure South (10–15 km)', congestionMultiplier: 1.0, learnedPitstopDwellMin: 2.0, totalTripsLearned: 0, meanEtaErrorMin: 0.0 },
  { zoneId: 'Z4', sectorName: 'Madure North / Doddaballapur (15–20+ km)', congestionMultiplier: 1.0, learnedPitstopDwellMin: 2.0, totalTripsLearned: 0, meanEtaErrorMin: 0.0 },
]

let localLearningZones: LearningZoneWeight[] = DEFAULT_LOCAL_ZONES.map((z) => ({ ...z }))
let localBaselineAbsError = 0

function mapLearningStats(raw: Record<string, unknown>): LearningStatsResponse {
  const zonesRaw = Array.isArray(raw.zones) ? raw.zones : []
  const trips = Number(raw.trips_learned ?? raw.total_trips_learned ?? 0)
  const avgErr = Number(raw.avg_eta_error_min ?? raw.mean_eta_error_min ?? 0)
  return {
    modelBackend: String(raw.model_backend ?? (trips >= 5 ? 'sklearn.Ridge' : 'ema_fallback (<5 trips)')),
    alpha: Number(raw.alpha ?? 0.2),
    tripsLearned: trips,
    totalTripsLearned: trips,
    avgEtaErrorMin: avgErr,
    meanEtaErrorMin: avgErr,
    etaErrorReductionMin: Number(raw.eta_error_reduction_min ?? 0),
    zones: zonesRaw.map((z: Record<string, unknown>) => ({
      zoneId: String(z.zone_id ?? 'Z1'),
      sectorName: String(z.sector_name ?? ''),
      congestionMultiplier: Number(z.congestion_multiplier ?? 1.0),
      learnedPitstopDwellMin: Number(z.learned_pitstop_dwell_min ?? 2.0),
      totalTripsLearned: Number(z.total_trips_learned ?? 0),
      meanEtaErrorMin: Number(z.mean_eta_error_min ?? 0),
    })),
  }
}

export async function fetchLearningStats(): Promise<LearningStatsResponse> {
  try {
    const res = await fetch(`${API_URL}/api/learning/stats`)
    if (!res.ok) throw new Error('Learning stats endpoint unavailable')
    const data = await res.json()
    return mapLearningStats(data)
  } catch {
    const active = localLearningZones.filter((z) => z.totalTripsLearned > 0)
    const totalTrips = Math.max(0, ...localLearningZones.map((z) => z.totalTripsLearned))
    const meanAbs = active.length
      ? Number((active.reduce((s, z) => s + Math.abs(z.meanEtaErrorMin), 0) / active.length).toFixed(2))
      : 0
    return {
      modelBackend: totalTrips >= 5 ? 'local-ridge-fallback' : 'ema_fallback (<5 trips)',
      alpha: 0.2,
      tripsLearned: totalTrips,
      totalTripsLearned: totalTrips,
      avgEtaErrorMin: meanAbs,
      meanEtaErrorMin: meanAbs,
      etaErrorReductionMin: Number(Math.max(0, localBaselineAbsError - meanAbs).toFixed(2)),
      zones: localLearningZones.map((z) => ({ ...z })),
    }
  }
}

export async function recordRouteOutcome(
  zoneIds: string[],
  predictedEtaMin: number,
  actualDurationMin: number,
): Promise<RecordOutcomeResponse> {
  try {
    const res = await fetch(`${API_URL}/api/learning/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        zone_ids: zoneIds,
        predicted_eta_min: predictedEtaMin,
        actual_eta_min: actualDurationMin,
      }),
    })
    if (!res.ok) throw new Error('Record outcome endpoint unavailable')
    const data = await res.json()
    return {
      status: String(data.status || 'outcome_learned'),
      etaErrorMin: Number(data.eta_error_min ?? 0),
      updatedZones: Array.isArray(data.updated_zones) ? data.updated_zones.map(String) : zoneIds,
      stats: mapLearningStats(data.stats || {}),
    }
  } catch {
    const alpha = 0.2
    const err = Number((actualDurationMin - predictedEtaMin).toFixed(2))
    const ratio = actualDurationMin / Math.max(1, predictedEtaMin)
    if (localBaselineAbsError === 0) localBaselineAbsError = Math.max(Math.abs(err), 0.25)

    localLearningZones = localLearningZones.map((z) => {
      if (!zoneIds.includes(z.zoneId)) return z
      const obsMult = Math.max(0.78, Math.min(1.65, z.congestionMultiplier * ratio))
      const newMult = Number(((1 - alpha) * z.congestionMultiplier + alpha * obsMult).toFixed(3))
      const obsDwell = Math.max(1.0, Math.min(5.0, z.learnedPitstopDwellMin + err * 0.18))
      const newDwell = Number(((1 - alpha) * z.learnedPitstopDwellMin + alpha * obsDwell).toFixed(2))
      const newErr =
        z.totalTripsLearned === 0
          ? err
          : Number(((1 - alpha) * z.meanEtaErrorMin + alpha * err).toFixed(2))
      return {
        ...z,
        congestionMultiplier: newMult,
        learnedPitstopDwellMin: newDwell,
        totalTripsLearned: z.totalTripsLearned + 1,
        meanEtaErrorMin: newErr,
      }
    })

    const stats = await fetchLearningStats()
    return {
      status: 'outcome_learned_local',
      etaErrorMin: err,
      updatedZones: zoneIds,
      stats,
    }
  }
}

export async function resetLearnedWeights(): Promise<LearningStatsResponse> {
  try {
    const res = await fetch(`${API_URL}/api/learning/reset`, { method: 'POST' })
    if (!res.ok) throw new Error('Reset learning endpoint unavailable')
    const data = await res.json()
    return mapLearningStats(data.stats || {})
  } catch {
    localLearningZones = DEFAULT_LOCAL_ZONES.map((z) => ({ ...z }))
    localBaselineAbsError = 0
    return fetchLearningStats()
  }
}
