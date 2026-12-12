"""Real closed-loop ML predictor (scikit-learn Ridge + EMA <5 trips fallback) backed by swiftops.db."""

from __future__ import annotations

import threading
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

try:
    from sklearn.linear_model import Ridge
except ImportError:  # pragma: no cover
    Ridge = None  # type: ignore[assignment]

from app.database import db


EMA_ALPHA = 0.2
ZONE_IDS = ("Z1", "Z2", "Z3", "Z4")
_LOCK = threading.Lock()


def _encode_features(
    zone_id: str,
    recency_01: float,
    predicted_eta_min: float,
) -> List[float]:
    one_hot = [1.0 if zone_id == zid else 0.0 for zid in ZONE_IDS]
    return one_hot + [recency_01, min(3.0, float(predicted_eta_min) / 30.0)]


def _fit_ridge_predictions(
    trips: List[Dict[str, Any]],
    fallback_rows: Dict[str, Dict[str, Any]],
) -> Tuple[Dict[str, Tuple[float, float]], str]:
    """Fit scikit-learn Ridge on trip_history (>=5 rows); fall back to EMA when <5 trips."""
    # Reverse chronological list into chronological order
    chrono = list(reversed(trips))
    n = len(chrono)

    if Ridge is None or n < 5:
        preds = {
            zid: (
                float(fallback_rows.get(zid, {}).get("congestion_multiplier", 1.0)),
                float(fallback_rows.get(zid, {}).get("learned_pitstop_dwell_min", 2.0)),
            )
            for zid in ZONE_IDS
        }
        return preds, "ema_fallback (<5 trips)"

    x_rows: List[List[float]] = []
    y_mult: List[float] = []
    y_dwell: List[float] = []
    zone_counts: Dict[str, int] = {zid: 0 for zid in ZONE_IDS}

    for idx, row in enumerate(chrono):
        zid = str(row["zone_id"])
        if zid not in zone_counts:
            continue
        zone_counts[zid] += 1
        recency = (idx + 1) / max(1, n)
        x_rows.append(_encode_features(zid, recency, float(row["predicted_eta_min"])))
        y_mult.append(float(row["observed_multiplier"]))
        y_dwell.append(float(row["pitstop_dwell_min"]))

    if len(x_rows) < 5:
        preds = {
            zid: (
                float(fallback_rows.get(zid, {}).get("congestion_multiplier", 1.0)),
                float(fallback_rows.get(zid, {}).get("learned_pitstop_dwell_min", 2.0)),
            )
            for zid in ZONE_IDS
        }
        return preds, "ema_fallback (<5 trips)"

    x_mat = np.array(x_rows, dtype=float)
    mult_model = Ridge(alpha=1.0)
    dwell_model = Ridge(alpha=1.0)
    mult_model.fit(x_mat, np.array(y_mult, dtype=float))
    dwell_model.fit(x_mat, np.array(y_dwell, dtype=float))

    preds: Dict[str, Tuple[float, float]] = {}
    for zid in ZONE_IDS:
        if zone_counts[zid] == 0:
            preds[zid] = (1.0, 2.0)
            continue
        feat = np.array([_encode_features(zid, 1.0, 30.0)], dtype=float)
        pred_mult = float(mult_model.predict(feat)[0])
        pred_dwell = float(dwell_model.predict(feat)[0])
        preds[zid] = (
            round(max(0.78, min(1.65, pred_mult)), 4),
            round(max(1.0, min(5.0, pred_dwell)), 3),
        )

    return preds, "sklearn.Ridge"


def predict_zone_multipliers() -> Dict[str, Dict[str, Any]]:
    """Return learned congestion_multiplier and pitstop_dwell_min per zone (Z1–Z4)."""
    with _LOCK:
        rows = db.get_learned_corridor_weights()
        trips = db.get_trip_history(limit=250)

    by_id = {r["zone_id"]: r for r in rows}
    preds, backend = _fit_ridge_predictions(trips, by_id)

    result: Dict[str, Dict[str, Any]] = {}
    for zid in ZONE_IDS:
        row = by_id.get(zid, {})
        mult, dwell = preds[zid]
        result[zid] = {
            "zone_id": zid,
            "sector_name": row.get("sector_name", zid),
            "congestion_multiplier": mult,
            "learned_pitstop_dwell_min": dwell,
            "total_trips_learned": int(row.get("total_trips_learned", 0)),
            "mean_eta_error_min": float(row.get("mean_eta_error_min", 0.0)),
            "model_backend": backend,
        }
    return result


def get_recent_trip_outcomes(limit: int = 5) -> List[Dict[str, Any]]:
    """Return top `limit` most recent completed trip outcomes from `trip_history`."""
    with _LOCK:
        rows = db.get_trip_history(limit=limit)
    return [
        {
            "id": int(r["id"]),
            "zone_id": str(r["zone_id"]),
            "predicted_eta_min": round(float(r["predicted_eta_min"]), 2),
            "actual_eta_min": round(float(r["actual_eta_min"]), 2),
            "pitstop_dwell_min": round(float(r["pitstop_dwell_min"]), 2),
            "eta_error_min": round(float(r["eta_error_min"]), 2),
            "observed_multiplier": round(float(r["observed_multiplier"]), 3),
            "timestamp": str(r["timestamp"]),
        }
        for r in rows
    ]


def get_ml_stats() -> Dict[str, Any]:
    """Return Trips Learned, Avg ETA Error (min), Learned Zone Multipliers, and recent trips."""
    with _LOCK:
        rows = db.get_learned_corridor_weights()
        trips = db.get_trip_history(limit=250)

    by_id = {r["zone_id"]: r for r in rows}
    preds, backend = _fit_ridge_predictions(trips, by_id)

    trips_learned = len(trips)
    if trips:
        avg_abs_error = round(
            sum(abs(float(t["eta_error_min"])) for t in trips) / len(trips), 2
        )
        first_abs = abs(float(trips[-1]["eta_error_min"]))
        latest_abs = abs(float(trips[0]["eta_error_min"]))
        error_reduction = max(0.0, round(first_abs - latest_abs, 2))
    else:
        avg_abs_error = 0.0
        error_reduction = 0.0

    zones_out = []
    for zid in ZONE_IDS:
        row = by_id.get(zid, {})
        mult, dwell = preds[zid]
        z_trips = [t for t in trips if t["zone_id"] == zid]
        z_err = (
            round(sum(float(t["eta_error_min"]) for t in z_trips) / len(z_trips), 2)
            if z_trips
            else 0.0
        )
        zones_out.append(
            {
                "zone_id": zid,
                "sector_name": row.get("sector_name", zid),
                "congestion_multiplier": round(mult, 3),
                "learned_pitstop_dwell_min": round(dwell, 2),
                "total_trips_learned": len(z_trips),
                "mean_eta_error_min": z_err,
            }
        )

    recent_trips = [
        {
            "id": int(r["id"]),
            "zone_id": str(r["zone_id"]),
            "predicted_eta_min": round(float(r["predicted_eta_min"]), 2),
            "actual_eta_min": round(float(r["actual_eta_min"]), 2),
            "pitstop_dwell_min": round(float(r["pitstop_dwell_min"]), 2),
            "eta_error_min": round(float(r["eta_error_min"]), 2),
            "timestamp": str(r["timestamp"]),
        }
        for r in trips[:5]
    ]

    return {
        "model_backend": backend,
        "alpha": EMA_ALPHA,
        "trips_learned": trips_learned,
        "total_trips_learned": trips_learned,
        "avg_eta_error_min": avg_abs_error,
        "mean_eta_error_min": avg_abs_error,
        "eta_error_reduction_min": error_reduction,
        "zones": zones_out,
        "recent_trips": recent_trips,
    }


def record_trip_and_retrain(
    zone_ids: List[str],
    predicted_eta_min: float,
    actual_eta_min: float,
    pitstop_dwell_min: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Insert trip outcome(s) into `trip_history`, update EMA weights, and re-fit sklearn Ridge
    automatically once >=5 trips exist in `swiftops.db`.
    """
    eta_error = round(float(actual_eta_min) - float(predicted_eta_min), 3)
    target_zones = [z for z in dict.fromkeys(zone_ids) if z in ZONE_IDS]
    if not target_zones:
        target_zones = list(ZONE_IDS)

    with _LOCK:
        rows_by_id = {r["zone_id"]: r for r in db.get_learned_corridor_weights()}
        ratio = float(actual_eta_min) / max(1.0, float(predicted_eta_min))

        for zid in target_zones:
            row = rows_by_id.get(zid)
            if row is None:
                continue

            old_mult = float(row["congestion_multiplier"])
            old_dwell = float(row["learned_pitstop_dwell_min"])
            old_trips = int(row["total_trips_learned"])
            old_err = float(row["mean_eta_error_min"])
            old_baseline_err = float(row["baseline_eta_error_min"])

            observed_mult = round(max(0.78, min(1.65, old_mult * ratio)), 4)
            ema_mult = round((1.0 - EMA_ALPHA) * old_mult + EMA_ALPHA * observed_mult, 4)

            if pitstop_dwell_min is not None:
                observed_dwell = round(max(1.0, min(5.0, float(pitstop_dwell_min))), 3)
            else:
                observed_dwell = round(max(1.0, min(5.0, old_dwell + eta_error * 0.18)), 3)
            ema_dwell = round((1.0 - EMA_ALPHA) * old_dwell + EMA_ALPHA * observed_dwell, 3)

            db.insert_trip_history(
                zone_id=zid,
                predicted_eta_min=round(float(predicted_eta_min), 2),
                actual_eta_min=round(float(actual_eta_min), 2),
                pitstop_dwell_min=observed_dwell,
                eta_error_min=eta_error,
                observed_multiplier=observed_mult,
            )

            new_trips = old_trips + 1
            new_mean_err = (
                round(eta_error, 3)
                if old_trips == 0
                else round((1.0 - EMA_ALPHA) * old_err + EMA_ALPHA * eta_error, 3)
            )
            new_baseline = round(max(old_baseline_err, abs(eta_error)), 3) if old_trips == 0 else old_baseline_err

            db.update_learned_corridor_weight(
                zone_id=zid,
                congestion_multiplier=ema_mult,
                learned_pitstop_dwell_min=ema_dwell,
                total_trips_learned=new_trips,
                mean_eta_error_min=new_mean_err,
                baseline_eta_error_min=new_baseline,
            )

        # If >=5 trips exist, re-fit Ridge and sync predicted multipliers into learned_corridor_weights
        all_trips = db.get_trip_history(limit=250)
        refreshed_rows = {r["zone_id"]: r for r in db.get_learned_corridor_weights()}
        preds, backend = _fit_ridge_predictions(all_trips, refreshed_rows)
        if backend == "sklearn.Ridge":
            for zid in ZONE_IDS:
                row = refreshed_rows.get(zid)
                if row is None:
                    continue
                pred_mult, pred_dwell = preds[zid]
                db.update_learned_corridor_weight(
                    zone_id=zid,
                    congestion_multiplier=pred_mult,
                    learned_pitstop_dwell_min=pred_dwell,
                    total_trips_learned=int(row["total_trips_learned"]),
                    mean_eta_error_min=float(row["mean_eta_error_min"]),
                    baseline_eta_error_min=float(row["baseline_eta_error_min"]),
                )

    stats = get_ml_stats()
    return {
        "status": "trip_recorded_and_retrained",
        "model_backend": stats["model_backend"],
        "eta_error_min": round(eta_error, 2),
        "updated_zones": target_zones,
        "stats": stats,
    }


def reset_ml_memory() -> Dict[str, Any]:
    """Clear `trip_history` and reset Z1–Z4 corridor weights in `swiftops.db`."""
    with _LOCK:
        db.reset_learned_corridor_weights()
    return get_ml_stats()
