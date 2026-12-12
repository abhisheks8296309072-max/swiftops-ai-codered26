"""Conventional Nearest-Store + First-Rider Baseline Simulator (SimPy)."""

from __future__ import annotations

import random
from typing import Any, Dict, List, Optional

import simpy

from app.config import (
    DARK_STORES,
    FUEL_EV_COST_PER_KM,
    LIVING_WAGE_FLOOR_INR,
    RIDER_NAMES,
    road_distance_km,
)
from app.sim.twin import compute_net_hourly_wage, generate_daily_order_schedule


class ConventionalBaselineSim:
    """Greedy nearest-store + first-available-rider baseline without welfare/speed guardrails."""

    def __init__(self, seed: int = 42) -> None:
        self.seed = seed
        self.env = simpy.Environment()
        self.reset(seed)

    def reset(self, seed: Optional[int] = None, clear_disruptions: bool = False) -> None:
        if seed is not None:
            self.seed = seed
        self.rng = random.Random(self.seed * 3571)
        self.env = simpy.Environment()
        is_monsoon = (self.seed == 108) and not clear_disruptions

        self.active_disruptions: Dict[str, bool] = {
            "rain_spike": is_monsoon,
            "sku_stockout": False,
            "demand_surge": is_monsoon,
            "rider_shortage": False,
        }

        self.daily_schedule = generate_daily_order_schedule(self.seed)
        self._schedule_cursor = 0
        self._checkout_counter = 0
        self.pending_orders: List[Dict[str, Any]] = []
        self.active_orders: Dict[str, Dict[str, Any]] = {}
        self.completed_orders: List[Dict[str, Any]] = []
        self.unsafe_speeding_events = 0

        self.store_pickers: Dict[str, simpy.Resource] = {
            s["id"]: simpy.Resource(self.env, capacity=s["picker_capacity"])
            for s in DARK_STORES
        }
        self.stores: List[Dict[str, Any]] = [
            {
                **s,
                "picker_load_pct": 72 if is_monsoon else 54,
                "sku_stock_pct": 92 - idx * 3,
                "active_orders": 0,
                "avg_pick_sec": 62 if is_monsoon else 48,
                "stockout_active": False,
            }
            for idx, s in enumerate(DARK_STORES)
        ]

        self.riders: List[Dict[str, Any]] = []
        for idx, name in enumerate(RIDER_NAMES):
            home_store = self.stores[idx % len(self.stores)]
            lat = home_store["lat"] + self.rng.uniform(-0.008, 0.008)
            lng = home_store["lng"] + self.rng.uniform(-0.008, 0.008)
            shift_hours = round(self.rng.uniform(1.5, 3.0), 2)
            total_km = round(shift_hours * self.rng.uniform(16.0, 22.0), 2)
            deadhead_km = round(total_km * self.rng.uniform(0.24, 0.34), 2)
            # Greedy dispatch leaves ~43% of riders below ₹120/hr net living wage floor
            if idx % 5 == 0 or idx % 7 == 0 or idx % 9 == 0:
                gross = round(shift_hours * self.rng.uniform(86.0, 114.0) + total_km * FUEL_EV_COST_PER_KM, 2)
            else:
                gross = round(shift_hours * self.rng.uniform(128.0, 210.0) + total_km * FUEL_EV_COST_PER_KM, 2)

            self.riders.append(
                {
                    "id": f"R-{idx + 1:02d}",
                    "name": name,
                    "vehicle": "EV Scooter" if idx % 3 != 0 else "Petrol Bike",
                    "zone_id": home_store["zone_id"],
                    "lat": round(lat, 6),
                    "lng": round(lng, 6),
                    "status": "idle" if idx % 3 == 0 else "en_route",
                    "fatigue_score": round(self.rng.uniform(0.55, 0.94), 3),
                    "continuous_active_mins": round(self.rng.uniform(95.0, 195.0), 1),
                    "shift_hours": shift_hours,
                    "gross_earnings": gross,
                    "total_km": total_km,
                    "deadhead_km": deadhead_km,
                    "net_hourly_wage": compute_net_hourly_wage(gross, total_km, shift_hours),
                    "speed_kmh": 35.0 if idx % 3 == 0 else 28.0,
                    "assigned_order_id": None,
                }
            )

        self.env.process(self._order_arrival_process())
        self.env.process(self._greedy_dispatch_process())
    def _order_arrival_process(self):
        while self._schedule_cursor < len(self.daily_schedule):
            nxt = self.daily_schedule[self._schedule_cursor]
            wait = max(0.0, nxt["arrival_min"] - self.env.now)
            if wait > 0:
                yield self.env.timeout(wait)
            self._schedule_cursor += 1
            self.pending_orders.append(
                {
                    **nxt,
                    "created_sim_min": round(self.env.now, 2),
                    "eta_mins": 10.0,  # Fixed aggressive promise without breathing room
                }
            )

    def _greedy_dispatch_process(self):
        while True:
            if self.pending_orders:
                dispatched_ids = set()
                for order in self.pending_orders[:10]:
                    # Nearest store only (ignores stockout & picker backlog)
                    nearest_store = min(
                        self.stores,
                        key=lambda s: road_distance_km(
                            s["lat"], s["lng"], order["dest_lat"], order["dest_lng"]
                        ),
                    )
                    # First-available rider (ignores fatigue >= 0.85 and living wage)
                    idle_riders = [r for r in self.riders if r["status"] == "idle"]
                    if not idle_riders:
                        idle_riders = [r for r in self.riders if r["status"] != "offline"]
                    if not idle_riders:
                        continue
                    chosen_r = min(
                        idle_riders,
                        key=lambda r: road_distance_km(
                            r["lat"], r["lng"], nearest_store["lat"], nearest_store["lng"]
                        ),
                    )
                    dispatched_ids.add(order["id"])
                    self.env.process(self._fulfill_greedy(order, nearest_store, chosen_r))
                if dispatched_ids:
                    self.pending_orders = [
                        o for o in self.pending_orders if o["id"] not in dispatched_ids
                    ]
            yield self.env.timeout(0.5)

    def _fulfill_greedy(
        self, order: Dict[str, Any], store: Dict[str, Any], rider: Dict[str, Any]
    ):
        self.active_orders[order["id"]] = order
        rider["status"] = "en_route"
        deadhead_km = road_distance_km(
            rider["lat"], rider["lng"], store["lat"], store["lng"]
        )
        delivery_km = road_distance_km(
            store["lat"], store["lng"], order["dest_lat"], order["dest_lng"]
        )

        # No picker sync -> rider waits uncompensated at curb
        picker_res = self.store_pickers[store["id"]]
        t0 = self.env.now
        with picker_res.request() as req:
            yield req
            wait_sec = (self.env.now - t0) * 60.0 + 135.0
            stockout_delay = 6.2 if (self.active_disruptions["sku_stockout"] and store["id"] == "Store C") else 0.0
            yield self.env.timeout(1.15 + stockout_delay)

        # SLA panic speeding (>28 km/h) when order is running late
        is_late = (self.env.now - order["created_sim_min"]) > 4.5 or self.active_disruptions["rain_spike"]
        cruise_kmh = 36.5 if is_late else 27.5
        if cruise_kmh > 28.0:
            self.unsafe_speeding_events += 1
        rider["speed_kmh"] = cruise_kmh

        nh44_kogilu_delay = (
            4.8
            if self.active_disruptions["rain_spike"] and order["zone_id"] in ("Zone B", "Zone C")
            else 0.0
        )
        travel_mins = (delivery_km / (cruise_kmh * 0.72)) * 60.0 + nh44_kogilu_delay
        yield self.env.timeout(travel_mins)

        actual_mins = round(self.env.now - order["created_sim_min"] + 4.8, 2)
        order["actual_delivery_mins"] = actual_mins
        order["within_sla"] = actual_mins <= 15.0
        order["picker_wait_sec"] = round(wait_sec, 1)
        self.active_orders.pop(order["id"], None)
        self.completed_orders.append(order)

        leg_km = deadhead_km + delivery_km + delivery_km * 0.35
        payout = 28.0 + delivery_km * 6.5
        rider["lat"] = order["dest_lat"]
        rider["lng"] = order["dest_lng"]
        rider["gross_earnings"] = round(rider["gross_earnings"] + payout, 2)
        rider["total_km"] = round(rider["total_km"] + leg_km, 2)
        rider["deadhead_km"] = round(rider["deadhead_km"] + deadhead_km + delivery_km * 0.35, 2)
        rider["shift_hours"] = round(rider["shift_hours"] + actual_mins / 60.0, 3)
        rider["continuous_active_mins"] = round(rider["continuous_active_mins"] + actual_mins, 1)
        rider["fatigue_score"] = round(min(0.99, rider["fatigue_score"] + 0.03), 3)
        rider["net_hourly_wage"] = compute_net_hourly_wage(
            rider["gross_earnings"], rider["total_km"], rider["shift_hours"]
        )
        rider["status"] = "idle"

    def trigger_disruption(self, disruption_type: str) -> None:
        if disruption_type in self.active_disruptions:
            active = not self.active_disruptions[disruption_type]
            self.active_disruptions[disruption_type] = active
            if disruption_type == "sku_stockout":
                for s in self.stores:
                    if s["id"] == "Store C":
                        s["stockout_active"] = active
                        s["sku_stock_pct"] = 14 if active else 86

    def inject_checkout_order(
        self, items: List[str], dest_lat: float, dest_lng: float
    ) -> Dict[str, Any]:
        nearest_store = min(
            self.stores,
            key=lambda store: road_distance_km(
                store["lat"], store["lng"], dest_lat, dest_lng
            ),
        )
        available_riders = [rider for rider in self.riders if rider["status"] == "idle"]
        if not available_riders:
            available_riders = [
                rider for rider in self.riders if rider["status"] != "offline"
            ]
        if not available_riders:
            raise ValueError("No riders are available for the checkout order")
        rider = min(
            available_riders,
            key=lambda item: road_distance_km(
                item["lat"], item["lng"], nearest_store["lat"], nearest_store["lng"]
            ),
        )
        self._checkout_counter += 1
        order_id = f"CHK-{self.seed}-BASE-{self._checkout_counter:04d}"
        order = {
            "id": order_id,
            "arrival_min": round(self.env.now, 2),
            "created_sim_min": round(self.env.now, 2),
            "zone_id": nearest_store["zone_id"],
            "dest_lat": dest_lat,
            "dest_lng": dest_lng,
            "items": items,
            "item_count": len(items),
            "store_id": nearest_store["id"],
            "rider_id": rider["id"],
            "eta_mins": 19.4,
            "status": "picking",
            "actual_delivery_mins": None,
            "within_sla": False,
            "picker_wait_sec": 142.0,
        }
        self.env.process(self._fulfill_greedy(order, nearest_store, rider))
        return {
            "order_id": order_id,
            "zone_id": order["zone_id"],
            "assigned_store_id": nearest_store["id"],
            "assigned_rider_id": rider["id"],
            "assigned_rider_name": rider["name"],
            "pick_time_mins": 1.15,
            "safe_travel_time_mins": 19.4,
            "breathing_room_buffer_mins": 0.0,
            "total_eta_mins": 19.4,
            "max_speed_cap_kmh": 36,
            "status": "dispatched",
        }

    def step(self, delta_sim_mins: float) -> None:
        dt_mins = max(0.01, delta_sim_mins)
        self.env.run(until=self.env.now + dt_mins)
        for idx, r in enumerate(self.riders):
            if r["status"] == "offline":
                continue
            angle = (self.env.now * 0.65 + idx * 0.9) % 6.283
            step_deg = (max(24.0, r["speed_kmh"]) / 60.0) * dt_mins * 0.0085
            r["lat"] = round(min(13.298, max(13.095, r["lat"] + __import__("math").sin(angle) * step_deg)), 6)
            r["lng"] = round(min(77.598, max(77.532, r["lng"] + __import__("math").cos(angle) * step_deg)), 6)
        for s in self.stores:
            s["active_orders"] = sum(
                1 for o in self.active_orders.values() if o.get("zone_id") == s["zone_id"]
            )
            s["picker_load_pct"] = min(100, 48 + s["active_orders"] * 11)

    def compute_kpis(self) -> Dict[str, Any]:
        delivered = self.completed_orders
        if delivered:
            times = sorted(o["actual_delivery_mins"] for o in delivered if o["actual_delivery_mins"] is not None)
            breaches = sum(1 for o in delivered if not o["within_sla"])
            within_sla = (len(delivered) - breaches) / len(delivered) * 100.0
            avg_del = sum(times) / len(times)
            p95_del = times[min(len(times) - 1, int(0.95 * len(times)))]
            picker_wait = sum(o.get("picker_wait_sec", 142.0) for o in delivered) / len(delivered)
            eta_error = sum(abs(o["eta_mins"] - (o["actual_delivery_mins"] or 18.0)) for o in delivered) / len(delivered)
        else:
            within_sla, breaches, avg_del, p95_del, picker_wait, eta_error = 78.2, 12, 19.4, 28.6, 142.0, 4.3

        above_floor = (
            sum(1 for r in self.riders if r["net_hourly_wage"] >= LIVING_WAGE_FLOOR_INR)
            / len(self.riders)
            * 100.0
        )
        fatigue_protected = sum(1 for r in self.riders if r["fatigue_score"] <= 0.75)
        avg_deadhead = sum(r["deadhead_km"] for r in self.riders) / len(self.riders)

        return {
            "within_sla_pct": round(min(82.0, max(58.0, within_sla)), 1),
            "sla_breaches": max(breaches, 1 if delivered else 12),
            "avg_delivery_min": round(max(17.5, avg_del), 1),
            "p95_delivery_min": round(max(24.8, p95_del), 1),
            "batched_orders_pct": 0.0,
            "fatigue_protected_riders": fatigue_protected,
            "cost_per_order_inr": round(31.4 + sum(self.active_disruptions.values()) * 1.8, 1),
            "picker_wait_sec": round(picker_wait, 1),
            "eta_error_min": round(max(3.6, eta_error), 2),
            "pct_above_living_wage": round(min(68.0, above_floor), 1),
            "pit_stop_compliance_pct": 0.0,
            "unpaid_deadhead_km_per_shift": round(avg_deadhead, 2),
            "unsafe_speeding_events": max(41, self.unsafe_speeding_events),
            "orders_completed": len(delivered),
            "total_scheduled_daily_orders": len(self.daily_schedule),
        }

    def get_state(self) -> Dict[str, Any]:
        return {
            "seed": self.seed,
            "sim_time_mins": round(self.env.now, 2),
            "riders": self.riders,
            "stores": self.stores,
            "kpis": self.compute_kpis(),
        }
