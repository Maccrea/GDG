from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class Agent:
    name: str
    role: str
    intents: tuple[str, ...]
    watches: Callable[[dict], bool] = lambda item: True


AGENTS = {
    "ino": Agent("Ino", "Inventory", ("stok_kritis", "persetujuan", "alasan", "jalankan")),
    "wiro": Agent(
        "Wiro",
        "Warehouse",
        ("stok_kritis", "persetujuan", "alasan", "jalankan", "aktivitas", "gudang"),
        lambda item: item["location_id"] == "loc-wh",
    ),
    "prima": Agent("Prima", "Procurement", ("supplier", "persetujuan", "alasan", "jalankan")),
    "tari": Agent(
        "Tari",
        "Store Ops",
        ("stok_kritis", "jalankan"),
        lambda item: item["location_type"] == "shelf",
    ),
}