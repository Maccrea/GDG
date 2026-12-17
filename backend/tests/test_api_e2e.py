import json
import time
from app.security import sign_webhook_payload
from app.services.forecast import compute_forecast_metrics, compute_order_qty, score_suppliers


def test_health_and_auth(test_client, auth_headers):
    client, _ = test_client

    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "manajer@jagarak.id", "password": "wrong"},
    )
    assert bad_login.status_code == 401
    assert bad_login.json()["error"]["code"] == "INVALID_CREDENTIALS"

    me = client.get("/api/v1/auth/me", headers=auth_headers)
    assert me.status_code == 200
    assert me.json()["role"] == "ops_manager"

    unauth = client.get("/api/v1/auth/me")
    assert unauth.status_code == 401
    assert unauth.json()["error"]["code"] == "UNAUTHORIZED"


def test_forecast_deterministic_formulas():
    # Exclude stockout day (0, True)
    sales = [(9, False), (10, False), (8, False), (0, True), (9, False)]
    metrics = compute_forecast_metrics(sales, lead_time_days=3, review_days=7, on_hand=18)
    assert metrics.avg_daily == 9.0
    assert metrics.rop >= 27
    assert metrics.target_max > metrics.rop

    qty = compute_order_qty(target_max=110, on_hand=18, on_order=0, pack_size=40, moq=80)
    assert qty % 40 == 0
    assert qty >= 80

    scored = score_suppliers(
        [
            {"supplier_id": "s1", "supplier_name": "Murah Cepat", "unit_price": 8000, "lead_time_days": 2, "moq": 24, "reliability": 0.92},
            {"supplier_id": "s2", "supplier_name": "Mahal Lambat", "unit_price": 12000, "lead_time_days": 5, "moq": 24, "reliability": 0.70},
        ],
        desired_qty=100,
    )
    assert scored[0]["supplier_id"] == "s1"
    assert scored[0]["score"] > scored[1]["score"]


def test_master_and_inventory_read_endpoints(test_client, auth_headers):
    client, _ = test_client

    summary = client.get("/api/v1/dashboard/summary", headers=auth_headers)
    assert summary.status_code == 200
    s_data = summary.json()
    assert len(s_data["branch_health"]) == 4
    assert s_data["stockout_count"] + s_data["critical_count"] > 0

    branches = client.get("/api/v1/branches", headers=auth_headers)
    assert branches.status_code == 200
    assert branches.json()["meta"]["total"] == 4

    products = client.get("/api/v1/products?limit=15", headers=auth_headers)
    assert products.status_code == 200
    assert products.json()["meta"]["total"] == 40
    assert len(products.json()["data"]) == 15

    suppliers = client.get("/api/v1/suppliers", headers=auth_headers)
    assert suppliers.status_code == 200
    assert suppliers.json()["meta"]["total"] == 4

    inv = client.get("/api/v1/inventory?q=Mie Goreng&location_type=shelf", headers=auth_headers)
    assert inv.status_code == 200
    items = inv.json()["data"]
    assert len(items) == 4
    first = items[0]

    detail = client.get(
        f"/api/v1/inventory/{first['product_id']}/{first['location_id']}",
        headers=auth_headers,
    )
    assert detail.status_code == 200
    d_json = detail.json()
    assert d_json["forecast"]["rop"] >= 1
    assert len(d_json["supplier_options"]) >= 2

    sales = client.get(
        f"/api/v1/sales/daily?product_id={first['product_id']}&branch_id={first['branch_id']}&days=14",
        headers=auth_headers,
    )
    assert sales.status_code == 200
    assert len(sales.json()["data"]) == 14

    mvs = client.get("/api/v1/stock-movements", headers=auth_headers)
    assert mvs.status_code == 200
    assert "meta" in mvs.json()


def test_agent_run_sse_approval_modify_and_resume(test_client, auth_headers):
    client, _ = test_client

    create_res = client.post(
        "/api/v1/agent/runs",
        headers=auth_headers,
        json={"goal": "Cek stok kritis semua cabang dan usulkan PO terbaik", "trigger": "manual"},
    )
    assert create_res.status_code == 202
    run_id = create_res.json()["run_id"]

    # Wait briefly for async orchestrator steps to reach waiting_approval
    run_detail = None
    for _ in range(30):
        r = client.get(f"/api/v1/agent/runs/{run_id}", headers=auth_headers)
        assert r.status_code == 200
        run_detail = r.json()
        if run_detail["status"] == "waiting_approval":
            break
        time.sleep(0.1)

    assert run_detail is not None
    assert run_detail["status"] == "waiting_approval"
    event_types = [s["event_type"] for s in run_detail["steps"]]
    assert "run.started" in event_types
    assert "plan.created" in event_types
    assert "tool.called" in event_types
    assert "tool.result" in event_types
    assert "approval.required" in event_types
    assert len(run_detail["pending_approvals"]) == 1

    approval = run_detail["pending_approvals"][0]
    approval_id = approval["id"]

    # Modify qty and approve
    if approval["action_type"] == "purchase_order":
        modified_items = [dict(approval["payload"]["items"][0], qty=240)]
        mod_res = client.post(
            f"/api/v1/approvals/{approval_id}/modify",
            headers=auth_headers,
            json={"payload": {"items": modified_items}, "note": "Tambah buffer promo"},
        )
        assert mod_res.status_code == 200
        assert mod_res.json()["status"] == "modified"
    else:
        app_res = client.post(
            f"/api/v1/approvals/{approval_id}/approve",
            headers=auth_headers,
            json={"note": "Disetujui"},
        )
        assert app_res.status_code == 200

    # Agent run should now be completed and stream should replay + exit cleanly
    final_run = client.get(f"/api/v1/agent/runs/{run_id}", headers=auth_headers).json()
    assert final_run["status"] == "completed"

    with client.stream("GET", f"/api/v1/agent/runs/{run_id}/stream", headers=auth_headers) as stream_res:
        assert stream_res.status_code == 200
        body_text = "".join(stream_res.iter_text())
        assert "event: run.started" in body_text
        assert "event: run.completed" in body_text


def test_agent_cancel_and_approval_reject(test_client, auth_headers):
    client, _ = test_client

    # Simulate short_delivery to get a fresh pending approval and reject it
    sim = client.post("/api/v1/dev/simulate", headers=auth_headers, json={"scenario": "short_delivery"})
    assert sim.status_code == 200
    approval_id = sim.json()["approval_id"]

    bad_reject = client.post(
        f"/api/v1/approvals/{approval_id}/reject",
        headers=auth_headers,
        json={"reason": "   "},
    )
    assert bad_reject.status_code == 422

    ok_reject = client.post(
        f"/api/v1/approvals/{approval_id}/reject",
        headers=auth_headers,
        json={"reason": "Supplier akan kirim susulan besok"},
    )
    assert ok_reject.status_code == 200
    assert ok_reject.json()["status"] == "rejected"

    # Test cancel run
    r = client.post(
        "/api/v1/agent/runs",
        headers=auth_headers,
        json={"goal": "Test cancel", "trigger": "manual"},
    )
    rid = r.json()["run_id"]
    c = client.post(f"/api/v1/agent/runs/{rid}/cancel", headers=auth_headers)
    assert c.status_code == 200
    assert c.json()["status"] == "cancelled"


def test_procurement_webhook_goods_receipt_and_transfers(test_client, auth_headers):
    client, _ = test_client

    pos = client.get("/api/v1/purchase-orders?status=confirmed", headers=auth_headers).json()["data"]
    assert len(pos) >= 1
    po_id = pos[0]["id"]

    # Invalid webhook signature -> 401
    bad_wh = client.post(
        "/api/v1/webhooks/supplier",
        headers={"X-Signature": "invalid-sig"},
        json={"po_id": po_id, "status": "shipped"},
    )
    assert bad_wh.status_code == 401

    # Valid HMAC webhook -> updates status to shipped
    payload_bytes = json.dumps({"po_id": po_id, "status": "shipped"}).encode("utf-8")
    sig = sign_webhook_payload(payload_bytes)
    good_wh = client.post(
        "/api/v1/webhooks/supplier",
        headers={"X-Signature": sig, "Content-Type": "application/json"},
        content=payload_bytes,
    )
    assert good_wh.status_code == 200
    assert good_wh.json()["po_status"] == "shipped"

    po_detail = client.get(f"/api/v1/purchase-orders/{po_id}", headers=auth_headers).json()
    first_item = po_detail["items"][0]

    # Short goods receipt -> creates discrepancy & stock_adjustment pending approval
    short_qty = max(1, first_item["qty_ordered"] - 10)
    gr = client.post(
        f"/api/v1/purchase-orders/{po_id}/goods-receipts",
        headers=auth_headers,
        json={
            "items": [{"product_id": first_item["product_id"], "qty_received": short_qty, "condition": "good"}],
            "notes": "Kurang 10 dari surat jalan",
        },
    )
    assert gr.status_code == 200
    gr_json = gr.json()
    assert gr_json["receipt"]["has_discrepancy"] is True
    assert gr_json["discrepancy"]["approval_id"] is not None

    # Transfer receive
    trs = client.get("/api/v1/transfers?status=in_transit", headers=auth_headers).json()["data"]
    assert len(trs) >= 1
    tr_id = trs[0]["id"]
    tr_rcv = client.post(f"/api/v1/transfers/{tr_id}/receive", headers=auth_headers, json={"items": []})
    assert tr_rcv.status_code == 200
    assert tr_rcv.json()["status"] == "received"


def test_simulate_scenarios_and_audit_logs(test_client, auth_headers):
    client, _ = test_client

    spike = client.post("/api/v1/dev/simulate", headers=auth_headers, json={"scenario": "demand_spike"})
    assert spike.status_code == 200
    assert len(spike.json()["affected"]) >= 1

    delay = client.post("/api/v1/dev/simulate", headers=auth_headers, json={"scenario": "supplier_delay"})
    assert delay.status_code == 200
    assert "new_eta" in delay.json()

    audits = client.get("/api/v1/audit-logs?limit=20", headers=auth_headers)
    assert audits.status_code == 200
    assert len(audits.json()["data"]) > 0
