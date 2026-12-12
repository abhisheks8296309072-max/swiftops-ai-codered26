export interface LatLng {
  lat: number
  lng: number
}

export interface CorridorStore {
  id: string
  name: string
  lat: number
  lng: number
}

export interface CorridorHotspot {
  id: string
  name: string
  zoneId: string
  lat: number
  lng: number
  baseOrdersHr: number
  surgeOrdersHr: number
}

export interface CorridorPitStop {
  id: string
  name: string
  lat: number
  lng: number
}

export interface CorridorAmenity {
  id: string
  type: 'ev_charging' | 'petrol_bunk' | 'public_toilet' | 'pit_stop'
  label: string
  name: string
  lat: number
  lng: number
  status: string
}

export interface CorridorRider {
  id: string
  name: string
  lat: number
  lng: number
  targetLat: number
  targetLng: number
  fatigue: number // 0..100
  status: 'en_route_batch' | 'repositioning' | 'pit_stop' | 'idle'
  batchCount: number
  speedKmh: number
}

export const CORRIDOR_CENTER: LatLng = { lat: 13.1960, lng: 77.5680 }

export const CORRIDOR_STORES: CorridorStore[] = [
  { id: 'Store A', name: 'Yelahanka New Town', lat: 13.1018, lng: 77.5842 },
  { id: 'Store B', name: 'Singanayakanahalli', lat: 13.1512, lng: 77.5715 },
  { id: 'Store C', name: 'Rajanukunte', lat: 13.1985, lng: 77.5590 },
  { id: 'Store D', name: 'Doddaballapur', lat: 13.2910, lng: 77.5412 },
]

export const CORRIDOR_HOTSPOTS: CorridorHotspot[] = [
  { id: 'HS-YLK', name: 'Yelahanka New Town', zoneId: 'Zone A', lat: 13.1018, lng: 77.5842, baseOrdersHr: 44, surgeOrdersHr: 82 },
  { id: 'HS-SNG', name: 'Singanayakanahalli', zoneId: 'Zone B', lat: 13.1512, lng: 77.5715, baseOrdersHr: 38, surgeOrdersHr: 74 },
  { id: 'HS-RAJ', name: 'Rajanukunte', zoneId: 'Zone C', lat: 13.1985, lng: 77.5590, baseOrdersHr: 35, surgeOrdersHr: 68 },
  { id: 'HS-DDB', name: 'Doddaballapur', zoneId: 'Zone D', lat: 13.2910, lng: 77.5412, baseOrdersHr: 41, surgeOrdersHr: 79 },
]

export const CORRIDOR_PIT_STOPS: CorridorPitStop[] = [
  { id: 'P1', name: 'Yelahanka–Avalahalli Rest Bay', lat: 13.1265, lng: 77.5785 },
  { id: 'P2', name: 'Rajanukunte Hydration Pit-Stop', lat: 13.2015, lng: 77.5582 },
  { id: 'P3', name: 'Doddaballapur KIADB Rider Bay', lat: 13.2840, lng: 77.5435 },
]

export const CORRIDOR_AMENITIES: CorridorAmenity[] = [
  {
    id: 'EV-1',
    type: 'ev_charging',
    label: 'EV Charging',
    name: 'Ather / Bescom Fast EV Hub — Singanayakanahalli',
    lat: 13.1462,
    lng: 77.5734,
    status: '4/6 Ports Free • 15kW DC',
  },
  {
    id: 'EV-2',
    type: 'ev_charging',
    label: 'EV Charging',
    name: 'Zeon EV Charging — Rajanukunte NH-648',
    lat: 13.2045,
    lng: 77.5574,
    status: '3/4 Ports Free • Fast Swap',
  },
  {
    id: 'FUEL-1',
    type: 'petrol_bunk',
    label: 'Petrol Bunk',
    name: 'IndianOil Highway Bunk — Avalahalli',
    lat: 13.1338,
    lng: 77.5768,
    status: 'Open 24h • Air & Fuel',
  },
  {
    id: 'FUEL-2',
    type: 'petrol_bunk',
    label: 'Petrol Bunk',
    name: 'HPCL NH-648 Bunk — Madure Cross',
    lat: 13.2435,
    lng: 77.5498,
    status: 'Open 24h • Rider Bay',
  },
  {
    id: 'WC-1',
    type: 'public_toilet',
    label: 'Public Toilet',
    name: 'Yelahanka–Singanayakanahalli Civic Restroom',
    lat: 13.1288,
    lng: 77.5781,
    status: 'Verified Clean • Shaded Parking',
  },
  {
    id: 'WC-2',
    type: 'public_toilet',
    label: 'Public Toilet',
    name: 'Doddaballapur KIADB Transit Restroom',
    lat: 13.2812,
    lng: 77.5439,
    status: 'Verified Clean • RO Water',
  },
]

export const NH648_WAYPOINTS: LatLng[] = [
  { lat: 13.1007, lng: 77.5963 },
  { lat: 13.1018, lng: 77.5842 },
  { lat: 13.1175, lng: 77.5806 },
  { lat: 13.1338, lng: 77.5768 },
  { lat: 13.1512, lng: 77.5715 },
  { lat: 13.1745, lng: 77.5648 },
  { lat: 13.1985, lng: 77.5590 },
  { lat: 13.2200, lng: 77.5548 },
  { lat: 13.2415, lng: 77.5495 },
  { lat: 13.2665, lng: 77.5455 },
  { lat: 13.2910, lng: 77.5412 },
  { lat: 13.2927, lng: 77.5389 },
]

export const ROUTE_PRESETS: Array<{
  id: string
  label: string
  originStoreId: string
  destLat: number
  destLng: number
  destLabel: string
  batchStops: LatLng[]
}> = [
  {
    id: 'ylk-ddb',
    label: 'Yelahanka New Town → Doddaballapur (NH-648 Long-Haul)',
    originStoreId: 'Store A',
    destLat: 13.2910,
    destLng: 77.5412,
    destLabel: 'Doddaballapur',
    batchStops: [
      { lat: 13.1512, lng: 77.5715 },
      { lat: 13.1985, lng: 77.5590 },
      { lat: 13.2910, lng: 77.5412 },
    ],
  },
  {
    id: 'sng-raj',
    label: 'Singanayakanahalli → Rajanukunte (NH-648 Mid-Corridor)',
    originStoreId: 'Store B',
    destLat: 13.1985,
    destLng: 77.5590,
    destLabel: 'Rajanukunte',
    batchStops: [
      { lat: 13.1745, lng: 77.5648 },
      { lat: 13.1985, lng: 77.5590 },
    ],
  },
  {
    id: 'raj-ddb',
    label: 'Rajanukunte → Doddaballapur (NH-648 North Batch)',
    originStoreId: 'Store C',
    destLat: 13.2927,
    destLng: 77.5389,
    destLabel: 'Doddaballapur Town',
    batchStops: [
      { lat: 13.2415, lng: 77.5495 },
      { lat: 13.2927, lng: 77.5389 },
    ],
  },
]

export function computeNh648RoadPath(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): LatLng[] {
  const minLat = Math.min(fromLat, toLat)
  const maxLat = Math.max(fromLat, toLat)
  const corridorPts = NH648_WAYPOINTS.filter(
    (p) => p.lat >= minLat - 0.005 && p.lat <= maxLat + 0.005,
  )
  const ordered = fromLat <= toLat ? corridorPts : [...corridorPts].reverse()
  return [{ lat: fromLat, lng: fromLng }, ...ordered, { lat: toLat, lng: toLng }]
}

export function interpolateCorridorPath(path: LatLng[], t: number): LatLng {
  if (path.length === 0) return CORRIDOR_CENTER
  if (path.length === 1 || t <= 0) return path[0]
  if (t >= 1) return path[path.length - 1]
  const segs: number[] = []
  let total = 0
  for (let i = 0; i < path.length - 1; i++) {
    const d = Math.hypot(path[i + 1].lat - path[i].lat, path[i + 1].lng - path[i].lng)
    segs.push(d)
    total += d
  }
  if (total <= 1e-9) return path[0]
  let rem = t * total
  for (let i = 0; i < segs.length; i++) {
    if (rem <= segs[i] || i === segs.length - 1) {
      const f = segs[i] > 1e-9 ? Math.min(1, Math.max(0, rem / segs[i])) : 0
      return {
        lat: path[i].lat + (path[i + 1].lat - path[i].lat) * f,
        lng: path[i].lng + (path[i + 1].lng - path[i].lng) * f,
      }
    }
    rem -= segs[i]
  }
  return path[path.length - 1]
}

export function createInitialCorridorRiders(): CorridorRider[] {
  const names = [
    'Karthik R.', 'Arun Gowda', 'Manjunath S.', 'Imran Pasha', 'Suresh Babu',
    'Naveen K.', 'Deepak Naik', 'Raghu V.', 'Prashanth M.', 'Farhan Ali',
    'Vikram Shetty', 'Chetan Raj', 'Ramesh D.', 'Santosh P.', 'Ajay Kumar',
    'Mahesh B.', 'Syed Zafar', 'Harish N.', 'Vinay Joshi', 'Ganesh T.',
    'Kiran D.', 'Nikhil Rao', 'Yogesh M.', 'Tariq Ahmed', 'Lokesh K.',
    'Pavan Hegde', 'Rohit S.', 'Anand V.', 'Darshan P.', 'Salman K.',
    'Murali G.', 'Shiva P.', 'Uday Kiran', 'Bharath C.', 'Tejas K.',
  ]
  return names.map((name, idx) => {
    const store = CORRIDOR_STORES[idx % CORRIDOR_STORES.length]
    const nextStore = CORRIDOR_STORES[(idx + 1) % CORRIDOR_STORES.length]
    const isFatigued = idx % 8 === 0
    const pit = CORRIDOR_PIT_STOPS[idx % CORRIDOR_PIT_STOPS.length]
    const offsetLat = (((idx * 7) % 11) - 5) * 0.0022
    const offsetLng = (((idx * 5) % 9) - 4) * 0.0018

    return {
      id: `R-${String(idx + 1).padStart(2, '0')}`,
      name,
      lat: isFatigued ? pit.lat : Number((store.lat + offsetLat).toFixed(6)),
      lng: isFatigued ? pit.lng : Number((store.lng + offsetLng).toFixed(6)),
      targetLat: isFatigued ? pit.lat : nextStore.lat,
      targetLng: isFatigued ? pit.lng : nextStore.lng,
      fatigue: isFatigued ? 79 : 24 + ((idx * 13) % 46),
      status: isFatigued ? 'pit_stop' : idx % 3 === 0 ? 'idle' : 'en_route_batch',
      batchCount: isFatigued ? 0 : idx % 5 === 0 ? 3 : 2,
      speedKmh: isFatigued ? 0 : 24,
    }
  })
}
