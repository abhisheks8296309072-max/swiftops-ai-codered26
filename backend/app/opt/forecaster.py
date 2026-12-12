"""Statistical rolling H3 zone demand forecaster for SwiftOps AI."""

from __future__ import annotations

from collections import deque
from typing import Deque, Dict, List

import numpy as np

from app.config import HEX_ZONES, ZONES


class H3DemandForecaster:
    """EWMA + diurnal/disruption rolling demand forecaster over Bengaluru H3 hexagons."""

    def __init__(self, seed: int = 42, window_size: int = 12) -> None:
        self.seed = seed
        self.window_size = window_size
        self._history: Dict[str, Deque[float]] = {}
        self.reset(seed)

    def reset(self, seed: int) -> None:
        self.seed = seed
        self._history.clear()
        monsoon_boost = 1.25 if seed == 108 else 1.0
        for h in HEX_ZONES:
            base_rate = h["base_pressure"] * 12.0 * monsoon_boost
            self._history[h["id"]] = deque([base_rate] * 4, maxlen=self.window_size)

    def observe(self, hex_id: str, observed_orders_5m: float) -> None:
        if hex_id not in self._history:
            self._history[hex_id] = deque(maxlen=self.window_size)
        self._history[hex_id].append(float(observed_orders_5m))

    def forecast(
        self,
        sim_time_mins: float,
        active_disruptions: Dict[str, bool],
    ) -> Dict[str, object]:
        """Return per-H3-hex pressure/forecast and zone-level 5-min demand predictions."""
        hour_of_day = (18.25 + sim_time_mins / 60.0) % 24.0
        # Evening quick-commerce peak multiplier (18:00 - 21:30)
        diurnal_factor = 1.15 if 18.0 <= hour_of_day <= 21.5 else 0.92

        rain_zone_c = bool(active_disruptions.get("rain_spike", False))
        surge_zone_b = bool(active_disruptions.get("demand_surge", False))

        hex_outputs: List[Dict[str, object]] = []
        zone_totals: Dict[str, float] = {z: 0.0 for z in ZONES}

        for h in HEX_ZONES:
            hid = h["id"]
            zid = h["zone_id"]
            series = np.array(self._history.get(hid, [h["base_pressure"] * 10.0]), dtype=float)

            # Exponentially weighted moving average (recent windows weighted higher)
            weights = np.exp(np.linspace(-0.8, 0.0, len(series)))
            weights /= weights.sum()
            ewma = float(np.dot(series, weights))

            multiplier = diurnal_factor
            if surge_zone_b and zid == "Zone B":
                multiplier *= 2.5
            if rain_zone_c and zid == "Zone C":
                multiplier *= 1.18
            if self.seed == 108 and zid in ("Zone B", "Zone C"):
                multiplier *= 1.22

            predicted_orders = max(1.0, ewma * multiplier)
            pressure = min(0.99, max(0.22, predicted_orders / 20.0))

            zone_totals[zid] += predicted_orders
            hex_outputs.append(
                {
                    "id": hid,
                    "zone_id": zid,
                    "h3_index": h["h3_index"],
                    "lat": h["lat"],
                    "lng": h["lng"],
                    "demand_pressure": round(pressure, 3),
                    "forecast_orders_5m": round(predicted_orders, 2),
                    "rain_affected": rain_zone_c and zid == "Zone C",
                }
            )

        # Convert 5-min order forecast into required active riders per zone (avg ~1.8 orders / 5-min / rider)
        zone_required_riders = {
            z: max(3, int(np.ceil(zone_totals[z] / 3.2))) for z in ZONES
        }

        return {
            "hex_forecasts": hex_outputs,
            "zone_order_forecast": {z: round(v, 2) for z, v in zone_totals.items()},
            "zone_required_riders": zone_required_riders,
        }
