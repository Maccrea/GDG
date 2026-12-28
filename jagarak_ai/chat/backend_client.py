import json
import os
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE_URL = os.getenv("JAGARAK_API_URL", "https://gdg-kappa-nine.vercel.app")


def get_json(path: str, token: str, params: dict) -> dict:
    request = Request(
        f"{BASE_URL}{path}?{urlencode(params)}",
        headers={"Authorization": f"Bearer {token}"},
    )
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def get_inventory(token: str) -> list[dict]:
    items, page = [], 1
    while True:
        body = get_json("/api/v1/inventory", token, {"page": page, "limit": 100})
        items += body["data"]
        if not body["data"] or len(items) >= body["meta"]["total"]:
            return items
        page += 1

def count_pending_approvals(token: str) -> int:
    body = get_json("/api/v1/approvals", token, {"status": "pending", "limit": 1})
    return body["meta"]["total"]

def get_suppliers(token: str) -> list[dict]:
    return get_json("/api/v1/suppliers", token, {"limit": 100})["data"]

def get_first_approval(token: str) -> dict | None:
    body = get_json("/api/v1/approvals", token, {"status": "pending", "limit": 1})
    return body["data"][0] if body["data"] else None


def start_agent_run(token: str, goal: str) -> str:
    request = Request(
        f"{BASE_URL}/api/v1/agent/runs",
        data=json.dumps({"goal": goal, "trigger": "chat"}).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    with urlopen(request, timeout=60) as response:
        return json.load(response)["run_id"]


def get_agent_run(token: str, run_id: str) -> dict:
    return get_json(f"/api/v1/agent/runs/{run_id}", token, {})


def get_latest_run(token: str) -> dict | None:
    body = get_json("/api/v1/agent/runs", token, {"page": 1, "limit": 1})
    return body["data"][0] if body["data"] else None