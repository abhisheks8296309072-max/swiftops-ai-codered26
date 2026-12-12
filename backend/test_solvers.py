"""Verification test suite for GLOP LP + CP-SAT solvers, SimPy twin, and SQLite on seed=42."""

from __future__ import annotations

import sqlite3
import time

from app.config import CONTINUOUS_ACTIVE_MAX_MINS, FATIGUE_HARD_CAP
from app.db import Database
from app.opt.forecaster import H3DemandForecaster
from app.opt.strategic_lp import StrategicLPOptimizer
from app.opt.tactical_cpsat import TacticalCPSATSolver
from app.sim.baseline import ConventionalBaselineSim
from app.sim.twin import SwiftOpsDigitalTwin


def test_glop_and_cpsat_under_2s() -> None:
    t_start = time.perf_counter()

    twin = SwiftOpsDigitalTwin(seed=42)
    assert len(twin.daily_schedule) >= 2400, f"Expected >=2400 orders, got {len(twin.daily_schedule)}"
    assert len(twin.riders) == 35
    assert len(twin.stores) == 4
    assert len(twin.micro_hubs) == 2
    assert len(twin.pit_stops) == 3

    # Force two active riders over fatigue_score > 0.75 and continuous_active_mins >= 150
    twin.riders[2]["status"] = "idle"
    twin.riders[2]["fatigue_score"] = 0.79
    twin.riders[3]["status"] = "idle"
    twin.riders[3]["continuous_active_mins"] = 155.0

    forecaster = H3DemandForecaster(seed=42)
    forecast = forecaster.forecast(sim_time_mins=10.0, active_disruptions=twin.active_disruptions)

    # 1. Strategic GLOP LP solve
    t_glop = time.perf_counter()
    lp = StrategicLPOptimizer()
    lp_res = lp.solve(
        sim_time_mins=10.0,
        riders=twin.riders,
        zone_required_riders=forecast["zone_required_riders"],
        zone_order_forecast=forecast["zone_order_forecast"],
    )
    glop_elapsed = time.perf_counter() - t_glop
    assert glop_elapsed < 2.0, f"GLOP took too long: {glop_elapsed:.3f}s"
    assert lp_res["solver_status"] in ("OPTIMAL", "FEASIBLE")
    pit_rider_ids = {p["rider_id"] for p in lp_res["pit_stop_assignments"]}
    assert "R-03" in pit_rider_ids and "R-04" in pit_rider_ids, "Fatigued riders must route to Pit-Stops"
    assert len(lp_res["zone_shadow_prices"]) == 4

    # 2. Tactical CP-SAT solve
    t_cp = time.perf_counter()
    cp = TacticalCPSATSolver()
    sample_orders = [
        {
            "id": f"TEST-ORD-{i}",
            "zone_id": z,
            "dest_lat": 13.10 + i * 0.05,
            "dest_lng": 77.58 - i * 0.01,
            "rider_id": None,
        }
        for i, z in enumerate(["Zone A", "Zone B", "Zone C", "Zone D"])
    ]
    cp_res = cp.solve_dispatch(
        sim_time_mins=10.0,
        pending_orders=sample_orders,
        riders=twin.riders,
        stores=twin.stores,
        micro_hubs=twin.micro_hubs,
        active_disruptions=twin.active_disruptions,
    )
    cp_elapsed = time.perf_counter() - t_cp
    assert cp_elapsed < 2.0, f"CP-SAT took too long: {cp_elapsed:.3f}s"
    assert len(cp_res["assignments"]) == 4
    assigned_riders = {a["rider_id"] for a in cp_res["assignments"]}
    # Hard fatigue masking check
    assert "R-03" not in assigned_riders, "Rider > 0.75 fatigue must be hard-masked!"
    assert "R-04" not in assigned_riders, "Rider >= 150m continuous active must be hard-masked!"
    assert cp_res["decision_log"] is not None
    assert cp_res["decision_log"]["solver_latency_ms"] >= 0

    # 3. Advance SimPy twin + baseline for 15 simulated mins on seed=42
    twin.step(15.0)
    baseline = ConventionalBaselineSim(seed=42)
    baseline.step(15.0)
    swift_kpis = twin.compute_kpis()
    base_kpis = baseline.compute_kpis()
    assert "sla_breaches" in swift_kpis and "sla_breaches" in base_kpis
    assert "batched_orders_pct" in swift_kpis and "fatigue_protected_riders" in swift_kpis
    assert "sku_inventory" in twin.stores[0]

    # 4. Verify SQLite persistence
    db = Database()
    run_id = db.create_run(42, "test", 1.0)
    db.upsert_riders(run_id, twin.riders)
    db.insert_decision_log(run_id, cp_res["decision_log"])
    db.save_kpi_snapshot(run_id, 42, "swiftops_test", twin.env.now, swift_kpis)

    with sqlite3.connect(str(db.db_path)) as conn:
        tables = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
    for required in ("simulation_runs", "orders", "riders", "decision_logs", "kpi_snapshots"):
        assert required in tables, f"Missing SQLite table {required}"

    total_elapsed = time.perf_counter() - t_start
    assert total_elapsed < 2.0, f"Combined test exceeded 2s budget: {total_elapsed:.3f}s"

    print(
        f"PASS: seed=42 daily_orders={len(twin.daily_schedule)} | "
        f"GLOP={glop_elapsed*1000:.1f}ms | CP-SAT={cp_elapsed*1000:.1f}ms | "
        f"Total={total_elapsed*1000:.1f}ms | "
        f"SwiftOps SLA={swift_kpis['within_sla_pct']}% vs Baseline={base_kpis['within_sla_pct']}%"
    )


if __name__ == "__main__":
    test_glop_and_cpsat_under_2s()
