"""FastAPI REST + WebSocket server for SwiftOps AI on port 8000."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Literal, Optional, Set

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.config import (
    CORRIDOR_AMENITIES,
    CORRIDOR_HOTSPOTS,
    LIVING_WAGE_FLOOR_INR,
    road_distance_km,
)
from app.db import Database
from app.llm_service import grok_service, llm_service
from app.ml_learner import (
    get_ml_stats,
    record_trip_and_retrain,
    reset_ml_memory,
)
from app.route_optimizer import optimize_corridor_astar, resolve_node_id
from app.sim.baseline import ConventionalBaselineSim
from app.sim.twin import SwiftOpsDigitalTwin
from app.zone_orchestrator import rebalance_virtual_zones


class SimControlRequest(BaseModel):
    action: Literal["play", "pause", "reset", "speed", "mode", "seed"]
    seed: Optional[int] = None
    speed: Optional[float] = None
    mode: Optional[Literal["swiftops", "baseline", "split"]] = None


class CheckoutOrderRequest(BaseModel):
    items: List[str] = Field(..., min_length=1)
    dest_lat: float = Field(default=13.1018)
    dest_lng: float = Field(default=77.5842)


class AiExplainRequest(BaseModel):
    event_type: Optional[str] = "manual_analysis"
    disruption_type: Optional[str] = None


class RouteOptimizeRequest(BaseModel):
    start_id: Optional[str] = None
    end_id: Optional[str] = None
    rider_fatigue: float = Field(default=0.45, ge=0.0, le=1.0)
    require_welfare_resources: bool = Field(default=True)
    # Legacy optional fields kept for seamless compatibility
    origin_store_id: str = Field(default="Store A")
    dest_lat: float = Field(default=13.2910)
    dest_lng: float = Field(default=77.5412)
    dest_label: str = Field(default="Doddaballapur Town")
    simulate_surge: bool = Field(default=False)
    rider_repositioning: bool = Field(default=True)


class ZoneRebalanceRequest(BaseModel):
    surge_triggered: bool = Field(default=True)


class RecordOutcomeRequest(BaseModel):
    zone_ids: List[str] = Field(default_factory=lambda: ["Z1", "Z2", "Z3", "Z4"])
    predicted_eta_min: float = Field(..., gt=0.0)
    actual_duration_min: Optional[float] = Field(default=None, gt=0.0)
    actual_eta_min: Optional[float] = Field(default=None, gt=0.0)
    actual_pitstop_dwell_min: Optional[float] = Field(default=None, ge=0.5, le=10.0)
    pitstop_dwell_min: Optional[float] = Field(default=None, ge=0.5, le=10.0)


class SimManager:
    """Thread/async-safe coordinator for SwiftOpsDigitalTwin, BaselineSim, SQLite, and WS clients."""

    def __init__(self) -> None:
        self.db = Database()
        self.seed: int = 42
        self.speed: float = 1.0
        self.mode: Literal["swiftops", "baseline", "split"] = "swiftops"
        self.is_running: bool = True

        self.twin = SwiftOpsDigitalTwin(seed=self.seed)
        self.baseline = ConventionalBaselineSim(seed=self.seed)
        self.run_id = self.db.create_run(self.seed, self.mode, self.speed)
        self._lock = asyncio.Lock()
        self._ws_clients: Set[WebSocket] = set()
        self._tick_count = 0

    def get_payload(self) -> Dict[str, Any]:
        twin_state = self.twin.get_state()
        baseline_state = self.baseline.get_state()
        active_state = baseline_state if self.mode == "baseline" else twin_state
        sim_time_mins = round(float(active_state["sim_time_mins"]), 2)
        clock_seconds = (18 * 3600 + 15 * 60 + int(sim_time_mins * 60)) % (24 * 3600)
        clock = f"{clock_seconds // 3600:02d}:{(clock_seconds % 3600) // 60:02d}:{clock_seconds % 60:02d}"
        return {
            "seed": self.seed,
            "speed": self.speed,
            "mode": self.mode,
            "is_running": self.is_running,
            "clock": clock,
            "sim_time_mins": sim_time_mins,
            "kpis": active_state["kpis"],
            "riders": active_state["riders"],
            "stores": active_state["stores"],
            "h3_zones": twin_state.get("hex_zones", []),
            "decision_logs": twin_state.get("decision_logs", []),
            "active_disruptions": twin_state.get("active_disruptions", {}),
            "living_wage_floor_inr": LIVING_WAGE_FLOOR_INR,
            "swiftops": twin_state,
            "baseline": baseline_state,
            "baseline_kpis": baseline_state["kpis"],
        }

    async def step_and_broadcast(self, real_dt_sec: float = 0.4) -> None:
        async with self._lock:
            if self.is_running:
                sim_delta_mins = (real_dt_sec / 60.0) * self.speed * 3.0
                self.twin.step(sim_delta_mins)
                self.baseline.step(sim_delta_mins)
                self._tick_count += 1

                # Periodically flush riders & logs to SQLite
                if self._tick_count % 6 == 0:
                    self.db.upsert_riders(self.run_id, self.twin.riders)
                    for log in self.twin.decision_logs[:3]:
                        self.db.insert_decision_log(self.run_id, log)

            payload = self.get_payload()

        await self.broadcast_payload(payload)

    async def broadcast_payload(self, payload: Dict[str, Any]) -> None:
        if self._ws_clients:
            dead: List[WebSocket] = []
            for ws in list(self._ws_clients):
                try:
                    await ws.send_json(payload)
                except Exception:
                    dead.append(ws)
            for ws in dead:
                self._ws_clients.discard(ws)

    async def control(self, req: SimControlRequest) -> Dict[str, Any]:
        async with self._lock:
            if req.speed is not None:
                if req.speed not in (1, 10, 30, 1.0, 10.0, 30.0):
                    raise HTTPException(status_code=422, detail="speed must be 1, 10, or 30")
                self.speed = float(req.speed)
            if req.mode is not None:
                self.mode = req.mode

            seed_changed = req.seed is not None and req.seed != self.seed
            if req.seed is not None:
                self.seed = req.seed

            if req.action == "play":
                self.is_running = True
            elif req.action == "pause":
                self.is_running = False
            elif req.action == "speed" and req.speed is None:
                raise HTTPException(status_code=422, detail="speed is required for speed action")
            elif req.action == "mode" and req.mode is None:
                raise HTTPException(status_code=422, detail="mode is required for mode action")
            elif req.action == "seed" and req.seed is None:
                raise HTTPException(status_code=422, detail="seed is required for seed action")

            if req.action == "reset" or seed_changed or req.action == "seed":
                is_explicit_reset = req.action == "reset"
                self.twin.reset(self.seed, clear_disruptions=is_explicit_reset)
                self.baseline.reset(self.seed, clear_disruptions=is_explicit_reset)
                self.run_id = self.db.create_run(self.seed, self.mode, self.speed)

            payload = self.get_payload()

        await self.broadcast_payload(payload)
        return payload

    async def trigger_disruption(self, disruption_type: str) -> Dict[str, Any]:
        async with self._lock:
            try:
                self.twin.trigger_disruption(disruption_type)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            self.baseline.trigger_disruption(disruption_type)
            if self.is_running:
                # Step briefly so collaborative handoffs / GLOP response execute immediately
                self.twin.step(0.5)
                self.baseline.step(0.5)
            if self.twin.decision_logs:
                self.db.insert_decision_log(self.run_id, self.twin.decision_logs[0])
            payload = self.get_payload()
        await self.broadcast_payload(payload)
        return payload

    async def checkout_order(self, req: CheckoutOrderRequest) -> Dict[str, Any]:
        async with self._lock:
            if self.mode == "baseline":
                tracking = self.baseline.inject_checkout_order(
                    items=req.items,
                    dest_lat=req.dest_lat,
                    dest_lng=req.dest_lng,
                )
            else:
                tracking = self.twin.inject_checkout_order(
                    items=req.items,
                    dest_lat=req.dest_lat,
                    dest_lng=req.dest_lng,
                )
            self.db.upsert_order(
                self.run_id,
                self.seed,
                {
                    "id": tracking["order_id"],
                    "zone_id": tracking["zone_id"],
                    "store_id": tracking["assigned_store_id"],
                    "rider_id": tracking["assigned_rider_id"],
                    "dest_lat": req.dest_lat,
                    "dest_lng": req.dest_lng,
                    "item_count": len(req.items),
                    "status": tracking["status"],
                    "eta_mins": tracking["total_eta_mins"],
                    "within_sla": True,
                    "created_sim_min": round(
                        self.baseline.env.now if self.mode == "baseline" else self.twin.env.now,
                        2,
                    ),
                },
            )
            payload = self.get_payload()
        await self.broadcast_payload(payload)
        return tracking

    def run_benchmark(self, seed: int) -> Dict[str, Any]:
        # Check SQLite cache first for fast retrieval on identical seed
        cached = self.db.get_latest_benchmark(seed)
        if cached is not None:
            swift_kpi = cached["swiftops_bench"]
            base_kpi = cached["baseline_bench"]
        else:
            bench_twin = SwiftOpsDigitalTwin(seed=seed)
            bench_base = ConventionalBaselineSim(seed=seed)
            # Run 60 simulated minutes head-to-head with GLOP + CP-SAT
            bench_twin.step(60.0)
            bench_base.step(60.0)
            swift_kpi = bench_twin.compute_kpis()
            base_kpi = bench_base.compute_kpis()

            bench_run_id = self.db.create_run(seed, "benchmark", 30.0)
            self.db.save_kpi_snapshot(bench_run_id, seed, "swiftops_bench", 60.0, swift_kpi)
            self.db.save_kpi_snapshot(bench_run_id, seed, "baseline_bench", 60.0, base_kpi)

        deadhead_reduction_pct = round(
            (
                (base_kpi["unpaid_deadhead_km_per_shift"] - swift_kpi["unpaid_deadhead_km_per_shift"])
                / max(0.1, base_kpi["unpaid_deadhead_km_per_shift"])
            )
            * 100.0,
            1,
        )

        return {
            "seed": seed,
            "living_wage_floor_inr": LIVING_WAGE_FLOOR_INR,
            "swiftops": swift_kpi,
            "baseline": base_kpi,
            "deadhead_reduction_pct": deadhead_reduction_pct,
        }


sim_manager = SimManager()


@asynccontextmanager
async def lifespan(_: FastAPI):
    stop_event = asyncio.Event()

    async def ticker():
        while not stop_event.is_set():
            if not sim_manager.is_running:
                await asyncio.sleep(0.2)
                continue
            await sim_manager.step_and_broadcast(0.4)
            await asyncio.sleep(0.4)

    task = asyncio.create_task(ticker())
    try:
        yield
    finally:
        stop_event.set()
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="SwiftOps AI Backend",
    description="SimPy Digital Twin + OR-Tools GLOP & CP-SAT Optimization Server",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "seed": sim_manager.seed,
        "sim_time_mins": round(sim_manager.twin.env.now, 2),
        "daily_orders_scheduled": len(sim_manager.twin.daily_schedule),
    }


@app.websocket("/ws/sim")
async def ws_sim(websocket: WebSocket) -> None:
    await websocket.accept()
    sim_manager._ws_clients.add(websocket)
    try:
        await websocket.send_json(sim_manager.get_payload())
        while True:
            # Keep connection alive and allow optional ping/control frames
            await websocket.receive_text()
    except WebSocketDisconnect:
        sim_manager._ws_clients.discard(websocket)
    except Exception:
        sim_manager._ws_clients.discard(websocket)


@app.post("/api/sim/control")
async def sim_control(req: SimControlRequest) -> Dict[str, Any]:
    return await sim_manager.control(req)


@app.post("/api/disruptions/{disruption_type}")
async def trigger_disruption(disruption_type: str) -> Dict[str, Any]:
    valid = {"rain_spike", "sku_stockout", "demand_surge", "rider_shortage"}
    if disruption_type not in valid:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid disruption_type '{disruption_type}'. Expected one of {sorted(valid)}",
        )
    return await sim_manager.trigger_disruption(disruption_type)


@app.post("/api/orders/checkout")
async def checkout_order(req: CheckoutOrderRequest) -> Dict[str, Any]:
    return await sim_manager.checkout_order(req)


@app.post("/api/ai/explain")
async def ai_explain(req: AiExplainRequest) -> Dict[str, Any]:
    payload = sim_manager.get_payload()
    return await asyncio.to_thread(
        grok_service.explain_state,
        payload,
        req.event_type,
        req.disruption_type,
    )


@app.post("/api/forecast/surge")
async def forecast_surge() -> Dict[str, Any]:
    """Simulate Next-Hour Surge and orchestrate invisible Z1–Z4 5 km virtual corridor sectors."""
    async with sim_manager._lock:
        if not sim_manager.twin.active_disruptions.get("demand_surge"):
            sim_manager.twin.trigger_disruption("demand_surge")
            sim_manager.baseline.trigger_disruption("demand_surge")
        rebalance_summary = await asyncio.to_thread(
            rebalance_virtual_zones,
            sim_manager.twin,
            True,
        )
        sim_manager.twin.step(0.6)
        sim_manager.baseline.step(0.6)
        payload = sim_manager.get_payload()

    hotspots = [
        {
            **hs,
            "forecast_orders_next_hr": hs["surge_orders_hr"],
            "intensity": round(min(0.98, 0.72 + (idx * 0.05)), 2),
        }
        for idx, hs in enumerate(CORRIDOR_HOTSPOTS)
    ]
    await sim_manager.broadcast_payload(payload)
    return {
        "status": "surge_simulated",
        "hotspots": hotspots,
        "sim_time_mins": payload["sim_time_mins"],
        "model_used": rebalance_summary["model_used"],
        "zone_rebalance": rebalance_summary,
        "riders": payload["riders"],
    }


@app.post("/api/zones/rebalance")
async def rebalance_zones(req: Optional[ZoneRebalanceRequest] = None) -> Dict[str, Any]:
    """Orchestrate 4 invisible 5 km sectors (Z1–Z4) via LiquidAI (liquid/d1.3-ultra)."""
    surge_triggered = req.surge_triggered if req is not None else True
    async with sim_manager._lock:
        summary = await asyncio.to_thread(
            rebalance_virtual_zones,
            sim_manager.twin,
            surge_triggered,
        )
        sim_manager.twin.step(0.4)
        payload = sim_manager.get_payload()

    await sim_manager.broadcast_payload(payload)
    return {
        **summary,
        "riders": payload["riders"],
        "sim_time_mins": payload["sim_time_mins"],
    }


@app.post("/api/route/optimize")
async def optimize_corridor_route(req: RouteOptimizeRequest) -> Dict[str, Any]:
    """Multi-Objective Constrained A* shortest-path optimization across NH-648."""
    async with sim_manager._lock:
        resolved_start = resolve_node_id(
            req.start_id or req.origin_store_id,
            default_id="yelahanka_new_town",
        )
        resolved_end = resolve_node_id(
            req.end_id,
            lat=req.dest_lat if req.end_id is None else None,
            lng=req.dest_lng if req.end_id is None else None,
            default_id="doddaballapur_town",
        )
        rain_active = bool(sim_manager.twin.active_disruptions.get("rain_spike"))

        astar_result = optimize_corridor_astar(
            start_id=resolved_start,
            end_id=resolved_end,
            rider_fatigue=req.rider_fatigue,
            require_welfare_resources=req.require_welfare_resources,
            rain_active=rain_active,
        )

        start_node = astar_result["start_node"]
        end_node = astar_result["end_node"]
        opt_path = astar_result["optimized_path"]
        greedy_path = astar_result["greedy_path"]
        matched_resources = astar_result["matched_resources"]

        route_km = opt_path["distance_km"]
        updated_eta_min = opt_path["updated_eta_min"]

        # Assign lowest-fatigue eligible rider near start hub
        eligible_riders = [
            r
            for r in sim_manager.twin.riders
            if r["status"] not in ("offline", "resting") and r["fatigue_score"] <= 0.75
        ]
        assigned_rider = (
            min(
                eligible_riders,
                key=lambda r: road_distance_km(
                    r["lat"], r["lng"], start_node["lat"], start_node["lng"]
                ),
            )
            if eligible_riders
            else sim_manager.twin.riders[0]
        )

        batch_size = 2 if rain_active else 3
        safe_speed = opt_path["safe_speed_kmh"]

        assigned_rider["status"] = "en_route"
        assigned_rider["batch_count"] = batch_size
        assigned_rider["target_lat"] = end_node["lat"]
        assigned_rider["target_lng"] = end_node["lng"]
        assigned_rider["speed_kmh"] = safe_speed

        sim_manager.twin._push_decision_log(
            {
                "id": f"ASTAR-{int(sim_manager.twin.env.now * 100)}-{assigned_rider['id']}",
                "sim_time_mins": round(sim_manager.twin.env.now, 2),
                "layer": "tactical",
                "solver_engine": "Constrained Multi-Objective A*",
                "solver_latency_ms": 0.4,
                "title": f"NH-648 A* Route ({start_node['short_name']} → {end_node['short_name']})",
                "chosen_plan": (
                    f"Explored {astar_result['visited_nodes_count']} states ({route_km} km, +{opt_path['pit_stop_buffer_min']}m welfare buffer) "
                    f"• ETA {updated_eta_min}m via {assigned_rider['id']}"
                ),
                "why_chosen": [
                    f"Welfare constraints: {len(matched_resources)} EV/Restroom/Pit-Stop pins verified along route",
                    f"Safe cruise cap ({safe_speed:.0f} km/h <= 28 km/h) vs Greedy {greedy_path['distance_km']} km @ {greedy_path['avg_speed_kmh']:.0f} km/h",
                ],
                "rejected_alternatives": [
                    {
                        "label": f"Unconstrained Greedy Shortest Path ({greedy_path['distance_km']} km)",
                        "reason": "Rejected: Skips EV charging, public restrooms & pit-stop checkpoints on >5 km leg",
                    }
                ],
            }
        )

        fatigue_protected = sum(
            1
            for r in sim_manager.twin.riders
            if r["fatigue_score"] <= 0.75 or r["status"] == "resting"
        )
        payload = sim_manager.get_payload()

    grok_res = await asyncio.to_thread(
        grok_service.explain_route_optimization,
        route_km,
        updated_eta_min,
        batch_size,
        start_node["name"],
        end_node["name"],
        matched_resources,
        fatigue_protected,
        astar_result["visited_nodes_count"],
        greedy_path["distance_km"],
        opt_path["pit_stop_buffer_min"],
    )
    await sim_manager.broadcast_payload(payload)

    return {
        "start_id": start_node["id"],
        "end_id": end_node["id"],
        "start_name": start_node["name"],
        "end_name": end_node["name"],
        "origin_store_id": start_node.get("store_id") or "Store A",
        "origin_lat": start_node["lat"],
        "origin_lng": start_node["lng"],
        "dest_lat": end_node["lat"],
        "dest_lng": end_node["lng"],
        "dest_label": end_node["name"],
        "route_distance_km": route_km,
        "exceeds_5km": astar_result["exceeds_5km"],
        "welfare_enforced": astar_result["welfare_enforced"],
        "visited_nodes_count": astar_result["visited_nodes_count"],
        "explored_edges": astar_result["explored_edges"],
        "greedy_path": greedy_path,
        "optimized_path": opt_path,
        "base_travel_min": opt_path["base_travel_min"],
        "pit_stop_buffer_min": opt_path["pit_stop_buffer_min"],
        "updated_eta_min": updated_eta_min,
        "matched_resources": matched_resources,
        "amenities": matched_resources,
        "batch_size": batch_size,
        "assigned_rider_id": assigned_rider["id"],
        "assigned_rider_name": assigned_rider["name"],
        "assigned_rider_fatigue_pct": round(assigned_rider["fatigue_score"] * 100, 1),
        "traversed_zones": astar_result.get("traversed_zones", []),
        "applied_zone_weights": astar_result.get("applied_zone_weights", {}),
        "ml_backend": astar_result.get("ml_backend", "ema_fallback (<5 trips)"),
        "model_used": grok_res.get("model_used", astar_result.get("model_used", llm_service.get_active_config()["model_used"])),
        "grok_explanation": grok_res,
    }


@app.post("/api/learning/record")
@app.post("/api/learning/record-outcome")
async def learning_record_outcome(req: RecordOutcomeRequest) -> Dict[str, Any]:
    """Record completed trip outcome into trip_history and re-fit Ridge/EMA in swiftops.db."""
    actual_eta = req.actual_eta_min if req.actual_eta_min is not None else req.actual_duration_min
    if actual_eta is None:
        raise HTTPException(status_code=422, detail="actual_eta_min or actual_duration_min is required")
    dwell = req.pitstop_dwell_min if req.pitstop_dwell_min is not None else req.actual_pitstop_dwell_min

    result = await asyncio.to_thread(
        record_trip_and_retrain,
        req.zone_ids,
        req.predicted_eta_min,
        actual_eta,
        dwell,
    )
    async with sim_manager._lock:
        sim_manager.twin._push_decision_log(
            {
                "id": f"ML-{int(sim_manager.twin.env.now * 100)}-{result['stats']['trips_learned']}",
                "sim_time_mins": round(sim_manager.twin.env.now, 2),
                "layer": "learning",
                "solver_engine": result["model_backend"],
                "solver_latency_ms": 1.2,
                "title": f"Closed-Loop ML Retrain ({', '.join(result['updated_zones'])})",
                "chosen_plan": (
                    f"Recorded trip into swiftops.db (residual {result['eta_error_min']:+.2f}m) • "
                    f"Model={result['model_backend']}, Trips={result['stats']['trips_learned']}"
                ),
                "why_chosen": [
                    f"Persisted trip_history + re-fitted {result['model_backend']} weights",
                    "Updated zone multipliers immediately active in A* routing and LiquidAI rebalance",
                ],
                "rejected_alternatives": [],
            }
        )
    return result


@app.get("/api/learning/stats")
async def learning_stats() -> Dict[str, Any]:
    """Return Trips Learned, Avg ETA Error, Learned Zone Multipliers, and recent trips."""
    return await asyncio.to_thread(get_ml_stats)


@app.post("/api/learning/reset")
async def learning_reset() -> Dict[str, Any]:
    """Clear trip_history and reset Z1–Z4 learned weights in swiftops.db."""
    stats = await asyncio.to_thread(reset_ml_memory)
    return {"status": "memory_reset", "stats": stats}


@app.get("/api/benchmark/{seed}")
async def get_benchmark(seed: int) -> Dict[str, Any]:
    if seed not in (42, 108):
        raise HTTPException(status_code=400, detail="Supported seeds are 42 and 108")
    return sim_manager.run_benchmark(seed)
