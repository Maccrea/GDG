from ..agents.profiles import AGENTS, Agent
from ..nlu.classifier import IntentClassifier
from .backend_client import (
    count_pending_approvals,
    get_first_approval,
    get_inventory,
    get_suppliers,
    get_agent_run,
    start_agent_run,
    get_latest_run
)
from .explainer import explain_approval
from urllib.error import HTTPError

FALLBACK = "Aku belum paham. Coba tanya soal stok, persetujuan, atau supplier."
UNAVAILABLE = "Aku gagal mengambil data. Coba lagi atau login ulang."


def answer_identity(agent: Agent, token: str) -> str:
    return f"Aku {agent.name}, agen {agent.role}."


def answer_critical_stock(agent: Agent, token: str) -> str:
    items = [
        item
        for item in get_inventory(token)
        if item["status"] in ("critical", "stockout") and agent.watches(item)
    ]
    if not items:
        return "Tidak ada stok kritis."

    items.sort(key=lambda item: item["on_hand"] - item["rop"])
    details = ", ".join(
        f"{item['product_name']} di {item['location_name']} sisa {item['on_hand']}"
        for item in items[:5]
    )
    return f"Ada {len(items)} stok kritis. Paling mendesak: {details}."


def answer_approvals(agent: Agent, token: str) -> str:
    total = count_pending_approvals(token)
    if not total:
        return "Belum ada usulan yang menunggu persetujuanmu."
    return f"Ada {total} usulan yang menunggu persetujuanmu."


def answer_suppliers(agent: Agent, token: str) -> str:
    names = ", ".join(item["name"] for item in get_suppliers(token))
    return f"Supplier yang terdaftar: {names}."

def answer_reason(agent: Agent, token: str) -> str:
    approval = get_first_approval(token)
    if approval is None:
        return "Belum ada usulan yang bisa dijelaskan."
    return explain_approval(approval, get_inventory(token))

def answer_run(agent: Agent, token: str) -> str:
    run_id = start_agent_run(token, "Cek stok kritis semua cabang dan susun usulan")
    run = get_agent_run(token, run_id)
    summary = run["summary"] or "Masih diproses."
    return f"Tim sudah mulai bekerja. Status: {run['status']}. {summary}"

def answer_activity(agent: Agent, token: str) -> str:
    run = get_latest_run(token)
    if run is None:
        return "Aku lagi standby."
    return f"Pekerjaan terakhir tim: {run['goal']}. {run['summary'] or 'Masih diproses.'}"


def answer_warehouse(agent: Agent, token: str) -> str:
    items = [item for item in get_inventory(token) if item["location_id"] == "loc-wh"]
    units = sum(item["on_hand"] for item in items)
    critical = sum(item["status"] in ("critical", "stockout") for item in items)
    return f"Gudang Pusat menyimpan {units} unit dari {len(items)} produk, {critical} di antaranya kritis."

HANDLERS = {
    "identitas": answer_identity,
    "stok_kritis": answer_critical_stock,
    "persetujuan": answer_approvals,
    "supplier": answer_suppliers,
    "alasan": answer_reason,
    "jalankan": answer_run,
    "aktivitas": answer_activity,
    "gudang": answer_warehouse,
}

classifier = IntentClassifier()


def reply(agent_id: str, message: str, token: str) -> dict[str, str | None]:
    agent = AGENTS[agent_id]
    intent = classifier.predict(message)
    if intent is None:
        return {"intent": None, "text": FALLBACK}
    if intent != "identitas" and intent not in agent.intents:
        owner = next((item for item in AGENTS.values() if intent in item.intents), None)
        if owner is None:
            return {"intent": intent, "text": FALLBACK}
        return {"intent": intent, "text": f"Itu bagian {owner.name}, agen {owner.role}."}
    try:
        return {"intent": intent, "text": HANDLERS[intent](agent, token)}
    except HTTPError as error:
        messages = {
            401: "Sesi kamu habis, silakan login ulang.",
            403: "Akun kamu tidak punya izin untuk itu.",
        }
        return {"intent": intent, "text": messages.get(error.code, UNAVAILABLE)}
    except OSError:
        return {"intent": intent, "text": UNAVAILABLE}