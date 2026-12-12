"""Shared Yelahanka–Doddaballapur SH-9 corridor fixtures, SKU catalog, and domain helpers for SwiftOps AI."""

from __future__ import annotations

import math
from typing import Any, Dict, List, TypedDict


LIVING_WAGE_FLOOR_INR = 120.0  # Net hourly wage floor after fuel/EV cost (₹/hr)
FUEL_EV_COST_PER_KM = 2.2       # ₹/km deducted from gross earnings
NORMAL_SPEED_CAP_KMH = 28.0
RAIN_SPEED_CAP_KMH = 20.0
FATIGUE_HARD_CAP = 0.75         # Fatigue-aware dispatch cap (>0.75 routed to pit-stop)
CONTINUOUS_ACTIVE_MAX_MINS = 150.0
PIT_STOP_BREAK_MINS = 15.0
DAILY_ORDER_TARGET = 2460       # 2,400+ daily orders per seed

CORRIDOR_CENTER = (13.1960, 77.5680)
YELAHANKA_CENTER = CORRIDOR_CENTER
BENGALURU_CENTER = CORRIDOR_CENTER

ZONES = ["Zone A", "Zone B", "Zone C", "Zone D"]


class StoreFixture(TypedDict):
    id: str
    name: str
    neighborhood: str
    zone_id: str
    lat: float
    lng: float
    picker_capacity: int


class MicroHubFixture(TypedDict):
    id: str
    name: str
    neighborhood: str
    zone_id: str
    lat: float
    lng: float


class PitStopFixture(TypedDict):
    id: str
    name: str
    neighborhood: str
    lat: float
    lng: float
    capacity: int
    amenities: List[str]
    hydration_status: str


class HexFixture(TypedDict):
    id: str
    zone_id: str
    h3_index: str
    lat: float
    lng: float
    base_pressure: float


class SkuFixture(TypedDict):
    id: str
    name: str
    initial_stock: int
    restock_threshold: int
    restock_batch: int
    affected_by_stockout: bool


SKU_CATALOG: List[SkuFixture] = [
    {"id": "sku-milk", "name": "Nandini GoodLife Milk (1L)", "initial_stock": 42, "restock_threshold": 12, "restock_batch": 24, "affected_by_stockout": True},
    {"id": "sku-coconut", "name": "Tender Coconut (Fresh Cut)", "initial_stock": 34, "restock_threshold": 10, "restock_batch": 20, "affected_by_stockout": True},
    {"id": "sku-idli", "name": "ID Fresh Idli/Dosa Batter", "initial_stock": 30, "restock_threshold": 9, "restock_batch": 18, "affected_by_stockout": True},
    {"id": "sku-mango", "name": "Alphonso Mangoes (500g)", "initial_stock": 26, "restock_threshold": 8, "restock_batch": 16, "affected_by_stockout": False},
    {"id": "sku-coffee", "name": "Third Wave Cold Brew Can", "initial_stock": 28, "restock_threshold": 8, "restock_batch": 16, "affected_by_stockout": False},
    {"id": "sku-eggs", "name": "Farm Free-Range Eggs (6 pcs)", "initial_stock": 36, "restock_threshold": 10, "restock_batch": 20, "affected_by_stockout": True},
    {"id": "sku-coriander", "name": "Organic Coriander & Curry Leaves", "initial_stock": 40, "restock_threshold": 12, "restock_batch": 24, "affected_by_stockout": False},
    {"id": "sku-atta", "name": "Aashirvaad Superior MP Atta (5kg)", "initial_stock": 22, "restock_threshold": 6, "restock_batch": 14, "affected_by_stockout": False},
]


DARK_STORES: List[StoreFixture] = [
    {
        "id": "Store A",
        "name": "Store A — Yelahanka New Town",
        "neighborhood": "Mother Dairy Circle / SH-9 South",
        "zone_id": "Zone A",
        "lat": 13.1018,
        "lng": 77.5842,
        "picker_capacity": 6,
    },
    {
        "id": "Store B",
        "name": "Store B — Avalahalli / Singanayakanahalli",
        "neighborhood": "SH-9 Doddaballapur Main Rd",
        "zone_id": "Zone B",
        "lat": 13.1512,
        "lng": 77.5715,
        "picker_capacity": 6,
    },
    {
        "id": "Store C",
        "name": "Store C — Rajanukunte Hub",
        "neighborhood": "Rajanukunte Cross, SH-9",
        "zone_id": "Zone C",
        "lat": 13.1985,
        "lng": 77.5590,
        "picker_capacity": 5,
    },
    {
        "id": "Store D",
        "name": "Store D — Doddaballapur Town / KIADB",
        "neighborhood": "KIADB Industrial Area, SH-9 North",
        "zone_id": "Zone D",
        "lat": 13.2910,
        "lng": 77.5412,
        "picker_capacity": 5,
    },
]

MICRO_HUBS: List[MicroHubFixture] = [
    {
        "id": "Micro-Hub E1",
        "name": "Backup Micro-Hub E1 (Madure / SH-9)",
        "neighborhood": "Rajanukunte–Doddaballapur Midpoint",
        "zone_id": "Zone C",
        "lat": 13.2385,
        "lng": 77.5515,
    },
    {
        "id": "Micro-Hub E2",
        "name": "Backup Micro-Hub E2 (Singanayakanahalli)",
        "neighborhood": "SH-9 Service Rd",
        "zone_id": "Zone B",
        "lat": 13.1365,
        "lng": 77.5762,
    },
]

PIT_STOPS: List[PitStopFixture] = [
    {
        "id": "Pit-Stop P1",
        "name": "Yelahanka–Avalahalli Rest Bay",
        "neighborhood": "SH-9 Km 4, Yelahanka",
        "lat": 13.1265,
        "lng": 77.5785,
        "capacity": 6,
        "amenities": ["Shaded Rest Bay", "RO Hydration", "Fast EV Swap", "First Aid"],
        "hydration_status": "RO Chilled 100% • 6 Shaded Bays",
    },
    {
        "id": "Pit-Stop P2",
        "name": "Rajanukunte Hydration Pit-Stop",
        "neighborhood": "Rajanukunte Junction, SH-9",
        "lat": 13.2015,
        "lng": 77.5582,
        "capacity": 6,
        "amenities": ["Shaded Rest Bay", "Electrolytes", "EV Charger", "Restroom"],
        "hydration_status": "Electrolytes Full • 6 Shaded Bays",
    },
    {
        "id": "Pit-Stop P3",
        "name": "Doddaballapur KIADB Rider Bay",
        "neighborhood": "Doddaballapur Bypass, SH-9",
        "lat": 13.2840,
        "lng": 77.5435,
        "capacity": 5,
        "amenities": ["Shaded Rest Bay", "RO Hydration", "Rain Gear", "EV Swap"],
        "hydration_status": "RO & Rain Kits Ready • 5 Bays",
    },
]

# Corridor customer delivery clusters along SH-9 (Yelahanka to Doddaballapur)
HEX_ZONES: List[HexFixture] = [
    {"id": "CLUS-A1", "zone_id": "Zone A", "h3_index": "cor-ylk-1", "lat": 13.1007, "lng": 77.5912, "base_pressure": 0.56},
    {"id": "CLUS-A2", "zone_id": "Zone A", "h3_index": "cor-ylk-2", "lat": 13.1045, "lng": 77.5815, "base_pressure": 0.60},
    {"id": "CLUS-A3", "zone_id": "Zone A", "h3_index": "cor-ylk-3", "lat": 13.1160, "lng": 77.5805, "base_pressure": 0.50},
    {"id": "CLUS-B1", "zone_id": "Zone B", "h3_index": "cor-sng-1", "lat": 13.1445, "lng": 77.5735, "base_pressure": 0.62},
    {"id": "CLUS-B2", "zone_id": "Zone B", "h3_index": "cor-sng-2", "lat": 13.1538, "lng": 77.5702, "base_pressure": 0.65},
    {"id": "CLUS-B3", "zone_id": "Zone B", "h3_index": "cor-sng-3", "lat": 13.1685, "lng": 77.5665, "base_pressure": 0.54},
    {"id": "CLUS-C1", "zone_id": "Zone C", "h3_index": "cor-raj-1", "lat": 13.1945, "lng": 77.5605, "base_pressure": 0.61},
    {"id": "CLUS-C2", "zone_id": "Zone C", "h3_index": "cor-raj-2", "lat": 13.2040, "lng": 77.5572, "base_pressure": 0.64},
    {"id": "CLUS-C3", "zone_id": "Zone C", "h3_index": "cor-mad-1", "lat": 13.2415, "lng": 77.5495, "base_pressure": 0.52},
    {"id": "CLUS-D1", "zone_id": "Zone D", "h3_index": "cor-ddb-1", "lat": 13.2795, "lng": 77.5435, "base_pressure": 0.58},
    {"id": "CLUS-D2", "zone_id": "Zone D", "h3_index": "cor-ddb-2", "lat": 13.2927, "lng": 77.5389, "base_pressure": 0.63},
    {"id": "CLUS-D3", "zone_id": "Zone D", "h3_index": "cor-ddb-3", "lat": 13.2872, "lng": 77.5465, "base_pressure": 0.55},
]

ZONE_CENTERS: Dict[str, tuple[float, float]] = {
    "Zone A": (13.1018, 77.5842),
    "Zone B": (13.1512, 77.5715),
    "Zone C": (13.1985, 77.5590),
    "Zone D": (13.2910, 77.5412),
}

RIDER_NAMES = [
    "Karthik R.", "Arun Gowda", "Manjunath S.", "Imran Pasha", "Suresh Babu",
    "Naveen K.", "Deepak Naik", "Raghu V.", "Prashanth M.", "Farhan Ali",
    "Vikram Shetty", "Chetan Raj", "Ramesh D.", "Santosh P.", "Ajay Kumar",
    "Mahesh B.", "Syed Zafar", "Harish N.", "Vinay Joshi", "Ganesh T.",
    "Kiran Deshmukh", "Nikhil Rao", "Yogesh M.", "Tariq Ahmed", "Lokesh K.",
    "Pavan Hegde", "Rohit Sharma", "Anand V.", "Darshan P.", "Salman Khan",
    "Murali G.", "Shiva Prasad", "Uday Kiran", "Bharath C.", "Tejas Kulkarni",
]


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance between two WGS84 coordinates in kilometers."""
    r = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2.0) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2.0) ** 2
    )
    return r * 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def road_distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """NH-648 / SH-9 Yelahanka–Doddaballapur corridor road distance with 1.24x tortuosity factor."""
    return max(0.4, haversine_km(lat1, lng1, lat2, lng2) * 1.24)


CORRIDOR_HOTSPOTS: List[Dict[str, Any]] = [
    {
        "id": "HS-YLK",
        "name": "Yelahanka New Town",
        "zone_id": "Zone A",
        "lat": 13.1018,
        "lng": 77.5842,
        "base_orders_hr": 44,
        "surge_orders_hr": 82,
    },
    {
        "id": "HS-SNG",
        "name": "Singanayakanahalli",
        "zone_id": "Zone B",
        "lat": 13.1512,
        "lng": 77.5715,
        "base_orders_hr": 38,
        "surge_orders_hr": 74,
    },
    {
        "id": "HS-RAJ",
        "name": "Rajanukunte",
        "zone_id": "Zone C",
        "lat": 13.1985,
        "lng": 77.5590,
        "base_orders_hr": 35,
        "surge_orders_hr": 68,
    },
    {
        "id": "HS-DDB",
        "name": "Doddaballapur",
        "zone_id": "Zone D",
        "lat": 13.2910,
        "lng": 77.5412,
        "base_orders_hr": 41,
        "surge_orders_hr": 79,
    },
]

# Verified EV Charging Stations, Petrol Bunks, and Public Toilets along NH-648 / SH-9 (>5 km routes)
CORRIDOR_AMENITIES: List[Dict[str, Any]] = [
    {
        "id": "EV-1",
        "type": "ev_charging",
        "label": "EV Charging",
        "name": "Ather / Bescom Fast EV Hub — Singanayakanahalli",
        "lat": 13.1462,
        "lng": 77.5734,
        "status": "4/6 Ports Free • 15kW DC",
    },
    {
        "id": "EV-2",
        "type": "ev_charging",
        "label": "EV Charging",
        "name": "Zeon EV Charging — Rajanukunte NH-648",
        "lat": 13.2045,
        "lng": 77.5574,
        "status": "3/4 Ports Free • Fast Swap",
    },
    {
        "id": "FUEL-1",
        "type": "petrol_bunk",
        "label": "Petrol Bunk",
        "name": "IndianOil Highway Bunk — Avalahalli",
        "lat": 13.1338,
        "lng": 77.5768,
        "status": "Open 24h • Air & Fuel",
    },
    {
        "id": "FUEL-2",
        "type": "petrol_bunk",
        "label": "Petrol Bunk",
        "name": "HPCL NH-648 Bunk — Madure Cross",
        "lat": 13.2435,
        "lng": 77.5498,
        "status": "Open 24h • Rider Bay",
    },
    {
        "id": "WC-1",
        "type": "public_toilet",
        "label": "Public Toilet",
        "name": "Yelahanka–Singanayakanahalli Civic Restroom",
        "lat": 13.1288,
        "lng": 77.5781,
        "status": "Verified Clean • Shaded Parking",
    },
    {
        "id": "WC-2",
        "type": "public_toilet",
        "label": "Public Toilet",
        "name": "Doddaballapur KIADB Transit Restroom",
        "lat": 13.2812,
        "lng": 77.5439,
        "status": "Verified Clean • RO Water",
    },
]

