"""Closed-loop online EMA parameter learning engine backed by SQLite (`swiftops.db`)."""

from __future__ import annotations

import threading
from typing import Any, Dict, List, Optional

from app.database import db


EMA_ALPHA = 0.2
_LOCK = threading.Lock()


def get_learned_weights_map() -> Dict[str, Dict[str, Any]]:
    """Return Z1–Z4 learned corridor weights keyed by zone_id."""
    with _LOCK:
        rows = db.get_learned_corridor_weights()
    return {row["zone_id"]: row for row in rows}


def get_learning_stats() -> Dict[str, Any]:
    """Return aggregate trips learned, ETA error reduction, and per-zone multipliers."""
    with _LOCK:
        rows = db.get_learned_corridor_weights()

    if not rows:
        return {
            "alpha": EMA_ALPHA,
            "total_trips_learned": 0,
            "mean_eta_error_min": 0.0,
            "eta_error_reduction_min": 0.0,
            "zones": [],
        }

    total_trips = max((int(r["total_trips_learned"]) for r in rows), default=0)
    active_rows = [r for r in rows if int(r["total_trips_learned"]) > 0]
    if active_rows:
        mean_abs_err = sum(abs(float(r["mean_eta_error_min"])) for r in active_rows) / len(active_rows)
        baseline_abs_err = sum(
            abs(float(r["baseline_eta_error_min"])) for r in active_rows
        ) / len(active_rows)
        # Error reduction improves smoothly as EMA converges toward observed travel residuals
        error_reduction = max(0.0, round(baseline_abs_err - mean_abs_err, 2))
        signed_mean_err = round(
            sum(float(r["mean_eta_error_min"]) for r in active_rows) / len(active_rows), 2
        )
    else:
        signed_mean_err = 0.0
        error_reduction = 0.0

    return {
        "alpha": EMA_ALPHA,
        "total_trips_learned": total_trips,
        "mean_eta_error_min": signed_mean_err,
        "eta_error_reduction_min": error_reduction,
        "zones": [
            {
                "zone_id": r["zone_id"],
                "sector_name": r["sector_name"],
                "congestion_multiplier": round(float(r["congestion_multiplier"]), 3),
                "learned_pitstop_dwell_min": round(float(r["learned_pitstop_dwell_min"]), 2),
                "total_trips_learned": int(r["total_trips_learned"]),
                "mean_eta_error_min": round(float(r["mean_eta_error_min"]), 2),
            }
            for r in rows
        ],
    }


def record_route_outcome(
    zone_ids: List[str],
    predicted_eta_min: float,
    actual_duration_min: float,
    actual_pitstop_dwell_min: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Update affected zones' congestion_multiplier and learned_pitstop_dwell_min via EMA (alpha = 0.2)
    based on `eta_error = actual_duration_min - predicted_eta_min`, persisted to `swiftops.db`.
    """
    eta_error = round(float(actual_duration_min) - float(predicted_eta_min), 3)
    target_zones = [z for z in dict.fromkeys(zone_ids) if z in ("Z1", "Z2", "Z3", "Z4")]
    if not target_zones:
        target_zones = ["Z1", "Z2", "Z3", "Z4"]

    with _LOCK:
        rows_by_id = {r["zone_id"]: r for r in db.get_learned_corridor_weights()}
        ratio = float(actual_duration_min) / max(1.0, float(predicted_eta_min))

        for zid in target_zones:
            row = rows_by_id.get(zid)
            if row is None:
                continue

            old_mult = float(row["congestion_multiplier"])
            old_dwell = float(row["learned_pitstop_dwell_min"])
            old_trips = int(row["total_trips_learned"])
            old_err = float(row["mean_eta_error_min"])
            old_baseline_err = float(row["baseline_eta_error_min"])

            # Observed multiplier target clamped to sensible NH-648 operating range [0.78, 1.65]
            observed_mult = max(0.78, min(1.65, old_mult * ratio))
            new_mult = round((1.0 - EMA_ALPHA) * old_mult + EMA_ALPHA * observed_mult, 4)

            if actual_pitstop_dwell_min is not None:
                observed_dwell = max(1.0, min(5.0, float(actual_pitstop_dwell_min)))
            else:
                observed_dwell = max(1.0, min(5.0, old_dwell + eta_error * 0.18))
            new_dwell = round((1.0 - EMA_ALPHA) * old_dwell + EMA_ALPHA * observed_dwell, 3)

            new_trips = old_trips + 1
            if old_trips == 0:
                new_mean_err = round(eta_error, 3)
                new_baseline_err = round(max(abs(eta_error), 0.15), 3)
            else:
                new_mean_err = round((1.0 - EMA_ALPHA) * old_err + EMA_ALPHA * eta_error, 3)
                new_baseline_err = max(old_baseline_err, abs(eta_error) if old_trips == 1 else old_baseline_err)

            db.update_learned_corridor_weight(
                zone_id=zid,
                congestion_multiplier=new_mult,
                learned_pitstop_dwell_min=new_dwell,
                total_trips_learned=new_trips,
                mean_eta_error_min=new_mean_err,
                baseline_eta_error_min=new_baseline_err,
            )

    stats = get_learning_stats()
    return {
        "status": "outcome_learned",
        "eta_error_min": round(eta_error, 2),
        "updated_zones": target_zones,
        "stats": stats,
    }


def reset_learned_weights() -> Dict[str, Any]:
    """Reset all Z1–Z4 corridor weights in `swiftops.db` back to initial baseline defaults."""
    with _LOCK:
        db.reset_learned_corridor_weights()
    return get_learning_stats()
