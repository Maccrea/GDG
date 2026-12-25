import asyncio
import hashlib
import json
from typing import Any
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import SessionLocal
from app.enums import RunStatus
from app.models.agent import AgentRun, BriefItem, DivisionReport, Snapshot, SnapshotInventory
from app.models.inventory import Inventory
from app.models.master import Location, Product, User
from app.services.audit import log_audit
from app.services.sse_hub import record_and_emit_event
from app.services.task_svc import create_field_task
from app.tools.registry import execute_tool
from app.utils import new_uuid, now_utc

# Serialize DB commits when 4 divisions run concurrently (prevents SQLite write locks)
_DB_WRITE_LOCK = asyncio.Lock()


def create_run_with_snapshot(
    db: Session,
    *,
    goal: str,
    trigger: str,
    scope: dict[str, Any] | None,
    user: User,
) -> tuple[AgentRun, Snapshot]:
    """Step 1: Freeze current operational inventory into an isolated snapshot_id."""
    now = now_utc()
    inv_rows = db.execute(select(Inventory)).scalars().all()
    if scope and scope.get("branch_id"):
        loc_ids = set(
            db.execute(select(Location.id).where(Location.branch_id == scope["branch_id"])).scalars().all()
        )
        wh_ids = set(db.execute(select(Location.id).where(Location.type == "warehouse")).scalars().all())
        allowed_locs = loc_ids | wh_ids
        inv_rows = [r for r in inv_rows if r.location_id in allowed_locs]

    checksum_payload = json.dumps(
        sorted((r.product_id, r.location_id, r.on_hand, r.on_order) for r in inv_rows),
        separators=(",", ":"),
    ).encode("utf-8")
    checksum = hashlib.sha256(checksum_payload).hexdigest()

    snap = Snapshot(id=new_uuid(), taken_at=now, scope_json=scope, checksum=checksum)
    db.add(snap)
    db.flush()

    db.bulk_save_objects(
        [
            SnapshotInventory(
                snapshot_id=snap.id,
                product_id=r.product_id,
                location_id=r.location_id,
                on_hand=r.on_hand,
                on_order=r.on_order,
            )
            for r in inv_rows
        ]
    )

    run = AgentRun(
        id=new_uuid(),
        snapshot_id=snap.id,
        goal=goal,
        trigger=trigger,
        status=RunStatus.queued.value,
        started_by=user.id,
        created_at=now,
    )
    db.add(run)
    db.flush()

    log_audit(
        db,
        actor_type="user",
        actor_id=user.id,
        actor_role=user.role,
        action="start_agent_run",
        entity="agent_run",
        entity_id=run.id,
        meta_json={"snapshot_id": snap.id, "goal": goal},
        run_id=run.id,
        snapshot_id=snap.id,
    )
    db.commit()
    db.refresh(run)
    db.refresh(snap)
    return run, snap


def _run_division_sync(run_id: str, snapshot_id: str, division: str, urgent_items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Run one division agent synchronously against the frozen snapshot_id."""
    findings: list[dict[str, Any]] = []
    with SessionLocal() as db:
        if division == "inventory":
            for it in urgent_items:
                fc = execute_tool(
                    db,
                    "forecast_demand",
                    {"product_id": it["product_id"], "branch_id": it["branch_id"], "snapshot_id": snapshot_id},
                    division="inventory",
                )
                findings.append(
                    {
                        "product_id": it["product_id"],
                        "branch_id": it["branch_id"],
                        "findings": fc,
                        "evidence": [{"tool": "forecast_demand", "summary": f"avg {fc['avg_daily']}/hari, ROP {fc['rop']}, on_hand {fc['on_hand']}"}],
                    }
                )
        elif division == "warehouse":
            seen_prods: set[str] = set()
            for it in urgent_items:
                pid = it["product_id"]
                if pid in seen_prods:
                    continue
                seen_prods.add(pid)
                wh = execute_tool(
                    db,
                    "get_warehouse_stock",
                    {"product_id": pid, "snapshot_id": snapshot_id},
                    division="warehouse",
                )
                findings.append(
                    {
                        "product_id": pid,
                        "branch_id": it["branch_id"],
                        "findings": wh,
                        "evidence": [{"tool": "get_warehouse_stock", "summary": f"Stok gudang pusat: {wh['available']} unit"}],
                    }
                )
        elif division == "procurement":
            seen_prods: set[str] = set()
            for it in urgent_items:
                pid = it["product_id"]
                if pid in seen_prods:
                    continue
                seen_prods.add(pid)
                sups = execute_tool(db, "get_supplier_options", {"product_id": pid, "desired_qty": 80}, division="procurement")
                oo = execute_tool(db, "get_open_orders", {"product_id": pid}, division="procurement")
                best = sups["suppliers"][0] if sups["suppliers"] else None
                findings.append(
                    {
                        "product_id": pid,
                        "branch_id": it["branch_id"],
                        "findings": {"best_supplier": best, "open_orders": oo},
                        "evidence": [
                            {"tool": "get_supplier_options", "summary": f"Terbaik: {best['supplier_name']} (skor {best['score']})" if best else "Tidak ada supplier"},
                            {"tool": "get_open_orders", "summary": f"on_order={oo['on_order']} unit"},
                        ],
                    }
                )
        elif division == "store":
            for it in urgent_items:
                hist = execute_tool(
                    db,
                    "get_sales_history",
                    {"product_id": it["product_id"], "branch_id": it["branch_id"], "days": 14},
                    division="store",
                )
                back_loc = db.execute(
                    select(Location).where(Location.branch_id == it["branch_id"], Location.type == "backroom")
                ).scalar_one_or_none()
                back_oh = 0
                if back_loc:
                    s_inv = db.execute(
                        select(Inventory).where(Inventory.product_id == it["product_id"], Inventory.location_id == back_loc.id)
                    ).scalar_one_or_none()
                    back_oh = s_inv.on_hand if s_inv else 0
                findings.append(
                    {
                        "product_id": it["product_id"],
                        "branch_id": it["branch_id"],
                        "findings": {"sales_14d_days": hist["days"], "backroom_on_hand": back_oh},
                        "evidence": [{"tool": "get_sales_history", "summary": f"{hist['days']} hari penjualan, backroom={back_oh} unit"}],
                    }
                )
    return findings


async def run_multi_agent_pipeline(run_id: str, step_delay: float = 0.02) -> None:
    """Steps 1–5 of the 10-step JagaRak Multi-Agent SCM flow."""
    with SessionLocal() as db:
        run = db.get(AgentRun, run_id)
        if not run or run.status == RunStatus.cancelled.value:
            return
        snapshot_id = run.snapshot_id

        # Step 1 complete event
        record_and_emit_event(
            db,
            run_id,
            "snapshot.created",
            {"snapshot_id": snapshot_id},
            division="manager",
            result_summary=f"Snapshot {snapshot_id[:8]} berhasil dibekukan.",
        )
        run.status = RunStatus.planning.value
        db.commit()

        # Step 2: AI Manager plans & identifies top urgent shelf items from snapshot
        snap_res = execute_tool(
            db,
            "get_inventory_snapshot",
            {"snapshot_id": snapshot_id},
            division="inventory",
        )
        urgent = [
            it for it in snap_res["items"]
            if it["location_type"] == "shelf" and it["status"] in ("stockout", "critical", "low")
        ]
        # Prefer SKU-001 (Mie Goreng) & SKU-002 (Kopi Sachet Cabang D backroom scenario) first
        urgent.sort(key=lambda x: (0 if x["sku"] in ("SKU-001", "SKU-002") else 1, x["on_hand"]))
        selected = urgent[:4]

        # Ensure at least one item has multiple branches if available so conflict detection works cleanly
        if not selected:
            run.status = RunStatus.completed.value
            run.completion_reason = "all_done"
            run.finished_at = now_utc()
            run.summary = "Semua stok cabang aman pada snapshot ini."
            record_and_emit_event(
                db, run_id, "run.completed",
                {"completion_reason": "all_done", "summary": run.summary},
                division="manager", result_summary=run.summary,
            )
            db.commit()
            return

        run.status = RunStatus.running.value
        db.commit()

    await asyncio.sleep(step_delay)

    # Step 3: Execute 4 division agents in parallel on the SAME snapshot_id
    divisions = ["inventory", "warehouse", "procurement", "store"]

    async def _exec_division(div: str) -> tuple[str, list[dict[str, Any]]]:
        async with _DB_WRITE_LOCK:
            with SessionLocal() as db:
                record_and_emit_event(
                    db, run_id, "division.started", {"division": div},
                    division=div, result_summary=f"Divisi {div} mulai menganalisis snapshot.",
                )
                db.commit()

        await asyncio.sleep(step_delay)
        findings = await asyncio.to_thread(_run_division_sync, run_id, snapshot_id, div, selected)

        async with _DB_WRITE_LOCK:
            with SessionLocal() as db:
                for f in findings:
                    db.add(
                        DivisionReport(
                            id=new_uuid(),
                            run_id=run_id,
                            snapshot_id=snapshot_id,
                            division=div,
                            product_id=f["product_id"],
                            branch_id=f["branch_id"],
                            findings_json=f["findings"],
                            evidence_json=f["evidence"],
                        )
                    )
                record_and_emit_event(
                    db, run_id, "division.report", {"division": div, "findings_count": len(findings)},
                    division=div, result_summary=f"Divisi {div} mengirim {len(findings)} temuan.",
                )
                db.commit()
        return div, findings

    await asyncio.gather(*[_exec_division(d) for d in divisions])

    # Step 4 & 5: Synthesize reports, detect conflicts, emit brief.ready & approval.required
    with SessionLocal() as db:
        run = db.get(AgentRun, run_id)
        if not run or run.status == RunStatus.cancelled.value:
            return
        run.status = RunStatus.synthesizing.value
        db.commit()

        reports = db.execute(select(DivisionReport).where(DivisionReport.run_id == run_id)).scalars().all()
        by_div_prod: dict[tuple[str, str], DivisionReport] = {}
        by_div_pb: dict[tuple[str, str, str], DivisionReport] = {}
        for r in reports:
            if r.product_id:
                by_div_prod[(r.division, r.product_id)] = r
            if r.product_id and r.branch_id:
                by_div_pb[(r.division, r.product_id, r.branch_id)] = r

        wh_loc = db.execute(select(Location).where(Location.type == "warehouse")).scalars().first()
        product_demand_count: dict[str, int] = {}
        for it in selected:
            product_demand_count[it["product_id"]] = product_demand_count.get(it["product_id"], 0) + 1

        created_approvals = 0
        created_briefs = 0
        for idx, it in enumerate(selected):
            pid, bid = it["product_id"], it["branch_id"]
            fc = (by_div_pb.get(("inventory", pid, bid)).findings_json if ("inventory", pid, bid) in by_div_pb else {})
            wh = (by_div_prod.get(("warehouse", pid)).findings_json if ("warehouse", pid) in by_div_prod else {"available": 0})
            proc = (by_div_prod.get(("procurement", pid)).findings_json if ("procurement", pid) in by_div_prod else {})
            store = (by_div_pb.get(("store", pid, bid)).findings_json if ("store", pid, bid) in by_div_pb else {"backroom_on_hand": 0})

            needed = max(24, int(fc.get("recommended_order_qty", 40)))
            back_oh = int(store.get("backroom_on_hand", 0))
            wh_avail = int(wh.get("available", 0))

            # Conflict detection: multiple branches need same SKU or warehouse insufficient
            has_conflict = product_demand_count.get(pid, 0) > 1 or (wh_avail < needed and back_oh == 0)
            conflict_note = None
            if product_demand_count.get(pid, 0) > 1:
                conflict_note = f"Permintaan paralel dari {product_demand_count[pid]} cabang untuk {it['product_name']}."
            elif wh_avail < needed and back_oh == 0:
                conflict_note = f"Stok gudang ({wh_avail}) kurang dari kebutuhan ({needed}); perlu PO supplier."

            if has_conflict:
                record_and_emit_event(
                    db, run_id, "synthesis.conflict",
                    {"product_id": pid, "branch_id": bid, "note": conflict_note},
                    division="manager", result_summary=conflict_note or "Konflik kebutuhan terdeteksi.",
                )

            # Hierarchical mitigation: backroom fill_shelf -> warehouse transfer -> supplier PO
            if back_oh > 0:
                strategy = "fill_shelf"
            elif wh_avail >= needed and wh_loc:
                strategy = "stock_transfer"
            else:
                strategy = "purchase_order"

            ev_list = []
            for d_rep in [by_div_pb.get(("inventory", pid, bid)), by_div_prod.get(("warehouse", pid)), by_div_prod.get(("procurement", pid)), by_div_pb.get(("store", pid, bid))]:
                if d_rep:
                    ev_list.extend(d_rep.evidence_json)

            bi = BriefItem(
                id=new_uuid(),
                run_id=run_id,
                product_id=pid,
                branch_id=bid,
                category_id=it["category_id"],
                conflict=has_conflict,
                conflict_note=conflict_note,
                plan_json={"strategy": strategy, "needed_qty": needed, "product_name": it["product_name"], "branch_name": it["branch_name"]},
                evidence_json=ev_list,
            )
            db.add(bi)
            db.flush()
            created_briefs += 1

            # Step 5: Emit pending_actions (or fill_shelf task)
            if strategy == "fill_shelf":
                create_field_task(
                    db,
                    run_id=run_id,
                    action_id=None,
                    assignee_role="store_staff",
                    branch_id=bid,
                    task_type="fill_shelf",
                    ref_type="product",
                    ref_id=pid,
                    message=f"Tugas isi rak: pindahkan {it['product_name']} dari backroom ke rak utama.",
                )
            elif strategy == "stock_transfer" and wh_loc:
                execute_tool(
                    db,
                    "propose_stock_transfer",
                    {
                        "product_id": pid,
                        "from_location_id": wh_loc.id,
                        "to_location_id": it["location_id"],
                        "qty": needed,
                        "run_id": run_id,
                        "brief_item_id": bi.id,
                        "idempotency_key": f"run-{run_id}-tr-{idx}-{pid}-{bid}",
                    },
                    division="warehouse",
                )
                created_approvals += 1
            elif strategy == "purchase_order" and proc.get("best_supplier"):
                best_sup = proc["best_supplier"]
                pr = execute_tool(
                    db,
                    "create_purchase_requisition",
                    {"reason": f"Kekurangan stok {it['product_name']} ({it['branch_name']})", "run_id": run_id},
                    division="procurement",
                )
                execute_tool(
                    db,
                    "draft_purchase_order",
                    {
                        "pr_id": pr["pr_id"],
                        "supplier_id": best_sup["supplier_id"],
                        "delivery_location_id": wh_loc.id if wh_loc else it["location_id"],
                        "items": [{"product_id": pid, "qty": needed}],
                        "run_id": run_id,
                        "brief_item_id": bi.id,
                        "idempotency_key": f"run-{run_id}-po-{idx}-{pid}-{best_sup['supplier_id']}",
                    },
                    division="procurement",
                )
                created_approvals += 1

        record_and_emit_event(
            db, run_id, "brief.ready",
            {"brief_items_count": created_briefs, "approvals_count": created_approvals},
            division="manager",
            result_summary=f"Brief siap: {created_briefs} item, {created_approvals} usulan menunggu persetujuan.",
        )

        if created_approvals > 0:
            run.status = RunStatus.waiting_approval.value
            run.summary = f"Menunggu persetujuan untuk {created_approvals} usulan dari {created_briefs} item Brief."
            record_and_emit_event(
                db, run_id, "approval.required",
                {"approvals_count": created_approvals},
                division="manager",
                result_summary=run.summary,
            )
        else:
            run.status = RunStatus.executing.value
            run.summary = f"Brief selesai dengan tugas lapangan isi rak."
            record_and_emit_event(
                db, run_id, "run.executing",
                {"open_tasks": created_briefs},
                division="manager",
                result_summary=run.summary,
            )
        db.commit()
