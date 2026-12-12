"""SQLite persistence layer (`swiftops.db`) for simulation runs, orders, riders, decision logs, and KPI snapshots."""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional


DEFAULT_DB_PATH = Path(__file__).resolve().parents[1] / "swiftops.db"


class Database:
    """Thread-safe SQLite repository managing all SwiftOps AI simulation records."""

    def __init__(self, db_path: Path = DEFAULT_DB_PATH) -> None:
        self.db_path = db_path
        self.init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def init_schema(self) -> None:
        """Create required SQLite tables if they do not exist."""
        with self._connect() as conn:
            conn.executescript(
                """
                PRAGMA journal_mode=WAL;

                CREATE TABLE IF NOT EXISTS simulation_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    seed INTEGER NOT NULL,
                    mode TEXT NOT NULL,
                    speed REAL NOT NULL DEFAULT 1.0,
                    status TEXT NOT NULL DEFAULT 'running',
                    sim_time_mins REAL NOT NULL DEFAULT 0.0,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS orders (
                    id TEXT PRIMARY KEY,
                    run_id INTEGER,
                    seed INTEGER NOT NULL,
                    zone_id TEXT NOT NULL,
                    store_id TEXT NOT NULL,
                    rider_id TEXT,
                    dest_lat REAL NOT NULL,
                    dest_lng REAL NOT NULL,
                    item_count INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    eta_mins REAL NOT NULL,
                    actual_delivery_mins REAL,
                    within_sla INTEGER DEFAULT 1,
                    disruption_tag TEXT,
                    created_sim_min REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS riders (
                    id TEXT NOT NULL,
                    run_id INTEGER NOT NULL,
                    name TEXT NOT NULL,
                    vehicle TEXT NOT NULL,
                    zone_id TEXT NOT NULL,
                    lat REAL NOT NULL,
                    lng REAL NOT NULL,
                    status TEXT NOT NULL,
                    fatigue_score REAL NOT NULL,
                    continuous_active_mins REAL NOT NULL,
                    gross_earnings REAL NOT NULL,
                    total_km REAL NOT NULL,
                    deadhead_km REAL NOT NULL,
                    net_hourly_wage REAL NOT NULL,
                    PRIMARY KEY (id, run_id)
                );

                CREATE TABLE IF NOT EXISTS decision_logs (
                    id TEXT PRIMARY KEY,
                    run_id INTEGER,
                    sim_time_mins REAL NOT NULL,
                    layer TEXT NOT NULL,
                    solver_engine TEXT NOT NULL,
                    solver_latency_ms REAL NOT NULL,
                    title TEXT NOT NULL,
                    chosen_plan TEXT NOT NULL,
                    rationale_json TEXT NOT NULL,
                    rejected_json TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS kpi_snapshots (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    run_id INTEGER,
                    seed INTEGER NOT NULL,
                    engine TEXT NOT NULL,
                    sim_time_mins REAL NOT NULL,
                    within_sla_pct REAL NOT NULL,
                    avg_delivery_min REAL NOT NULL,
                    p95_delivery_min REAL NOT NULL,
                    cost_per_order_inr REAL NOT NULL,
                    picker_wait_sec REAL NOT NULL,
                    eta_error_min REAL NOT NULL,
                    pct_above_living_wage REAL NOT NULL,
                    pit_stop_compliance_pct REAL NOT NULL,
                    unpaid_deadhead_km REAL NOT NULL,
                    unsafe_speeding_events INTEGER NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS learned_corridor_weights (
                    zone_id TEXT PRIMARY KEY,
                    sector_name TEXT NOT NULL,
                    congestion_multiplier REAL NOT NULL DEFAULT 1.0,
                    learned_pitstop_dwell_min REAL NOT NULL DEFAULT 2.0,
                    total_trips_learned INTEGER NOT NULL DEFAULT 0,
                    mean_eta_error_min REAL NOT NULL DEFAULT 0.0,
                    baseline_eta_error_min REAL NOT NULL DEFAULT 0.0,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS trip_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    zone_id TEXT NOT NULL,
                    predicted_eta_min REAL NOT NULL,
                    actual_eta_min REAL NOT NULL,
                    pitstop_dwell_min REAL NOT NULL DEFAULT 2.0,
                    eta_error_min REAL NOT NULL DEFAULT 0.0,
                    observed_multiplier REAL NOT NULL DEFAULT 1.0,
                    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
                """
            )
            default_sectors = [
                ("Z1", "Yelahanka South (0–5 km)"),
                ("Z2", "Avalahalli / Singanayakanahalli (5–10 km)"),
                ("Z3", "Rajanukunte / Madure South (10–15 km)"),
                ("Z4", "Madure North / Doddaballapur (15–20+ km)"),
            ]
            for zone_id, sector_name in default_sectors:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO learned_corridor_weights (
                        zone_id, sector_name, congestion_multiplier, learned_pitstop_dwell_min,
                        total_trips_learned, mean_eta_error_min, baseline_eta_error_min
                    ) VALUES (?, ?, 1.0, 2.0, 0, 0.0, 0.0)
                    """,
                    (zone_id, sector_name),
                )

    def create_run(self, seed: int, mode: str, speed: float) -> int:
        with self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO simulation_runs (seed, mode, speed, status, sim_time_mins) VALUES (?, ?, ?, 'running', 0.0)",
                (seed, mode, speed),
            )
            return int(cur.lastrowid)

    def upsert_order(self, run_id: int, seed: int, order: Dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO orders (
                    id, run_id, seed, zone_id, store_id, rider_id, dest_lat, dest_lng,
                    item_count, status, eta_mins, actual_delivery_mins, within_sla,
                    disruption_tag, created_sim_min
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    store_id=excluded.store_id,
                    rider_id=excluded.rider_id,
                    status=excluded.status,
                    eta_mins=excluded.eta_mins,
                    actual_delivery_mins=excluded.actual_delivery_mins,
                    within_sla=excluded.within_sla,
                    disruption_tag=excluded.disruption_tag
                """,
                (
                    order["id"],
                    run_id,
                    seed,
                    order["zone_id"],
                    order["store_id"],
                    order.get("rider_id"),
                    order["dest_lat"],
                    order["dest_lng"],
                    order["item_count"],
                    order["status"],
                    order["eta_mins"],
                    order.get("actual_delivery_mins"),
                    1 if order.get("within_sla", True) else 0,
                    order.get("disruption_tag"),
                    order["created_sim_min"],
                ),
            )

    def upsert_riders(self, run_id: int, riders: List[Dict[str, Any]]) -> None:
        with self._connect() as conn:
            conn.executemany(
                """
                INSERT INTO riders (
                    id, run_id, name, vehicle, zone_id, lat, lng, status,
                    fatigue_score, continuous_active_mins, gross_earnings,
                    total_km, deadhead_km, net_hourly_wage
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id, run_id) DO UPDATE SET
                    zone_id=excluded.zone_id,
                    lat=excluded.lat,
                    lng=excluded.lng,
                    status=excluded.status,
                    fatigue_score=excluded.fatigue_score,
                    continuous_active_mins=excluded.continuous_active_mins,
                    gross_earnings=excluded.gross_earnings,
                    total_km=excluded.total_km,
                    deadhead_km=excluded.deadhead_km,
                    net_hourly_wage=excluded.net_hourly_wage
                """,
                [
                    (
                        r["id"],
                        run_id,
                        r["name"],
                        r["vehicle"],
                        r["zone_id"],
                        r["lat"],
                        r["lng"],
                        r["status"],
                        r["fatigue_score"],
                        r["continuous_active_mins"],
                        r["gross_earnings"],
                        r["total_km"],
                        r["deadhead_km"],
                        r["net_hourly_wage"],
                    )
                    for r in riders
                ],
            )

    def insert_decision_log(self, run_id: int, log: Dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO decision_logs (
                    id, run_id, sim_time_mins, layer, solver_engine,
                    solver_latency_ms, title, chosen_plan, rationale_json, rejected_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    log["id"],
                    run_id,
                    log["sim_time_mins"],
                    log["layer"],
                    log["solver_engine"],
                    log["solver_latency_ms"],
                    log["title"],
                    log["chosen_plan"],
                    json.dumps(log.get("why_chosen", [])),
                    json.dumps(log.get("rejected_alternatives", [])),
                ),
            )

    def save_kpi_snapshot(
        self,
        run_id: int,
        seed: int,
        engine: str,
        sim_time_mins: float,
        kpis: Dict[str, Any],
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO kpi_snapshots (
                    run_id, seed, engine, sim_time_mins, within_sla_pct,
                    avg_delivery_min, p95_delivery_min, cost_per_order_inr,
                    picker_wait_sec, eta_error_min, pct_above_living_wage,
                    pit_stop_compliance_pct, unpaid_deadhead_km,
                    unsafe_speeding_events, payload_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run_id,
                    seed,
                    engine,
                    sim_time_mins,
                    kpis["within_sla_pct"],
                    kpis["avg_delivery_min"],
                    kpis["p95_delivery_min"],
                    kpis["cost_per_order_inr"],
                    kpis["picker_wait_sec"],
                    kpis["eta_error_min"],
                    kpis["pct_above_living_wage"],
                    kpis["pit_stop_compliance_pct"],
                    kpis["unpaid_deadhead_km_per_shift"],
                    kpis["unsafe_speeding_events"],
                    json.dumps(kpis),
                ),
            )

    def get_latest_benchmark(self, seed: int) -> Optional[Dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT engine, payload_json FROM kpi_snapshots
                WHERE seed = ? AND engine IN ('swiftops_bench', 'baseline_bench')
                ORDER BY id DESC LIMIT 4
                """,
                (seed,),
            ).fetchall()
            if not rows:
                return None
            out: Dict[str, Any] = {}
            for r in rows:
                if r["engine"] not in out:
                    out[r["engine"]] = json.loads(r["payload_json"])
            if "swiftops_bench" in out and "baseline_bench" in out:
                return out
            return None

    def get_learned_corridor_weights(self) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT zone_id, sector_name, congestion_multiplier, learned_pitstop_dwell_min,
                       total_trips_learned, mean_eta_error_min, baseline_eta_error_min, updated_at
                FROM learned_corridor_weights
                ORDER BY zone_id ASC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def update_learned_corridor_weight(
        self,
        zone_id: str,
        congestion_multiplier: float,
        learned_pitstop_dwell_min: float,
        total_trips_learned: int,
        mean_eta_error_min: float,
        baseline_eta_error_min: float,
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE learned_corridor_weights
                SET congestion_multiplier = ?,
                    learned_pitstop_dwell_min = ?,
                    total_trips_learned = ?,
                    mean_eta_error_min = ?,
                    baseline_eta_error_min = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE zone_id = ?
                """,
                (
                    congestion_multiplier,
                    learned_pitstop_dwell_min,
                    total_trips_learned,
                    mean_eta_error_min,
                    baseline_eta_error_min,
                    zone_id,
                ),
            )

    def reset_learned_corridor_weights(self) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE learned_corridor_weights
                SET congestion_multiplier = 1.0,
                    learned_pitstop_dwell_min = 2.0,
                    total_trips_learned = 0,
                    mean_eta_error_min = 0.0,
                    baseline_eta_error_min = 0.0,
                    updated_at = CURRENT_TIMESTAMP
                """
            )
            conn.execute("DELETE FROM trip_history")
        return self.get_learned_corridor_weights()

    def insert_trip_history(
        self,
        zone_id: str,
        predicted_eta_min: float,
        actual_eta_min: float,
        pitstop_dwell_min: float,
        eta_error_min: float,
        observed_multiplier: float,
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO trip_history (
                    zone_id, predicted_eta_min, actual_eta_min, pitstop_dwell_min,
                    eta_error_min, observed_multiplier
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    zone_id,
                    predicted_eta_min,
                    actual_eta_min,
                    pitstop_dwell_min,
                    eta_error_min,
                    observed_multiplier,
                ),
            )

    def get_trip_history(self, limit: int = 250) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, zone_id, predicted_eta_min, actual_eta_min, pitstop_dwell_min,
                       eta_error_min, observed_multiplier, timestamp
                FROM trip_history
                ORDER BY id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]
