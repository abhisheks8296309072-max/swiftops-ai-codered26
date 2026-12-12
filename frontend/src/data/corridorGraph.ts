import { CorridorAmenity, LatLng } from './corridorTwin'

export interface GraphNode {
  id: string
  name: string
  shortName: string
  storeId: string | null
  isPrimaryHub: boolean
  lat: number
  lng: number
}

export interface GraphResource extends CorridorAmenity {
  nearNodes: string[]
}

export interface AStarPathSummary {
  nodeIds: string[]
  coords: LatLng[]
  distanceKm: number
  travelMin: number
  etaMin: number
  speedKmh: number
  pitStopBufferMin: number
}

export interface LocalAStarResult {
  startNode: GraphNode
  endNode: GraphNode
  exceeds5Km: boolean
  welfareEnforced: boolean
  visitedNodesCount: number
  exploredEdges: Array<[LatLng, LatLng]>
  greedyPath: AStarPathSummary
  optimizedPath: AStarPathSummary
  matchedResources: CorridorAmenity[]
}

export const CORRIDOR_GRAPH_NODES: GraphNode[] = [
  {
    id: 'yelahanka_new_town',
    name: 'Yelahanka New Town',
    shortName: 'Yelahanka New Town',
    storeId: 'Store A',
    isPrimaryHub: true,
    lat: 13.1018,
    lng: 77.5842,
  },
  {
    id: 'yelahanka_old_town',
    name: 'Yelahanka Old Town / BB Rd',
    shortName: 'Yelahanka Old Town',
    storeId: 'Store A',
    isPrimaryHub: true,
    lat: 13.1065,
    lng: 77.5968,
  },
  {
    id: 'allalasandra_loop',
    name: 'Allalasandra Service Rd',
    shortName: 'Allalasandra Loop',
    storeId: null,
    isPrimaryHub: false,
    lat: 13.1245,
    lng: 77.5812,
  },
  {
    id: 'avalahalli',
    name: 'Avalahalli',
    shortName: 'Avalahalli',
    storeId: 'Store B',
    isPrimaryHub: true,
    lat: 13.1338,
    lng: 77.5768,
  },
  {
    id: 'singanayakanahalli',
    name: 'Singanayakanahalli',
    shortName: 'Singanayakanahalli',
    storeId: 'Store B',
    isPrimaryHub: true,
    lat: 13.1512,
    lng: 77.5715,
  },
  {
    id: 'singanayakanahalli_service',
    name: 'Singanayakanahalli Welfare Bay',
    shortName: 'Singanayakanahalli Bay',
    storeId: null,
    isPrimaryHub: false,
    lat: 13.1526,
    lng: 77.5724,
  },
  {
    id: 'rajanukunte_cross',
    name: 'Rajanukunte Cross',
    shortName: 'Rajanukunte Cross',
    storeId: 'Store C',
    isPrimaryHub: true,
    lat: 13.1985,
    lng: 77.5590,
  },
  {
    id: 'rajanukunte_service',
    name: 'Rajanukunte EV & Pit Loop',
    shortName: 'Rajanukunte Welfare',
    storeId: null,
    isPrimaryHub: false,
    lat: 13.2045,
    lng: 77.5574,
  },
  {
    id: 'madure_junction',
    name: 'Madure Junction',
    shortName: 'Madure Junction',
    storeId: 'Micro-Hub E1',
    isPrimaryHub: true,
    lat: 13.2415,
    lng: 77.5495,
  },
  {
    id: 'madure_service',
    name: 'Madure Rest & Fuel Loop',
    shortName: 'Madure Pit Loop',
    storeId: null,
    isPrimaryHub: false,
    lat: 13.2435,
    lng: 77.5498,
  },
  {
    id: 'doddaballapur_kiadb',
    name: 'Doddaballapur KIADB',
    shortName: 'Doddaballapur KIADB',
    storeId: 'Store D',
    isPrimaryHub: true,
    lat: 13.2840,
    lng: 77.5435,
  },
  {
    id: 'doddaballapur_town',
    name: 'Doddaballapur Town',
    shortName: 'Doddaballapur Town',
    storeId: 'Store D',
    isPrimaryHub: true,
    lat: 13.2910,
    lng: 77.5412,
  },
]

export const PRIMARY_CORRIDOR_HUBS = CORRIDOR_GRAPH_NODES.filter((n) => n.isPrimaryHub)

export const CORRIDOR_RESOURCES_VERIFIED: GraphResource[] = [
  {
    id: 'EV-YLK',
    type: 'ev_charging',
    label: 'EV Charging',
    name: 'BESCOM Yelahanka Fast EV Hub',
    lat: 13.1095,
    lng: 77.5882,
    status: '5/6 Ports Free • 15kW DC',
    nearNodes: ['yelahanka_new_town', 'yelahanka_old_town', 'allalasandra_loop'],
  },
  {
    id: 'EV-RAJ',
    type: 'ev_charging',
    label: 'EV Charging',
    name: 'Ather Grid Rajanukunte',
    lat: 13.2045,
    lng: 77.5574,
    status: '4/4 Ports Free • Fast Swap',
    nearNodes: ['rajanukunte_cross', 'rajanukunte_service'],
  },
  {
    id: 'EV-DDB',
    type: 'ev_charging',
    label: 'EV Charging',
    name: 'Tata Power Doddaballapur',
    lat: 13.2875,
    lng: 77.5424,
    status: '3/4 Ports Free • 25kW DC',
    nearNodes: ['doddaballapur_kiadb', 'doddaballapur_town'],
  },
  {
    id: 'WC-SNG',
    type: 'public_toilet',
    label: 'Public Bathroom',
    name: 'Sulabh Singanayakanahalli',
    lat: 13.1526,
    lng: 77.5724,
    status: 'Open 24h • Verified Clean',
    nearNodes: ['singanayakanahalli', 'singanayakanahalli_service'],
  },
  {
    id: 'WC-RAJ',
    type: 'public_toilet',
    label: 'Public Bathroom',
    name: 'Rajanukunte Junction Public Restroom',
    lat: 13.1972,
    lng: 77.5604,
    status: 'Clean & Well-Lit • Parking Bay',
    nearNodes: ['rajanukunte_cross', 'rajanukunte_service'],
  },
  {
    id: 'WC-MAD',
    type: 'public_toilet',
    label: 'Public Bathroom',
    name: 'Madure Rest Facility',
    lat: 13.2402,
    lng: 77.5508,
    status: 'Verified Clean • Drinking Water',
    nearNodes: ['madure_junction', 'madure_service'],
  },
  {
    id: 'PIT-ALL',
    type: 'pit_stop',
    label: 'Rider Pit-Stop',
    name: 'Allalasandra Lake Pit-Stop',
    lat: 13.1245,
    lng: 77.5812,
    status: 'Shaded Rest Bay • RO Water',
    nearNodes: ['allalasandra_loop', 'yelahanka_new_town', 'avalahalli'],
  },
  {
    id: 'PIT-RAJ',
    type: 'pit_stop',
    label: 'Rider Pit-Stop & Fuel',
    name: 'HPCL Rajanukunte Pit-Stop',
    lat: 13.1945,
    lng: 77.5610,
    status: '24h Fuel + Shaded Rider Bay',
    nearNodes: ['rajanukunte_cross', 'rajanukunte_service'],
  },
  {
    id: 'PIT-MAD',
    type: 'pit_stop',
    label: 'Rider Pit-Stop & Fuel',
    name: 'BPCL Madure Pit-Stop',
    lat: 13.2435,
    lng: 77.5498,
    status: '24h Fuel + Hydration Bay',
    nearNodes: ['madure_junction', 'madure_service'],
  },
]

const RAW_GRAPH_EDGES: Array<[string, string, number, number, 'highway' | 'arterial' | 'service']> = [
  ['yelahanka_new_town', 'yelahanka_old_town', 1.18, 28, 'arterial'],
  ['yelahanka_new_town', 'avalahalli', 1.22, 34, 'highway'],
  ['yelahanka_old_town', 'avalahalli', 1.24, 32, 'highway'],
  ['avalahalli', 'singanayakanahalli', 1.18, 36, 'highway'],
  ['singanayakanahalli', 'rajanukunte_cross', 1.20, 38, 'highway'],
  ['rajanukunte_cross', 'madure_junction', 1.18, 40, 'highway'],
  ['madure_junction', 'doddaballapur_kiadb', 1.18, 40, 'highway'],
  ['doddaballapur_kiadb', 'doddaballapur_town', 1.20, 32, 'arterial'],
  ['yelahanka_new_town', 'allalasandra_loop', 1.15, 26, 'service'],
  ['yelahanka_old_town', 'allalasandra_loop', 1.18, 26, 'service'],
  ['allalasandra_loop', 'avalahalli', 1.14, 26, 'service'],
  ['avalahalli', 'singanayakanahalli_service', 1.20, 26, 'service'],
  ['singanayakanahalli', 'singanayakanahalli_service', 1.10, 22, 'service'],
  ['singanayakanahalli_service', 'rajanukunte_cross', 1.22, 28, 'service'],
  ['singanayakanahalli', 'rajanukunte_service', 1.25, 28, 'service'],
  ['rajanukunte_cross', 'rajanukunte_service', 1.12, 22, 'service'],
  ['rajanukunte_service', 'madure_junction', 1.22, 28, 'service'],
  ['rajanukunte_cross', 'madure_service', 1.24, 28, 'service'],
  ['madure_junction', 'madure_service', 1.10, 22, 'service'],
  ['madure_service', 'doddaballapur_kiadb', 1.20, 28, 'service'],
]

const NODE_MAP: Record<string, GraphNode> = Object.fromEntries(
  CORRIDOR_GRAPH_NODES.map((n) => [n.id, n]),
)

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

interface AdjEdge {
  to: string
  distKm: number
  speedKmh: number
  roadType: 'highway' | 'arterial' | 'service'
}

const ADJACENCY: Record<string, AdjEdge[]> = (() => {
  const adj: Record<string, AdjEdge[]> = {}
  CORRIDOR_GRAPH_NODES.forEach((n) => {
    adj[n.id] = []
  })
  RAW_GRAPH_EDGES.forEach(([u, v, factor, speedKmh, roadType]) => {
    const na = NODE_MAP[u]
    const nb = NODE_MAP[v]
    const distKm = Number((haversineKm(na.lat, na.lng, nb.lat, nb.lng) * factor).toFixed(3))
    adj[u].push({ to: v, distKm, speedKmh, roadType })
    adj[v].push({ to: u, distKm, speedKmh, roadType })
  })
  return adj
})()

const NODE_RESOURCE_MASK: Record<string, number> = (() => {
  const maskMap: Record<string, number> = {}
  CORRIDOR_GRAPH_NODES.forEach((n) => {
    maskMap[n.id] = 0
  })
  CORRIDOR_RESOURCES_VERIFIED.forEach((res) => {
    const bit = res.type === 'ev_charging' ? 1 : res.type === 'public_toilet' ? 2 : 4
    res.nearNodes.forEach((nid) => {
      if (nid in maskMap) maskMap[nid] |= bit
    })
  })
  return maskMap
})()

function popCount(n: number): number {
  let c = 0
  let v = n
  while (v > 0) {
    c += v & 1
    v >>= 1
  }
  return c
}

function runAStar(
  startId: string,
  endId: string,
  requiredMask: number,
  safeSpeedCap: number | null,
  highwayPenalty: number,
) {
  const endNode = NODE_MAP[endId]
  const heurSpeed = safeSpeedCap ?? 38

  const heuristic = (nid: string) => {
    const n = NODE_MAP[nid]
    return (haversineKm(n.lat, n.lng, endNode.lat, endNode.lng) / heurSpeed) * 60
  }

  const initMask = (NODE_RESOURCE_MASK[startId] || 0) & requiredMask
  const startKey = `${startId}|${initMask}`

  const gScore: Record<string, number> = { [startKey]: 0 }
  const distScore: Record<string, number> = { [startKey]: 0 }
  const parent: Record<string, string | null> = { [startKey]: null }
  const queue: Array<{ key: string; nodeId: string; mask: number; g: number; f: number }> = [
    { key: startKey, nodeId: startId, mask: initMask, g: 0, f: heuristic(startId) },
  ]

  const exploredSet = new Set<string>()
  const exploredEdges: Array<[LatLng, LatLng]> = []
  let visitedStates = 0
  let winningKey: string | null = null

  while (queue.length > 0) {
    queue.sort((a, b) => a.f - b.f)
    const cur = queue.shift()!
    if (cur.g > (gScore[cur.key] ?? Infinity) + 1e-9) continue

    visitedStates += 1
    if (cur.nodeId === endId && (cur.mask & requiredMask) === requiredMask) {
      winningKey = cur.key
      break
    }

    for (const edge of ADJACENCY[cur.nodeId] || []) {
      const edgeKey = [cur.nodeId, edge.to].sort().join('--')
      if (!exploredSet.has(edgeKey)) {
        exploredSet.add(edgeKey)
        const na = NODE_MAP[cur.nodeId]
        const nb = NODE_MAP[edge.to]
        exploredEdges.push([
          { lat: na.lat, lng: na.lng },
          { lat: nb.lat, lng: nb.lng },
        ])
      }

      const effSpeed = safeSpeedCap ? Math.min(edge.speedKmh, safeSpeedCap) : edge.speedKmh
      let stepMin = (edge.distKm / effSpeed) * 60
      if (edge.roadType === 'highway') stepMin *= highwayPenalty

      const nxtMask = cur.mask | ((NODE_RESOURCE_MASK[edge.to] || 0) & requiredMask)
      const nxtKey = `${edge.to}|${nxtMask}`
      const nxtG = cur.g + stepMin

      if (nxtG < (gScore[nxtKey] ?? Infinity) - 1e-9) {
        gScore[nxtKey] = nxtG
        distScore[nxtKey] = (distScore[cur.key] ?? 0) + edge.distKm
        parent[nxtKey] = cur.key
        queue.push({
          key: nxtKey,
          nodeId: edge.to,
          mask: nxtMask,
          g: nxtG,
          f: nxtG + heuristic(edge.to),
        })
      }
    }
  }

  if (!winningKey) {
    const fallbackKeys = Object.keys(gScore).filter((k) => k.startsWith(`${endId}|`))
    if (fallbackKeys.length > 0) {
      fallbackKeys.sort((a, b) => {
        const ma = Number(a.split('|')[1])
        const mb = Number(b.split('|')[1])
        const diff = popCount(mb) - popCount(ma)
        return diff !== 0 ? diff : gScore[a] - gScore[b]
      })
      winningKey = fallbackKeys[0]
    } else {
      winningKey = startKey
    }
  }

  const nodeIds: string[] = []
  let ptr: string | null = winningKey
  while (ptr) {
    nodeIds.push(ptr.split('|')[0])
    ptr = parent[ptr] ?? null
  }
  nodeIds.reverse()

  const coords = nodeIds.map((nid) => ({ lat: NODE_MAP[nid].lat, lng: NODE_MAP[nid].lng }))
  return {
    nodeIds,
    coords,
    distanceKm: Number((distScore[winningKey] ?? 0).toFixed(2)),
    travelMin: Number((gScore[winningKey] ?? 0).toFixed(1)),
    exploredEdges,
    visitedNodesCount: visitedStates,
  }
}

export function solveCorridorAStarLocal(
  startId: string,
  endId: string,
  riderFatigue = 0.45,
  requireWelfareResources = true,
  rainActive = false,
): LocalAStarResult {
  const sId = NODE_MAP[startId] ? startId : 'yelahanka_new_town'
  let eId = NODE_MAP[endId] ? endId : 'doddaballapur_town'
  if (sId === eId) {
    eId = sId === 'doddaballapur_town' ? 'yelahanka_new_town' : 'doddaballapur_town'
  }

  const greedy = runAStar(sId, eId, 0, null, 1.0)
  const exceeds5Km = greedy.distanceKm > 5.0
  const elevatedFatigue = riderFatigue >= 0.65
  const welfareEnforced = Boolean(requireWelfareResources && (exceeds5Km || elevatedFatigue))

  const reqMask = welfareEnforced ? 7 : 0
  const safeCap = rainActive ? 20 : 28
  const opt = runAStar(sId, eId, reqMask, safeCap, welfareEnforced ? 1.12 : 1.0)

  const nodeSet = new Set(opt.nodeIds)
  const matchedResources: CorridorAmenity[] = welfareEnforced
    ? CORRIDOR_RESOURCES_VERIFIED.filter((r) => r.nearNodes.some((n) => nodeSet.has(n)))
    : []

  const pitStopBufferMin = welfareEnforced ? (elevatedFatigue ? 2.5 : 1.5) : 0
  const pickSlackMin = 1.4

  return {
    startNode: NODE_MAP[sId],
    endNode: NODE_MAP[eId],
    exceeds5Km,
    welfareEnforced,
    visitedNodesCount: opt.visitedNodesCount,
    exploredEdges: opt.exploredEdges,
    greedyPath: {
      nodeIds: greedy.nodeIds,
      coords: greedy.coords,
      distanceKm: greedy.distanceKm,
      travelMin: greedy.travelMin,
      etaMin: Number((greedy.travelMin + pickSlackMin).toFixed(1)),
      speedKmh: rainActive ? 29 : 38,
      pitStopBufferMin: 0,
    },
    optimizedPath: {
      nodeIds: opt.nodeIds,
      coords: opt.coords,
      distanceKm: opt.distanceKm,
      travelMin: opt.travelMin,
      etaMin: Number((opt.travelMin + pitStopBufferMin + pickSlackMin).toFixed(1)),
      speedKmh: safeCap,
      pitStopBufferMin,
    },
    matchedResources,
  }
}

export function interpolatePolylinePoint(path: LatLng[], progress01: number): LatLng {
  if (path.length === 0) return { lat: 13.1018, lng: 77.5842 }
  if (path.length === 1) return path[0]
  const clamped = Math.max(0, Math.min(1, progress01))

  const segLengths: number[] = []
  let total = 0
  for (let i = 0; i < path.length - 1; i++) {
    const d = haversineKm(path[i].lat, path[i].lng, path[i + 1].lat, path[i + 1].lng)
    segLengths.push(d)
    total += d
  }
  if (total <= 1e-6) return path[path.length - 1]

  const targetDist = clamped * total
  let acc = 0
  for (let i = 0; i < segLengths.length; i++) {
    const len = segLengths[i]
    if (acc + len >= targetDist) {
      const localT = len > 1e-6 ? (targetDist - acc) / len : 0
      return {
        lat: path[i].lat + (path[i + 1].lat - path[i].lat) * localT,
        lng: path[i].lng + (path[i + 1].lng - path[i].lng) * localT,
      }
    }
    acc += len
  }
  return path[path.length - 1]
}
