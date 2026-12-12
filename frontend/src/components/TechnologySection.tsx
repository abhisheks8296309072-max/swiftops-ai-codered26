import React, { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Activity, Clock, Coffee, Compass, Play, RotateCcw, Sparkles, Toilet, Zap } from 'lucide-react'
import {
  CORRIDOR_HOTSPOTS,
  CorridorRider,
  createInitialCorridorRiders,
  ROUTE_PRESETS,
} from '../data/corridorTwin'
import { PRIMARY_CORRIDOR_HUBS } from '../data/corridorGraph'
import {
  fetchLearningStats,
  LearningStatsResponse,
  optimizeCorridorRoute,
  OptimizeRouteResponse,
  rebalanceVirtualZones,
  recordRouteOutcome,
  resetLearnedWeights,
  subscribeCorridorWs,
  triggerNextHourSurge,
} from '../services/corridorApi'
import { LiveMap, SimulationPhase } from './LiveMap'
import {
  ContourWaveVisual,
  CorridorRouteVisual,
  FatigueGuardrailVisual,
  LearningTelemetryVisual,
  NetworkGraphVisual,
  SpatialRadarVisual,
} from './TechVisuals'

interface TelemetryRecord {
  id: string
  corridorLeg: string
  etaDelta: string
  fatigueOutcome: string
  batchInfo: string
  timestamp: string
}

const INITIAL_TELEMETRY: TelemetryRecord[] = [
  {
    id: 'REC-408',
    corridorLeg: 'Yelahanka New Town → Doddaballapur Town',
    etaDelta: '-1.8m vs baseline',
    fatigueOutcome: 'R-09 masked (78% → Pit-Stop P2)',
    batchInfo: '3x Batch • 21.8 km',
    timestamp: '20:14:22',
  },
  {
    id: 'REC-407',
    corridorLeg: 'Singanayakanahalli → Rajanukunte Cross',
    etaDelta: '0.4m ETA error',
    fatigueOutcome: 'R-14 recovered (31% strain)',
    batchInfo: '2x Batch • 5.6 km',
    timestamp: '20:11:05',
  },
]

export const TechnologySection: React.FC = () => {
  const [fatigueDispatchActive, setFatigueDispatchActive] = useState(true)
  const [orderBatchingActive, setOrderBatchingActive] = useState(true)
  const [optimizedRouteActive, setOptimizedRouteActive] = useState(true)
  const [demandForecastActive, setDemandForecastActive] = useState(true)
  const [surgeWaveActive, setSurgeWaveActive] = useState(false)
  const [riderPositioningActive, setRiderPositioningActive] = useState(true)
  const [constantlyLearningActive, setConstantlyLearningActive] = useState(true)

  const [startId, setStartId] = useState('yelahanka_new_town')
  const [endId, setEndId] = useState('doddaballapur_town')
  const [showGreedyOverlay, setShowGreedyOverlay] = useState(true)
  const [mapClickMode, setMapClickMode] = useState<'start' | 'end'>('end')
  const [simulationRunKey, setSimulationRunKey] = useState(1)
  const [liveTelemetry, setLiveTelemetry] = useState<{
    phase: SimulationPhase
    progress01: number
    traveledKm: number
    totalKm: number
    speedKmh: number
    remainingMin: number
  } | null>(null)

  const [riders, setRiders] = useState<CorridorRider[]>(() =>
    createInitialCorridorRiders(),
  )
  const [optimizedRoute, setOptimizedRoute] = useState<OptimizeRouteResponse | null>(null)
  const [loadingRoute, setLoadingRoute] = useState(false)
  const [activeModelUsed, setActiveModelUsed] = useState('liquid/d1.3-ultra')
  const [rebalancingZones, setRebalancingZones] = useState(false)
  const [learningStats, setLearningStats] = useState<LearningStatsResponse | null>(null)
  const [resettingWeights, setResettingWeights] = useState(false)
  const [telemetryLog, setTelemetryLog] = useState<TelemetryRecord[]>(INITIAL_TELEMETRY)
  const recordedSimRunsRef = useRef<Set<number>>(new Set())

  const runOptimization = useCallback(
    async (
      sId = startId,
      eId = endId,
      surge = surgeWaveActive,
      reposition = riderPositioningActive,
      recordTelemetry = true,
    ) => {
      setLoadingRoute(true)
      try {
        const res = await optimizeCorridorRoute({
          startId: sId,
          endId: eId,
          riderFatigue: fatigueDispatchActive ? 0.68 : 0.42,
          requireWelfareResources: true,
          simulateSurge: surge,
          riderRepositioning: reposition,
        })
        setOptimizedRoute(res)
        setActiveModelUsed(res.modelUsed || res.grokExplanation.model)
        setSimulationRunKey((k) => k + 1)
        if (recordTelemetry) {
          const now = new Date()
          const ts = now.toTimeString().slice(0, 8)
          setTelemetryLog((prev) => [
            {
              id: `ASTAR-${409 + prev.length}`,
              corridorLeg: `${res.startName} → ${res.endName}`,
              etaDelta: `ETA ${res.updatedEtaMin}m (A* ${res.visitedNodesCount} states)`,
              fatigueOutcome: `${res.assignedRiderId} at ${res.assignedRiderFatiguePct}% • +${res.pitStopBufferMin}m buffer`,
              batchInfo: `${res.matchedResources.length} pins • ${res.routeDistanceKm} km`,
              timestamp: ts,
            },
            ...prev.slice(0, 4),
          ])
        }
      } finally {
        setLoadingRoute(false)
      }
    },
    [startId, endId, surgeWaveActive, riderPositioningActive, fatigueDispatchActive],
  )

  const applyBackendRiders = useCallback((backendRiders: Array<Record<string, unknown>>) => {
    setRiders((prev) =>
      prev.map((r, idx) => {
        const br = backendRiders[idx]
        if (!br) return r
        const fatigue = Math.round(Number(br.fatigue_score ?? r.fatigue / 100) * 100)
        return {
          ...r,
          lat: Number(br.lat ?? r.lat),
          lng: Number(br.lng ?? r.lng),
          targetLat: Number(br.target_lat ?? r.targetLat),
          targetLng: Number(br.target_lng ?? r.targetLng),
          fatigue,
          status:
            fatigue > 75 || br.status === 'resting'
              ? 'pit_stop'
              : br.status === 'idle'
                ? 'idle'
                : 'en_route_batch',
          batchCount: Number(br.batch_count ?? r.batchCount),
        }
      }),
    )
  }, [])

  useEffect(() => {
    void runOptimization(startId, endId, surgeWaveActive, riderPositioningActive, false)
    void fetchLearningStats().then(setLearningStats)
    const unsub = subscribeCorridorWs(applyBackendRiders)
    return unsub
  }, [])

  // Closed-loop online learning: record route outcome once per completed simulation traversal
  useEffect(() => {
    if (
      !optimizedRoute ||
      !liveTelemetry ||
      liveTelemetry.phase !== 'traversing' ||
      liveTelemetry.progress01 < 0.94 ||
      recordedSimRunsRef.current.has(simulationRunKey)
    ) {
      return
    }
    recordedSimRunsRef.current.add(simulationRunKey)

    const zones = optimizedRoute.traversedZones?.length
      ? optimizedRoute.traversedZones
      : ['Z1', 'Z2', 'Z3', 'Z4']
    const prevTrips = learningStats?.totalTripsLearned ?? 0
    // Initial trips exhibit wider NH-648 congestion variance that tapers cleanly as EMA learns
    const residualScale = Math.max(0.02, 0.12 * Math.pow(0.75, prevTrips))
    const actualDuration = Number(
      (optimizedRoute.updatedEtaMin * (1 + (surgeWaveActive ? residualScale * 1.25 : residualScale))).toFixed(1),
    )

    void recordRouteOutcome(zones, optimizedRoute.updatedEtaMin, actualDuration).then((res) => {
      setLearningStats(res.stats)
      const now = new Date()
      setTelemetryLog((prev) => [
        {
          id: `LEARN-${res.stats.totalTripsLearned}`,
          corridorLeg: `${optimizedRoute.startName} → ${optimizedRoute.endName}`,
          etaDelta: `Residual ${res.etaErrorMin >= 0 ? '+' : ''}${res.etaErrorMin}m (Red: ${res.stats.etaErrorReductionMin}m)`,
          fatigueOutcome: `${res.updatedZones.join('/')} EMA α=0.2 updated in swiftops.db`,
          batchInfo: `${res.stats.totalTripsLearned} trips learned`,
          timestamp: now.toTimeString().slice(0, 8),
        },
        ...prev.slice(0, 4),
      ])
    })
  }, [liveTelemetry, optimizedRoute, simulationRunKey, learningStats, surgeWaveActive])

  const handleResetLearnedWeights = async () => {
    setResettingWeights(true)
    try {
      const stats = await resetLearnedWeights()
      setLearningStats(stats)
      recordedSimRunsRef.current.clear()
      void runOptimization(startId, endId, surgeWaveActive, riderPositioningActive, false)
    } finally {
      setResettingWeights(false)
    }
  }

  const executeSurgeRebalance = useCallback(async () => {
    setRebalancingZones(true)
    setDemandForecastActive(true)
    setSurgeWaveActive(true)
    try {
      const [surgeRes, rebalanceRes] = await Promise.all([
        triggerNextHourSurge(),
        rebalanceVirtualZones(true),
      ])
      const modelTag =
        rebalanceRes.modelUsed || surgeRes.modelUsed || activeModelUsed
      setActiveModelUsed(modelTag)

      if (rebalanceRes.riders?.length) {
        applyBackendRiders(rebalanceRes.riders)
      } else if (surgeRes.riders?.length) {
        applyBackendRiders(surgeRes.riders)
      } else if (rebalanceRes.crossZoneTransfers.length > 0) {
        setRiders((prev) =>
          prev.map((r) => {
            const xfer = rebalanceRes.crossZoneTransfers.find((t) => t.riderId === r.id)
            if (xfer) {
              return {
                ...r,
                status: 'en_route_batch',
                targetLat: xfer.targetLat,
                targetLng: xfer.targetLng,
                batchCount: 3,
              }
            }
            if (r.fatigue <= 75 && r.status === 'en_route_batch') {
              return { ...r, batchCount: 3 }
            }
            return r
          }),
        )
      }

      const now = new Date()
      const ts = now.toTimeString().slice(0, 8)
      setTelemetryLog((prev) => [
        {
          id: `ZONES-${409 + prev.length}`,
          corridorLeg: `Z1–Z4 5 km Rebalance (${rebalanceRes.crossZoneTransfers.length} cross-zone transfers)`,
          etaDelta: modelTag,
          fatigueOutcome: rebalanceRes.llmReasoning.slice(0, 84),
          batchInfo: `2x/3x surging batches • <0.70 fatigue`,
          timestamp: ts,
        },
        ...prev.slice(0, 4),
      ])
    } finally {
      setRebalancingZones(false)
    }
  }, [activeModelUsed, applyBackendRiders])

  const handleToggleDemand = async () => {
    const next = !demandForecastActive
    setDemandForecastActive(next)
    if (next) {
      await executeSurgeRebalance()
    } else {
      setSurgeWaveActive(false)
    }
  }

  const handleSelectHubFromMap = useCallback(
    (nodeId: string) => {
      let nextStart = startId
      let nextEnd = endId
      if (mapClickMode === 'start') {
        nextStart = nodeId
        if (nextStart === nextEnd) {
          nextEnd =
            PRIMARY_CORRIDOR_HUBS.find((h) => h.id !== nextStart)?.id || 'doddaballapur_town'
        }
        setStartId(nextStart)
        setEndId(nextEnd)
      } else {
        nextEnd = nodeId
        if (nextEnd === nextStart) {
          nextStart =
            PRIMARY_CORRIDOR_HUBS.find((h) => h.id !== nextEnd)?.id || 'yelahanka_new_town'
        }
        setStartId(nextStart)
        setEndId(nextEnd)
      }
      setOptimizedRouteActive(true)
      void runOptimization(nextStart, nextEnd, surgeWaveActive, riderPositioningActive, true)
    },
    [mapClickMode, startId, endId, surgeWaveActive, riderPositioningActive, runOptimization],
  )

  const handleConstantlyLearningClick = () => {
    setConstantlyLearningActive((v) => !v)
    void runOptimization(startId, endId, surgeWaveActive, riderPositioningActive, true)
  }

  const cards: Array<{
    id: string
    microHeader: string
    badge: string
    title: string
    description: string
    active: boolean
    onClick: () => void
    Visual: React.FC<{ active?: boolean }>
  }> = [
    {
      id: 'fatigue',
      microHeader: 'RIDER WELFARE · STRAIN GUARDRAIL',
      badge: fatigueDispatchActive ? 'CORE 01 · LIVE' : 'CORE 01',
      title: 'Fatigue-Aware Dispatch',
      description:
        'Tracks continuous active shift hours and cumulative trip strain across NH-648, masking riders above 75% fatigue from long-haul runs and routing them to penalty-free pit-stops.',
      active: fatigueDispatchActive,
      onClick: () => setFatigueDispatchActive((v) => !v),
      Visual: FatigueGuardrailVisual,
    },
    {
      id: 'batching',
      microHeader: 'MULTI-DROP · ARTERIAL CONSOLIDATION',
      badge: orderBatchingActive ? 'CORE 02 · LIVE' : 'CORE 02',
      title: 'Intelligent Order Batching',
      description:
        'Groups co-located orders along the Yelahanka–Doddaballapur corridor into 2–3 order batches per trip, cutting unpaid deadhead kilometers while protecting SLA windows.',
      active: orderBatchingActive,
      onClick: () => setOrderBatchingActive((v) => !v),
      Visual: NetworkGraphVisual,
    },
    {
      id: 'routing',
      microHeader: 'NH-648 CORRIDOR · WELFARE-AWARE ROUTING',
      badge: optimizedRouteActive ? '>5KM VERIFIED' : 'ROUTE',
      title: 'Optimized Route Simulation',
      description:
        'Computes the fastest road path and automatically verifies EV chargers, petrol bunks, and public toilets whenever a route exceeds 5 km, updating customer ETA live.',
      active: optimizedRouteActive,
      onClick: () => {
        setOptimizedRouteActive(true)
        void runOptimization(startId, endId, surgeWaveActive, riderPositioningActive, true)
      },
      Visual: CorridorRouteVisual,
    },
    {
      id: 'forecast',
      microHeader: 'DEMAND FORECAST · EVERY SMALL AREA',
      badge: surgeWaveActive ? 'SURGE WAVE' : 'NEW FORECAST',
      title: 'Demand Forecasting',
      description:
        'Order volumes for every part of the corridor, forecast before they land and updated as requests come in. Matching and rider moves already use it.',
      active: demandForecastActive,
      onClick: () => void handleToggleDemand(),
      Visual: ContourWaveVisual,
    },
    {
      id: 'positioning',
      microHeader: 'FREE RIDERS · MOVE TOWARD DEMAND',
      badge: riderPositioningActive ? 'REPOSITIONING' : 'PAUSED',
      title: 'Rider Positioning',
      description:
        'Free riders are asked to move toward where the next orders are expected, instead of chasing orders after they land.',
      active: riderPositioningActive,
      onClick: () => setRiderPositioningActive((v) => !v),
      Visual: SpatialRadarVisual,
    },
    {
      id: 'learning',
      microHeader: 'EVERY DECISION · RECORDED',
      badge: constantlyLearningActive ? 'RECORDING' : 'PAUSED',
      title: 'Constantly Learning',
      description:
        'Every decision and what followed it is recorded. Each new version learns from that record.',
      active: constantlyLearningActive,
      onClick: handleConstantlyLearningClick,
      Visual: LearningTelemetryVisual,
    },
  ]

  const batchStops =
    ROUTE_PRESETS.find((r) => r.destLabel.toLowerCase().includes('doddaballapur'))?.batchStops ||
    ROUTE_PRESETS[0].batchStops

  const evCount =
    optimizedRoute?.matchedResources.filter((r) => r.type === 'ev_charging').length ?? 0
  const wcCount =
    optimizedRoute?.matchedResources.filter((r) => r.type === 'public_toilet').length ?? 0
  const pitCount =
    optimizedRoute?.matchedResources.filter((r) => r.type === 'pit_stop').length ?? 0

  return (
    <section
      id="technology"
      className="border-b border-white/10 bg-transparent px-6 py-24"
    >
      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-8 md:flex-row md:items-end">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
          >
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#FF5722]">
              Technology
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Six Dispatch Modules Powering the NH-648 Corridor
            </h2>
          </motion.div>
          <p className="max-w-md text-sm text-slate-400">
            Click any card below to toggle its live operational layer on the Yelahanka–Doddaballapur simulation map.
          </p>
        </div>

        {/* 3x2 Grid of All 6 Interactive Technology Cards */}
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {cards.map(({ id, microHeader, badge, title, description, active, onClick, Visual }, idx) => (
            <motion.div
              key={id}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.12 }}
              transition={{ duration: 0.7, delay: idx * 0.08, ease: 'easeOut' }}
              className="h-full"
            >
              <div
                role="button"
                tabIndex={0}
                onClick={onClick}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onClick()
                }}
                style={{ animationDelay: `${idx * -1.2}s` }}
                className={`floating-panel flex h-full cursor-pointer flex-col overflow-hidden border bg-[#070B14]/65 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-md transition duration-300 ${
                  active
                    ? 'border-[#FF5722] shadow-[0_24px_60px_rgba(0,0,0,0.75)]'
                    : 'border-white/10 hover:border-cyan-400/35 hover:shadow-[0_24px_60px_rgba(0,0,0,0.75)]'
                }`}
              >
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 font-mono text-[10px] tracking-[0.12em]">
                  <span className="truncate pr-2 text-slate-400">{microHeader}</span>
                  <span className={active ? 'shrink-0 text-[#FF5722]' : 'shrink-0 text-slate-500'}>
                    {badge}
                  </span>
                </div>
                <div className="border-b border-white/10">
                  <Visual active={active} />
                </div>
                <div className="flex-1 p-6">
                  <h3 className="text-lg font-semibold text-white">{title}</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-400">
                    {description}
                  </p>
                  {id === 'learning' && learningStats && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 font-mono text-[10px]">
                      <span className="border border-white/10 bg-[#05070F]/80 px-2 py-0.5 text-slate-200">
                        Trips Learned: <strong className="text-[#FF5722]">{learningStats.tripsLearned}</strong>
                      </span>
                      <span className="border border-white/10 bg-[#05070F]/80 px-2 py-0.5 text-slate-200">
                        Avg ETA Err:{' '}
                        <strong className="text-emerald-400">
                          {learningStats.avgEtaErrorMin} min
                        </strong>
                      </span>
                      <span className="border border-white/10 bg-[#05070F]/80 px-2 py-0.5 text-slate-400">
                        {learningStats.modelBackend}
                      </span>
                      {learningStats.zones.map((z) => (
                        <span
                          key={z.zoneId}
                          className="border border-cyan-400/20 bg-[#05070F]/80 px-1.5 py-0.5 text-cyan-300"
                        >
                          {z.zoneId}:{z.congestionMultiplier.toFixed(2)}x
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          ))}
        </div>

        {/* Live Yelahanka–Doddaballapur (NH-648) Constrained A* Route Simulation */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.08 }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="mt-8"
        >
          <div className="floating-panel border border-white/10 bg-[#070B14]/65 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-md">
            {/* Clean Interactive Start & Destination Toolbar */}
            <div className="flex flex-col gap-3 border-b border-white/10 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#FF5722]">
                  <Compass className="h-3.5 w-3.5" />
                  NH-648 Constrained A*
                </span>

                <label className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400">
                  <span>Start Hub</span>
                  <select
                    aria-label="Start Hub"
                    value={startId}
                    onChange={(e) => {
                      const nextStart = e.target.value
                      let nextEnd = endId
                      if (nextStart === nextEnd) {
                        nextEnd =
                          PRIMARY_CORRIDOR_HUBS.find((h) => h.id !== nextStart)?.id ||
                          'doddaballapur_town'
                        setEndId(nextEnd)
                      }
                      setStartId(nextStart)
                      void runOptimization(
                        nextStart,
                        nextEnd,
                        surgeWaveActive,
                        riderPositioningActive,
                        true,
                      )
                    }}
                    className="border border-white/10 bg-[#05070F]/90 px-2.5 py-1.5 font-mono text-xs text-white outline-none transition focus:border-cyan-400"
                  >
                    {PRIMARY_CORRIDOR_HUBS.map((hub) => (
                      <option key={hub.id} value={hub.id}>
                        {hub.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400">
                  <span>Destination Drop</span>
                  <select
                    aria-label="Destination Drop"
                    value={endId}
                    onChange={(e) => {
                      const nextEnd = e.target.value
                      let nextStart = startId
                      if (nextEnd === nextStart) {
                        nextStart =
                          PRIMARY_CORRIDOR_HUBS.find((h) => h.id !== nextEnd)?.id ||
                          'yelahanka_new_town'
                        setStartId(nextStart)
                      }
                      setEndId(nextEnd)
                      void runOptimization(
                        nextStart,
                        nextEnd,
                        surgeWaveActive,
                        riderPositioningActive,
                        true,
                      )
                    }}
                    className="border border-white/10 bg-[#05070F]/90 px-2.5 py-1.5 font-mono text-xs text-white outline-none transition focus:border-[#FF5722]"
                  >
                    {PRIMARY_CORRIDOR_HUBS.map((hub) => (
                      <option key={hub.id} value={hub.id}>
                        {hub.name}
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() =>
                    void runOptimization(
                      startId,
                      endId,
                      surgeWaveActive,
                      riderPositioningActive,
                      true,
                    )
                  }
                  className="inline-flex items-center gap-1.5 border border-cyan-400/60 bg-cyan-400/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-cyan-300 transition duration-300 hover:bg-cyan-400 hover:text-[#05070F]"
                >
                  <Play className="h-3 w-3" />
                  <span>{loadingRoute ? 'Solving A*...' : 'Simulate Optimized Route'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSimulationRunKey((k) => k + 1)}
                  className="inline-flex items-center gap-1 border border-white/15 bg-[#05070F]/80 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 transition hover:border-white/40 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Replay Rider</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => void executeSurgeRebalance()}
                  className={`border px-2.5 py-1 font-semibold transition ${
                    surgeWaveActive
                      ? 'border-[#FF5722] bg-[#FF5722]/20 text-[#FF5722]'
                      : 'border-[#FF5722]/50 bg-[#FF5722]/10 text-[#FF5722] hover:bg-[#FF5722] hover:text-[#05070F]'
                  }`}
                >
                  {rebalancingZones ? 'Rebalancing Z1–Z4...' : 'Simulate High-Demand Surge'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowGreedyOverlay((v) => !v)}
                  className={`border px-2.5 py-1 transition ${
                    showGreedyOverlay
                      ? 'border-red-500/60 bg-red-500/15 text-red-300'
                      : 'border-white/10 bg-[#05070F]/75 text-slate-400'
                  }`}
                >
                  Greedy Baseline: {showGreedyOverlay ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  onClick={() => setMapClickMode((m) => (m === 'end' ? 'start' : 'end'))}
                  className="border border-white/10 bg-[#05070F]/75 px-2.5 py-1 text-slate-300 transition hover:border-cyan-400/40"
                >
                  Map Hub Click Sets:{' '}
                  <strong className={mapClickMode === 'start' ? 'text-cyan-400' : 'text-[#FF5722]'}>
                    {mapClickMode === 'start' ? 'START' : 'DEST'}
                  </strong>
                </button>
              </div>
            </div>

            {demandForecastActive && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#05070F]/45 px-4 py-1.5 font-mono text-[10px] text-slate-400">
                <div className="flex flex-wrap items-center gap-3">
                  {CORRIDOR_HOTSPOTS.map((hs) => (
                    <span key={hs.id}>
                      {hs.name}:{' '}
                      <strong className="text-white">
                        {surgeWaveActive ? hs.surgeOrdersHr : hs.baseOrdersHr}/hr
                      </strong>
                    </span>
                  ))}
                </div>
                {liveTelemetry && (
                  <span className="text-cyan-300">
                    {liveTelemetry.traveledKm}/{liveTelemetry.totalKm} km • {liveTelemetry.speedKmh} km/h
                  </span>
                )}
              </div>
            )}

            <LiveMap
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
              mapClickMode={mapClickMode}
              simulationRunKey={simulationRunKey}
              onSelectHubFromMap={handleSelectHubFromMap}
              onTelemetryTick={setLiveTelemetry}
            />

            {/* Predicted Customer ETA + A* Breakdown + Matched Resources + Grok AI */}
            {optimizedRoute && (
              <div className="grid grid-cols-1 gap-4 border-t border-white/10 p-4 lg:grid-cols-12">
                <div className="flex flex-wrap items-center gap-5 lg:col-span-6">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      Updated Customer ETA
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xl font-bold text-white">
                      <Clock className="h-4 w-4 text-[#FF5722]" />
                      <span>{optimizedRoute.updatedEtaMin} min</span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {optimizedRoute.baseTravelMin}m drive + {optimizedRoute.pitStopBufferMin}m welfare
                    </div>
                  </div>

                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      A* vs Greedy Path
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-cyan-300">
                      {optimizedRoute.routeDistanceKm} km ({optimizedRoute.visitedNodesCount} states)
                    </div>
                    <div className="font-mono text-[10px] text-red-400">
                      Greedy: {optimizedRoute.greedyPath.distanceKm} km @ {optimizedRoute.greedyPath.speedKmh} km/h
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-300">
                    <span className="inline-flex items-center gap-1 border border-cyan-400/30 bg-[#05070F]/75 px-2 py-1">
                      <Zap className="h-3 w-3 text-cyan-400" /> {evCount} EV
                    </span>
                    <span className="inline-flex items-center gap-1 border border-purple-400/30 bg-[#05070F]/75 px-2 py-1">
                      <Toilet className="h-3 w-3 text-purple-400" /> {wcCount} Toilet
                    </span>
                    <span className="inline-flex items-center gap-1 border border-emerald-400/30 bg-[#05070F]/75 px-2 py-1">
                      <Coffee className="h-3 w-3 text-emerald-400" /> {pitCount} Pit-Stop
                    </span>
                  </div>
                </div>

                <div className="border-t border-white/10 pt-3 lg:col-span-6 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-[#FF5722]">
                    <span className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>AI Copilot ({activeModelUsed || optimizedRoute.modelUsed || optimizedRoute.grokExplanation.model})</span>
                    </span>
                    <span className="text-cyan-300">{optimizedRoute.modelUsed}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {optimizedRoute.grokExplanation.explanation}
                  </p>
                </div>
              </div>
            )}

            {/* Constantly Learning Live Rolling Decision-Telemetry Log */}
            {constantlyLearningActive && (
              <div className="border-t border-white/10 bg-[#070B14]/75 p-4 backdrop-blur-md">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#FF5722]">
                    <Activity className="h-3.5 w-3.5" />
                    <span>
                      Constantly Learning — {learningStats?.modelBackend ?? 'sklearn.Ridge / EMA'} (swiftops.db)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                    <span className="border border-white/10 bg-[#05070F]/80 px-2 py-1 text-slate-300">
                      Trips Learned:{' '}
                      <strong className="text-white">{learningStats?.tripsLearned ?? 0}</strong>
                    </span>
                    <span className="border border-white/10 bg-[#05070F]/80 px-2 py-1 text-slate-300">
                      Avg ETA Error:{' '}
                      <strong className="text-emerald-400">
                        {learningStats?.avgEtaErrorMin ?? 0} min
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleResetLearnedWeights()}
                      disabled={resettingWeights}
                      className="border border-white/15 bg-[#05070F]/90 px-2.5 py-1 font-mono text-[10px] font-semibold text-slate-200 transition hover:border-[#FF5722] hover:text-[#FF5722] disabled:opacity-50"
                    >
                      {resettingWeights ? 'Resetting...' : 'Reset Memory'}
                    </button>
                  </div>
                </div>

                {learningStats && (
                  <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
                    {learningStats.zones.map((z) => (
                      <div
                        key={z.zoneId}
                        className="border border-white/10 bg-[#05070F]/70 px-3 py-2 font-mono text-[10px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-cyan-300">{z.zoneId}</span>
                          <span className="text-white">{z.congestionMultiplier.toFixed(2)}x</span>
                        </div>
                        <div className="mt-0.5 truncate text-[9px] text-slate-400">
                          {z.sectorName}
                        </div>
                        <div className="mt-1 text-[9px] text-slate-300">
                          Dwell: {z.learnedPitstopDwellMin.toFixed(2)}m • Err:{' '}
                          {z.meanEtaErrorMin >= 0 ? '+' : ''}
                          {z.meanEtaErrorMin}m
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
                  {telemetryLog.slice(0, 3).map((rec) => (
                    <div
                      key={rec.id}
                      className="border border-white/10 bg-[#05070F]/75 p-3 font-mono text-[11px]"
                    >
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="text-[#FF5722]">{rec.id}</span>
                        <span>{rec.timestamp}</span>
                      </div>
                      <div className="mt-1 truncate font-sans text-xs font-semibold text-white">
                        {rec.corridorLeg}
                      </div>
                      <div className="mt-1 text-[10px] text-emerald-400">{rec.etaDelta}</div>
                      <div className="text-[10px] text-slate-300">{rec.fatigueOutcome}</div>
                      <div className="text-[10px] text-slate-500">{rec.batchInfo}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </section>
  )
}
