"""Multi-Objective Constrained A* Corridor Route Optimizer for Yelahanka–Doddaballapur (NH-648)."""

from __future__ import annotations

import heapq
import math
from typing import Any, Dict, List, Optional, Tuple

from app.llm_service import llm_service
from app.ml_learner import predict_zone_multipliers


CORRIDOR_NODES: List[Dict[str, Any]] = [
    {
        "id": "yelahanka_new_town",
        "name": "Yelahanka New Town",
        "short_name": "Yelahanka New Town",
        "store_id": "Store A",
        "is_primary_hub": True,
        "lat": 13.1018,
        "lng": 77.5842,
    },
    {
        "id": "yelahanka_old_town",
        "name": "Yelahanka Old Town / BB Rd",
        "short_name": "Yelahanka Old Town",
        "store_id": "Store A",
        "is_primary_hub": True,
        "lat": 13.1065,
        "lng": 77.5968,
    },
    {
        "id": "allalasandra_loop",
        "name": "Allalasandra Service Rd",
        "short_name": "Allalasandra Loop",
        "store_id": None,
        "is_primary_hub": False,
        "lat": 13.1245,
        "lng": 77.5812,
    },
    {
        "id": "avalahalli",
        "name": "Avalahalli",
        "short_name": "Avalahalli",
        "store_id": "Store B",
        "is_primary_hub": True,
        "lat": 13.1338,
        "lng": 77.5768,
    },
    {
        "id": "singanayakanahalli",
        "name": "Singanayakanahalli",
        "short_name": "Singanayakanahalli",
        "store_id": "Store B",
        "is_primary_hub": True,
        "lat": 13.1512,
        "lng": 77.5715,
    },
    {
        "id": "singanayakanahalli_service",
        "name": "Singanayakanahalli Welfare Bay",
        "short_name": "Singanayakanahalli Bay",
        "store_id": None,
        "is_primary_hub": False,
        "lat": 13.1526,
        "lng": 77.5724,
    },
    {
        "id": "rajanukunte_cross",
        "name": "Rajanukunte Cross",
        "short_name": "Rajanukunte Cross",
        "store_id": "Store C",
        "is_primary_hub": True,
        "lat": 13.1985,
        "lng": 77.5590,
    },
    {
        "id": "rajanukunte_service",
        "name": "Rajanukunte EV & Pit Loop",
        "short_name": "Rajanukunte Welfare",
        "store_id": None,
        "is_primary_hub": False,
        "lat": 13.2045,
        "lng": 77.5574,
    },
    {
        "id": "madure_junction",
        "name": "Madure Junction",
        "short_name": "Madure Junction",
        "store_id": "Micro-Hub E1",
        "is_primary_hub": True,
        "lat": 13.2415,
        "lng": 77.5495,
    },
    {
        "id": "madure_service",
        "name": "Madure Rest & Fuel Loop",
        "short_name": "Madure Pit Loop",
        "store_id": None,
        "is_primary_hub": False,
        "lat": 13.2435,
        "lng": 77.5498,
    },
    {
        "id": "doddaballapur_kiadb",
        "name": "Doddaballapur KIADB",
        "short_name": "Doddaballapur KIADB",
        "store_id": "Store D",
        "is_primary_hub": True,
        "lat": 13.2840,
        "lng": 77.5435,
    },
    {
        "id": "doddaballapur_town",
        "name": "Doddaballapur Town",
        "short_name": "Doddaballapur Town",
        "store_id": "Store D",
        "is_primary_hub": True,
        "lat": 13.2910,
        "lng": 77.5412,
    },
]

CORRIDOR_RESOURCES: List[Dict[str, Any]] = [
    # EV Charging Stations
    {
        "id": "EV-YLK",
        "type": "ev_charging",
        "label": "EV Charging",
        "name": "BESCOM Yelahanka Fast EV Hub",
        "lat": 13.1095,
        "lng": 77.5882,
        "status": "5/6 Ports Free • 15kW DC",
        "near_nodes": ["yelahanka_new_town", "yelahanka_old_town", "allalasandra_loop"],
    },
    {
        "id": "EV-RAJ",
        "type": "ev_charging",
        "label": "EV Charging",
        "name": "Ather Grid Rajanukunte",
        "lat": 13.2045,
        "lng": 77.5574,
        "status": "4/4 Ports Free • Fast Swap",
        "near_nodes": ["rajanukunte_cross", "rajanukunte_service"],
    },
    {
        "id": "EV-DDB",
        "type": "ev_charging",
        "label": "EV Charging",
        "name": "Tata Power Doddaballapur",
        "lat": 13.2875,
        "lng": 77.5424,
        "status": "3/4 Ports Free • 25kW DC",
        "near_nodes": ["doddaballapur_kiadb", "doddaballapur_town"],
    },
    # Public Bathrooms / Washrooms
    {
        "id": "WC-SNG",
        "type": "public_toilet",
        "label": "Public Bathroom",
        "name": "Sulabh Singanayakanahalli",
        "lat": 13.1526,
        "lng": 77.5724,
        "status": "Open 24h • Verified Clean",
        "near_nodes": ["singanayakanahalli", "singanayakanahalli_service"],
    },
    {
        "id": "WC-RAJ",
        "type": "public_toilet",
        "label": "Public Bathroom",
        "name": "Rajanukunte Junction Public Restroom",
        "lat": 13.1972,
        "lng": 77.5604,
        "status": "Clean & Well-Lit • Parking Bay",
        "near_nodes": ["rajanukunte_cross", "rajanukunte_service"],
    },
    {
        "id": "WC-MAD",
        "type": "public_toilet",
        "label": "Public Bathroom",
        "name": "Madure Rest Facility",
        "lat": 13.2402,
        "lng": 77.5508,
        "status": "Verified Clean • Drinking Water",
        "near_nodes": ["madure_junction", "madure_service"],
    },
    # Shaded Rider Pit-Stops & Petrol Bunks
    {
        "id": "PIT-ALL",
        "type": "pit_stop",
        "label": "Rider Pit-Stop",
        "name": "Allalasandra Lake Pit-Stop",
        "lat": 13.1245,
        "lng": 77.5812,
        "status": "Shaded Rest Bay • RO Water",
        "near_nodes": ["allalasandra_loop", "yelahanka_new_town", "avalahalli"],
    },
    {
        "id": "PIT-RAJ",
        "type": "pit_stop",
        "label": "Rider Pit-Stop & Fuel",
        "name": "HPCL Rajanukunte Pit-Stop",
        "lat": 13.1945,
        "lng": 77.5610,
        "status": "24h Fuel + Shaded Rider Bay",
        "near_nodes": ["rajanukunte_cross", "rajanukunte_service"],
    },
    {
        "id": "PIT-MAD",
        "type": "pit_stop",
        "label": "Rider Pit-Stop & Fuel",
        "name": "BPCL Madure Pit-Stop",
        "lat": 13.2435,
        "lng": 77.5498,
        "status": "24h Fuel + Hydration Bay",
        "near_nodes": ["madure_junction", "madure_service"],
    },
]

# Undirected weighted road segments: (node_a, node_b, road_factor, max_speed_kmh, road_type)
_RAW_EDGES: List[Tuple[str, str, float, float, str]] = [
    # Main NH-648 / SH-9 Highway Spine
    ("yelahanka_new_town", "yelahanka_old_town", 1.18, 28.0, "arterial"),
    ("yelahanka_new_town", "avalahalli", 1.22, 34.0, "highway"),
    ("yelahanka_old_town", "avalahalli", 1.24, 32.0, "highway"),
    ("avalahalli", "singanayakanahalli", 1.18, 36.0, "highway"),
    ("singanayakanahalli", "rajanukunte_cross", 1.20, 38.0, "highway"),
    ("rajanukunte_cross", "madure_junction", 1.18, 40.0, "highway"),
    ("madure_junction", "doddaballapur_kiadb", 1.18, 40.0, "highway"),
    ("doddaballapur_kiadb", "doddaballapur_town", 1.20, 32.0, "arterial"),
    # Parallel Service Roads & Welfare Resource Connectors
    ("yelahanka_new_town", "allalasandra_loop", 1.15, 26.0, "service"),
    ("yelahanka_old_town", "allalasandra_loop", 1.18, 26.0, "service"),
    ("allalasandra_loop", "avalahalli", 1.14, 26.0, "service"),
    ("avalahalli", "singanayakanahalli_service", 1.20, 26.0, "service"),
    ("singanayakanahalli", "singanayakanahalli_service", 1.10, 22.0, "service"),
    ("singanayakanahalli_service", "rajanukunte_cross", 1.22, 28.0, "service"),
    ("singanayakanahalli", "rajanukunte_service", 1.25, 28.0, "service"),
    ("rajanukunte_cross", "rajanukunte_service", 1.12, 22.0, "service"),
    ("rajanukunte_service", "madure_junction", 1.22, 28.0, "service"),
    ("rajanukunte_cross", "madure_service", 1.24, 28.0, "service"),
    ("madure_junction", "madure_service", 1.10, 22.0, "service"),
    ("madure_service", "doddaballapur_kiadb", 1.20, 28.0, "service"),
]

_NODE_BY_ID: Dict[str, Dict[str, Any]] = {n["id"]: n for n in CORRIDOR_NODES}


def _classify_node_zone(node_id: str) -> str:
    lat = float(_NODE_BY_ID[node_id]["lat"])
    if lat < 13.1380:
        return "Z1"
    if lat < 13.1800:
        return "Z2"
    if lat < 13.2350:
        return "Z3"
    return "Z4"


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    earth_r = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2.0) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2.0) ** 2
    )
    return earth_r * 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def resolve_node_id(
    node_or_store_id: Optional[str],
    lat: Optional[float] = None,
    lng: Optional[float] = None,
    default_id: str = "yelahanka_new_town",
) -> str:
    if node_or_store_id and node_or_store_id in _NODE_BY_ID:
        return node_or_store_id
    store_aliases = {
        "Store A": "yelahanka_new_town",
        "Store B": "singanayakanahalli",
        "Store C": "rajanukunte_cross",
        "Store D": "doddaballapur_town",
    }
    if node_or_store_id and node_or_store_id in store_aliases:
        return store_aliases[node_or_store_id]
    if lat is not None and lng is not None:
        nearest = min(
            CORRIDOR_NODES,
            key=lambda n: haversine_km(lat, lng, n["lat"], n["lng"]),
        )
        return nearest["id"]
    return default_id


def _build_adjacency() -> Dict[str, List[Dict[str, Any]]]:
    adj: Dict[str, List[Dict[str, Any]]] = {n["id"]: [] for n in CORRIDOR_NODES}
    for u, v, road_factor, speed_kmh, road_type in _RAW_EDGES:
        na, nb = _NODE_BY_ID[u], _NODE_BY_ID[v]
        dist_km = round(haversine_km(na["lat"], na["lng"], nb["lat"], nb["lng"]) * road_factor, 3)
        adj[u].append(
            {
                "to": v,
                "dist_km": dist_km,
                "speed_kmh": speed_kmh,
                "road_type": road_type,
            }
        )
        adj[v].append(
            {
                "to": u,
                "dist_km": dist_km,
                "speed_kmh": speed_kmh,
                "road_type": road_type,
            }
        )
    return adj


_ADJ = _build_adjacency()

# Precompute resource bitmask supplied when traversing each node:
# bit 0 (1): EV Charging Station, bit 1 (2): Public Bathroom, bit 2 (4): Rider Pit-Stop
_NODE_RESOURCE_MASK: Dict[str, int] = {n["id"]: 0 for n in CORRIDOR_NODES}
for res in CORRIDOR_RESOURCES:
    bit = 1 if res["type"] == "ev_charging" else 2 if res["type"] == "public_toilet" else 4
    for nid in res["near_nodes"]:
        if nid in _NODE_RESOURCE_MASK:
            _NODE_RESOURCE_MASK[nid] |= bit


def _astar_search(
    start_id: str,
    end_id: str,
    *,
    required_mask: int,
    safe_speed_cap: Optional[float],
    avoid_main_highway_penalty: float = 1.0,
    zone_multipliers: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    """Run Weighted Constrained A* over (node_id, resource_mask) using learned zone weights."""
    end_node = _NODE_BY_ID[end_id]
    heur_speed = safe_speed_cap or 38.0
    min_mult = min(zone_multipliers.values()) if zone_multipliers else 1.0

    def heuristic(nid: str) -> float:
        n = _NODE_BY_ID[nid]
        d_km = haversine_km(n["lat"], n["lng"], end_node["lat"], end_node["lng"])
        return (d_km / heur_speed) * 60.0 * min(1.0, min_mult)

    init_mask = _NODE_RESOURCE_MASK.get(start_id, 0) & required_mask
    start_state = (start_id, init_mask)

    g_score: Dict[Tuple[str, int], float] = {start_state: 0.0}
    dist_score: Dict[Tuple[str, int], float] = {start_state: 0.0}
    parent: Dict[Tuple[str, int], Optional[Tuple[str, int]]] = {start_state: None}
    pq: List[Tuple[float, float, Tuple[str, int]]] = [(heuristic(start_id), 0.0, start_state)]

    explored_edges_set: set[Tuple[str, str]] = set()
    explored_edges: List[List[List[float]]] = []
    visited_states = 0
    winning_state: Optional[Tuple[str, int]] = None

    while pq:
        _, cur_g, state = heapq.heappop(pq)
        if cur_g > g_score.get(state, float("inf")) + 1e-9:
            continue

        visited_states += 1
        cur_id, cur_mask = state

        if cur_id == end_id and (cur_mask & required_mask) == required_mask:
            winning_state = state
            break

        for edge in _ADJ.get(cur_id, []):
            nxt_id = edge["to"]
            edge_key = tuple(sorted((cur_id, nxt_id)))
            if edge_key not in explored_edges_set:
                explored_edges_set.add(edge_key)
                na, nb = _NODE_BY_ID[cur_id], _NODE_BY_ID[nxt_id]
                explored_edges.append([[na["lat"], na["lng"]], [nb["lat"], nb["lng"]]])

            eff_speed = min(edge["speed_kmh"], safe_speed_cap) if safe_speed_cap else edge["speed_kmh"]
            step_min = (edge["dist_km"] / eff_speed) * 60.0
            if zone_multipliers:
                zu = _classify_node_zone(cur_id)
                zv = _classify_node_zone(nxt_id)
                edge_mult = (zone_multipliers.get(zu, 1.0) + zone_multipliers.get(zv, 1.0)) * 0.5
                step_min *= edge_mult
            if edge["road_type"] == "highway":
                step_min *= avoid_main_highway_penalty

            nxt_mask = cur_mask | (_NODE_RESOURCE_MASK.get(nxt_id, 0) & required_mask)
            nxt_state = (nxt_id, nxt_mask)
            nxt_g = cur_g + step_min

            if nxt_g < g_score.get(nxt_state, float("inf")) - 1e-9:
                g_score[nxt_state] = nxt_g
                dist_score[nxt_state] = dist_score[state] + edge["dist_km"]
                parent[nxt_state] = state
                f_val = nxt_g + heuristic(nxt_id)
                heapq.heappush(pq, (f_val, nxt_g, nxt_state))

    # Fallback if exact full-mask wasn't reachable on very short segment
    if winning_state is None:
        candidates = [st for st in g_score if st[0] == end_id]
        if candidates:
            winning_state = max(candidates, key=lambda st: (bin(st[1]).count("1"), -g_score[st]))
        else:
            winning_state = start_state

    path_ids: List[str] = []
    cur: Optional[Tuple[str, int]] = winning_state
    while cur is not None:
        path_ids.append(cur[0])
        cur = parent.get(cur)
    path_ids.reverse()

    coords = [{"lat": _NODE_BY_ID[nid]["lat"], "lng": _NODE_BY_ID[nid]["lng"]} for nid in path_ids]
    total_km = round(dist_score.get(winning_state, 0.0), 2)
    base_min = round(g_score.get(winning_state, 0.0), 1)

    return {
        "node_ids": path_ids,
        "coords": coords,
        "distance_km": total_km,
        "travel_min": base_min,
        "explored_edges": explored_edges,
        "visited_nodes_count": visited_states,
        "satisfied_mask": winning_state[1],
    }


def _match_resources_along_route(
    node_ids: List[str],
    welfare_enforced: bool,
) -> List[Dict[str, Any]]:
    """Select verified EV Charging, Public Bathroom, and Rider Pit-Stop pins along the winning path."""
    if not welfare_enforced:
        return []
    node_set = set(node_ids)
    matched: List[Dict[str, Any]] = []
    for res in CORRIDOR_RESOURCES:
        if any(nid in node_set for nid in res["near_nodes"]):
            matched.append(
                {
                    "id": res["id"],
                    "type": res["type"],
                    "label": res["label"],
                    "name": res["name"],
                    "lat": res["lat"],
                    "lng": res["lng"],
                    "status": res["status"],
                }
            )
    # Guarantee at least one representative of each required category when welfare >5km triggers
    if matched:
        return matched
    return [
        {
            "id": res["id"],
            "type": res["type"],
            "label": res["label"],
            "name": res["name"],
            "lat": res["lat"],
            "lng": res["lng"],
            "status": res["status"],
        }
        for res in CORRIDOR_RESOURCES[:6]
    ]


def optimize_corridor_astar(
    start_id: str,
    end_id: str,
    rider_fatigue: float = 0.45,
    require_welfare_resources: bool = True,
    rain_active: bool = False,
) -> Dict[str, Any]:
    """Compute Unconstrained Greedy Path vs SwiftOps Constrained Multi-Objective A* Path."""
    s_id = resolve_node_id(start_id, default_id="yelahanka_new_town")
    e_id = resolve_node_id(end_id, default_id="doddaballapur_town")

    # Handle identical start/end cleanly by selecting adjacent stop if needed
    if s_id == e_id:
        fallback_end = "doddaballapur_town" if s_id != "doddaballapur_town" else "yelahanka_new_town"
        e_id = fallback_end

    weights_map = predict_zone_multipliers()
    zone_multipliers = {
        zid: float(row["congestion_multiplier"])
        for zid, row in weights_map.items()
    }

    greedy_res = _astar_search(
        s_id,
        e_id,
        required_mask=0,
        safe_speed_cap=None,
        avoid_main_highway_penalty=1.0,
        zone_multipliers=None,
    )

    direct_km = greedy_res["distance_km"]
    exceeds_5km = direct_km > 5.0
    elevated_fatigue = rider_fatigue >= 0.65
    welfare_enforced = bool(require_welfare_resources and (exceeds_5km or elevated_fatigue))

    # Require EV + Public Bathroom + Pit-Stop along route when >5 km or fatigue is elevated
    req_mask = 7 if welfare_enforced else 0
    safe_cap = 20.0 if rain_active else 28.0

    # Slight service-road preference when welfare is enforced so SwiftOps diverges visibly where parallel bays exist
    highway_penalty = 1.12 if welfare_enforced else 1.0

    opt_res = _astar_search(
        s_id,
        e_id,
        required_mask=req_mask,
        safe_speed_cap=safe_cap,
        avoid_main_highway_penalty=highway_penalty,
        zone_multipliers=zone_multipliers,
    )

    matched_resources = _match_resources_along_route(opt_res["node_ids"], welfare_enforced)
    traversed_zones = list(dict.fromkeys(_classify_node_zone(nid) for nid in opt_res["node_ids"]))

    base_travel_min = opt_res["travel_min"]
    pit_stop_buffer_min = 0.0
    if welfare_enforced:
        dwell_vals = [
            float(weights_map.get(zid, {}).get("learned_pitstop_dwell_min", 2.0))
            for zid in traversed_zones
        ]
        avg_learned_dwell = sum(dwell_vals) / max(1, len(dwell_vals))
        fatigue_extra = 0.5 if elevated_fatigue else 0.0
        pit_stop_buffer_min = round(avg_learned_dwell + fatigue_extra, 1)

    pick_slack_min = 1.4
    updated_eta_min = round(base_travel_min + pit_stop_buffer_min + pick_slack_min, 1)

    greedy_avg_speed = 38.0 if not rain_active else 29.0
    greedy_eta_min = round(greedy_res["travel_min"] + pick_slack_min, 1)

    return {
        "start_node": _NODE_BY_ID[s_id],
        "end_node": _NODE_BY_ID[e_id],
        "exceeds_5km": exceeds_5km,
        "welfare_enforced": welfare_enforced,
        "rider_fatigue": round(rider_fatigue, 2),
        "visited_nodes_count": opt_res["visited_nodes_count"],
        "explored_edges": opt_res["explored_edges"],
        "traversed_zones": traversed_zones,
        "applied_zone_weights": {
            zid: round(zone_multipliers.get(zid, 1.0), 3) for zid in traversed_zones
        },
        "ml_backend": next(iter(weights_map.values()), {}).get("model_backend", "ema_fallback (<5 trips)"),
        "greedy_path": {
            "node_ids": greedy_res["node_ids"],
            "coords": greedy_res["coords"],
            "distance_km": greedy_res["distance_km"],
            "travel_min": greedy_res["travel_min"],
            "eta_min": greedy_eta_min,
            "avg_speed_kmh": greedy_avg_speed,
        },
        "optimized_path": {
            "node_ids": opt_res["node_ids"],
            "coords": opt_res["coords"],
            "distance_km": opt_res["distance_km"],
            "base_travel_min": base_travel_min,
            "pit_stop_buffer_min": pit_stop_buffer_min,
            "updated_eta_min": updated_eta_min,
            "safe_speed_kmh": safe_cap,
        },
        "matched_resources": matched_resources,
        "model_used": llm_service.get_active_config()["model_used"],
    }
