import math
import statistics
from dataclasses import dataclass
from typing import Sequence
from app.config import get_settings
from app.enums import StockStatus


@dataclass
class ForecastMetrics:
    avg_daily: float
    sigma_daily: float
    safety_stock: int
    rop: int
    target_max: int
    forecast_qty: int
    days_to_stockout: float


def compute_forecast_metrics(
    daily_sales: Sequence[tuple[int, bool]],
    lead_time_days: int,
    review_days: int = 7,
    horizon_days: int = 14,
    on_hand: int = 0,
) -> ForecastMetrics:
    """
    Deterministic inventory forecast calculation (Blueprint p.8):
    - avg_daily = average qty_sold over last 28 non-stockout days
    - sigma_d = daily sample/population standard deviation
    - safety_stock = round(1.65 * sigma_d * sqrt(lead_time))
    - rop = round(avg_daily * lead_time + safety_stock)
    - target_max = round(avg_daily * (lead_time + review_days) + safety_stock)
    """
    valid_qty = [qty for qty, was_stockout in daily_sales if not was_stockout]
    if not valid_qty:
        valid_qty = [qty for qty, _ in daily_sales]

    if not valid_qty:
        avg_daily = 0.0
        sigma_daily = 0.0
    else:
        avg_daily = round(sum(valid_qty) / len(valid_qty), 2)
        sigma_daily = round(statistics.pstdev(valid_qty), 2) if len(valid_qty) >= 2 else 0.0

    lt = max(1, int(lead_time_days))
    safety_stock = int(round(1.65 * sigma_daily * math.sqrt(lt)))
    rop = max(1, int(round(avg_daily * lt + safety_stock))) if avg_daily > 0 else max(1, safety_stock)
    target_max = max(rop + 1, int(round(avg_daily * (lt + review_days) + safety_stock)))
    forecast_qty = int(round(avg_daily * horizon_days))
    days_to_stockout = round(on_hand / avg_daily, 1) if avg_daily > 0 else 999.0

    return ForecastMetrics(
        avg_daily=avg_daily,
        sigma_daily=sigma_daily,
        safety_stock=safety_stock,
        rop=rop,
        target_max=target_max,
        forecast_qty=forecast_qty,
        days_to_stockout=days_to_stockout,
    )


def compute_order_qty(
    target_max: int,
    on_hand: int,
    on_order: int,
    pack_size: int = 12,
    moq: int = 24,
) -> int:
    """
    order_qty = target_max - on_hand - on_order, rounded up to pack_size, at least MOQ.
    """
    raw_need = target_max - on_hand - on_order
    if raw_need <= 0:
        return 0
    pack = max(1, pack_size)
    rounded = math.ceil(raw_need / pack) * pack
    if moq > 0 and rounded < moq:
        rounded = math.ceil(moq / pack) * pack
    return int(rounded)


def classify_stock_status(on_hand: int, rop: int, max_stock: int | None = None) -> str:
    if on_hand <= 0:
        return StockStatus.stockout.value
    if on_hand < max(1, rop / 2):
        return StockStatus.critical.value
    if on_hand < rop:
        return StockStatus.low.value
    overstock_limit = max_stock if (max_stock and max_stock > rop * 2) else int(round(rop * 3.5))
    if on_hand > overstock_limit:
        return StockStatus.overstock.value
    return StockStatus.ok.value


def score_suppliers(candidates: list[dict], desired_qty: int = 100) -> list[dict]:
    """
    Score suppliers deterministically using weights from config:
    score = w_price * price_score + w_lt * lead_time_score + w_rel * reliability + w_moq * moq_fit
    """
    if not candidates:
        return []

    weights = get_settings().supplier_weights
    prices = [c["unit_price"] for c in candidates]
    lead_times = [c["lead_time_days"] for c in candidates]
    min_price, max_price = min(prices), max(prices)
    min_lt, max_lt = min(lead_times), max(lead_times)

    scored: list[dict] = []
    for c in candidates:
        if max_price == min_price:
            price_score = 1.0
        else:
            price_score = 1.0 - ((c["unit_price"] - min_price) / (max_price - min_price)) * 0.6

        if max_lt == min_lt:
            lt_score = 1.0
        else:
            lt_score = 1.0 - ((c["lead_time_days"] - min_lt) / (max_lt - min_lt)) * 0.6

        rel_score = max(0.0, min(1.0, float(c["reliability"])))
        moq = max(1, int(c["moq"]))
        if desired_qty <= 0 or moq <= desired_qty:
            moq_fit = 1.0
        else:
            moq_fit = max(0.2, desired_qty / moq)

        total_score = (
            weights["price"] * price_score
            + weights["lead_time"] * lt_score
            + weights["reliability"] * rel_score
            + weights["moq_fit"] * moq_fit
        )

        scored.append(
            {
                **c,
                "score": round(total_score, 3),
                "score_breakdown": {
                    "price_score": round(price_score, 3),
                    "lead_time_score": round(lt_score, 3),
                    "reliability_score": round(rel_score, 3),
                    "moq_fit_score": round(moq_fit, 3),
                    "weights": weights,
                },
            }
        )

    scored.sort(key=lambda x: (-x["score"], x["unit_price"]))
    return scored
