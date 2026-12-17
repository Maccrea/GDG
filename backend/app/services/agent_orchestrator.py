import asyncio
import time
from typing import Any
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import SessionLocal
from app.enums import RunStatus
from app.models.agent import AgentRun
from app.models.inventory import Inventory
from app.models.master import Location, Product
from app.services.sse_hub import record_and_emit_step
from app.tools.registry import (
    CreatePurchaseRequisitionArgs,
    DraftPurchaseOrderArgs,
    ForecastDemandArgs,
    GetInventorySnapshotArgs,
    GetSupplierOptionsArgs,
    GetWarehouseStockArgs,
    PRItemArg,
    POItemArg,
    ProposeShelfReplenishmentArgs,
    ProposeStockTransferArgs,
    execute_tool,
)
from app.utils import now_wib

# NOTE UNTUK TIM AI:
# File ini menjalankan loop Agent Orchestrator end-to-end (Blueprint 2.1 - 2.2)
# menggunakan 12 tool tervalidasi Pydantic di `app/tools/registry.py`.
# Kalau nanti rekan AI mau pasang LLM function calling (OpenAI / Gemini),
# cukup panggil `execute_tool(db, tool_name, tool_args)` dan emit event ke `record_and_emit_step(...)`.


def _emit_tool_pair(
    db: Session,
    run_id: str,
    step_idx: int,
    tool_name: str,
    args_dict: dict[str, Any],
    summary_builder,
) -> tuple[int, dict[str, Any]]:
    record_and_emit_step(db, run_id, step_idx, "tool.called", {"tool": tool_name, "args": args_dict})
    db.commit()

    t0 = time.perf_counter()
    result = execute_tool(db, tool_name, args_dict)
    duration_ms = int(round((time.perf_counter() - t0) * 1000))
    summary = summary_builder(result)

    record_and_emit_step(
        db,
        run_id,
        step_idx + 1,
        "tool.result",
        {"tool": tool_name, "ok": True, "summary": summary, "duration_ms": duration_ms},
    )
    db.commit()
    return step_idx + 2, result


async def run_agent_orchestrator(run_id: str, step_delay: float = 0.05) -> None:
    """
    Deterministic multi-step Agent Orchestrator following Blueprint 2.1 & 2.2:
    1. Scan inventory snapshot
    2. Auto shelf replenishment if shelf empty & backroom available
    3. Forecast demand for critical/stockout/low items
    4. Check central warehouse stock -> propose transfer OR select best supplier -> PR -> draft PO
    5. Pause at waiting_approval and emit approval.required
    """
    with SessionLocal() as db:
        run = db.get(AgentRun, run_id)
        if not run or run.status == RunStatus.cancelled.value:
            return

        try:
            step_idx = 1
            run.status = RunStatus.planning.value
            record_and_emit_step(db, run_id, step_idx, "run.started", {"goal": run.goal})
            db.commit()
            step_idx += 1
            await asyncio.sleep(step_delay)

            subtasks = [
                {"id": "st-1", "title": "Memindai stok cabang & rak"},
                {"id": "st-2", "title": "Menghitung forecast & batas ROP"},
                {"id": "st-3", "title": "Mengecek gudang & membandingkan supplier"},
                {"id": "st-4", "title": "Menyusun usulan transfer / PO"},
                {"id": "st-5", "title": "Menunggu persetujuan manajer"},
            ]
            record_and_emit_step(db, run_id, step_idx, "plan.created", {"subtasks": subtasks})
            run.status = RunStatus.running.value
            db.commit()
            step_idx += 1

            # --- Subtask 1: Scan Inventory + Shelf Replenishment ---
            record_and_emit_step(db, run_id, step_idx, "step.started", {"subtask_id": "st-1", "title": subtasks[0]["title"]})
            step_idx += 1
            branch_scope = (run.scope or {}).get("branch_id")
            snap_args = GetInventorySnapshotArgs(branch_id=branch_scope).model_dump()
            step_idx, snap = _emit_tool_pair(
                db,
                run_id,
                step_idx,
                "get_inventory_snapshot",
                snap_args,
                lambda r: f"Memindai {r['count']} posisi stok cabang & gudang.",
            )
            await asyncio.sleep(step_delay)

            # Check shelf=0 where backroom>0
            shelf_items = [it for it in snap["items"] if it["location_type"] == "shelf"]
            backroom_by_key = {
                (it["product_id"], it["branch_id"]): it["on_hand"]
                for it in snap["items"]
                if it["location_type"] == "backroom"
            }
            for it in shelf_items:
                if it["on_hand"] == 0 and backroom_by_key.get((it["product_id"], it["branch_id"]), 0) > 0:
                    rep_args = ProposeShelfReplenishmentArgs(
                        product_id=it["product_id"],
                        branch_id=it["branch_id"],
                        qty=min(24, backroom_by_key[(it["product_id"], it["branch_id"])]),
                    ).model_dump()
                    step_idx, _ = _emit_tool_pair(
                        db,
                        run_id,
                        step_idx,
                        "propose_shelf_replenishment",
                        rep_args,
                        lambda r: f"Memindahkan {r.get('moved_qty', 0)} unit dari backroom ke rak.",
                    )
                    break

            # Refresh critical shelf items
            critical_items = [
                it for it in snap["items"]
                if it["location_type"] == "shelf" and it["status"] in ("stockout", "critical", "low")
            ]
            if not critical_items:
                run.status = RunStatus.completed.value
                run.completed_at = now_wib()
                run.summary = "Semua stok cabang dalam kondisi aman. Tidak ada PO atau transfer yang diperlukan."
                run.output_json = {"summary": run.summary, "actions_proposed": [], "risks": []}
                record_and_emit_step(
                    db,
                    run_id,
                    step_idx,
                    "run.completed",
                    {"summary": run.summary, "stats": {"steps": step_idx}},
                )
                db.commit()
                return

            # Pick most urgent item (prefer Mie Goreng Cabang A if critical, else lowest on_hand)
            critical_items.sort(key=lambda x: (0 if x["sku"] == "SKU-001" else 1, x["on_hand"]))
            target = critical_items[0]

            # --- Subtask 2: Forecast Demand ---
            record_and_emit_step(db, run_id, step_idx, "step.started", {"subtask_id": "st-2", "title": subtasks[1]["title"]})
            step_idx += 1
            fc_args = ForecastDemandArgs(
                product_id=target["product_id"],
                branch_id=target["branch_id"],
                horizon_days=14,
            ).model_dump()
            step_idx, fc = _emit_tool_pair(
                db,
                run_id,
                step_idx,
                "forecast_demand",
                fc_args,
                lambda r: f"{r['product_name']}: avg {r['avg_daily']}/hari, ROP {r['rop']}, estimasi habis {r['days_to_stockout']} hari.",
            )
            await asyncio.sleep(step_delay)

            # --- Subtask 3: Check Warehouse Stock & Suppliers ---
            record_and_emit_step(db, run_id, step_idx, "step.started", {"subtask_id": "st-3", "title": subtasks[2]["title"]})
            step_idx += 1
            wh_args = GetWarehouseStockArgs(product_id=target["product_id"]).model_dump()
            step_idx, wh = _emit_tool_pair(
                db,
                run_id,
                step_idx,
                "get_warehouse_stock",
                wh_args,
                lambda r: f"Stok Gudang Pusat tersedia {r['available']} unit.",
            )

            needed_qty = max(24, fc["recommended_order_qty"])
            approval_info: dict[str, Any]
            approval_title: str
            approval_risk = "high"

            # --- Subtask 4: Transfer if warehouse has enough, else PR + Draft PO ---
            record_and_emit_step(db, run_id, step_idx, "step.started", {"subtask_id": "st-4", "title": subtasks[3]["title"]})
            step_idx += 1

            if wh["available"] >= needed_qty and wh.get("location_id"):
                tr_args = ProposeStockTransferArgs(
                    product_id=target["product_id"],
                    from_location_id=wh["location_id"],
                    to_location_id=target["location_id"],
                    qty=needed_qty,
                    reasoning=(
                        f"Stok {target['product_name']} di {target['branch_name']} tinggal {target['on_hand']} unit "
                        f"(ROP {fc['rop']}), stok Gudang Pusat mencukupi ({wh['available']} unit)."
                    ),
                    evidence=[
                        {"tool": "forecast_demand", "summary": f"avg {fc['avg_daily']}/hari, habis ±{fc['days_to_stockout']} hari"},
                        {"tool": "get_warehouse_stock", "summary": f"tersedia {wh['available']} unit di Gudang Pusat"},
                    ],
                    run_id=run_id,
                    idempotency_key=f"run-{run_id}-transfer-{target['product_id']}",
                ).model_dump()
                step_idx, approval_info = _emit_tool_pair(
                    db,
                    run_id,
                    step_idx,
                    "propose_stock_transfer",
                    tr_args,
                    lambda r: f"Usulan transfer {needed_qty} unit dibuat (menunggu approval).",
                )
                approval_title = f"Transfer {target['product_name']} ({needed_qty} unit) ke {target['branch_name']}"
                approval_risk = "medium"
            else:
                sup_args = GetSupplierOptionsArgs(product_id=target["product_id"], desired_qty=needed_qty).model_dump()
                step_idx, sup_res = _emit_tool_pair(
                    db,
                    run_id,
                    step_idx,
                    "get_supplier_options",
                    sup_args,
                    lambda r: (
                        f"Supplier terbaik: {r['suppliers'][0]['supplier_name']} (skor {r['suppliers'][0]['score']})."
                        if r["suppliers"]
                        else "Tidak ada supplier terdaftar."
                    ),
                )
                best_sup = sup_res["suppliers"][0]

                wh_loc = db.execute(select(Location).where(Location.type == "warehouse")).scalars().first()
                delivery_loc_id = wh_loc.id if wh_loc else target["location_id"]

                pr_args = CreatePurchaseRequisitionArgs(
                    items=[PRItemArg(product_id=target["product_id"], location_id=delivery_loc_id, qty=needed_qty)],
                    reason=f"Stok {target['product_name']} kritis (sisa {target['on_hand']}, ROP {fc['rop']})",
                    run_id=run_id,
                    idempotency_key=f"run-{run_id}-pr",
                ).model_dump()
                step_idx, pr_res = _emit_tool_pair(
                    db,
                    run_id,
                    step_idx,
                    "create_purchase_requisition",
                    pr_args,
                    lambda r: f"{r['pr_number']} dibuat otomatis.",
                )

                po_args = DraftPurchaseOrderArgs(
                    pr_id=pr_res["pr_id"],
                    supplier_id=best_sup["supplier_id"],
                    delivery_location_id=delivery_loc_id,
                    items=[POItemArg(product_id=target["product_id"], qty=needed_qty)],
                    reasoning=(
                        f"Stok {target['product_name']} di {target['branch_name']} tersisa {target['on_hand']} unit "
                        f"(ROP {fc['rop']}, estimasi habis {fc['days_to_stockout']} hari, lead time {best_sup['lead_time_days']} hari)."
                    ),
                    evidence=[
                        {"tool": "forecast_demand", "summary": f"rata-rata {fc['avg_daily']} unit/hari, 28 hari"},
                        {"tool": "get_supplier_options", "summary": f"{best_sup['supplier_name']} skor {best_sup['score']}"},
                    ],
                    run_id=run_id,
                    idempotency_key=f"run-{run_id}-po-{best_sup['supplier_id']}",
                ).model_dump()
                step_idx, approval_info = _emit_tool_pair(
                    db,
                    run_id,
                    step_idx,
                    "draft_purchase_order",
                    po_args,
                    lambda r: f"Draft PO total Rp{r['total']:,} siap, menunggu persetujuan manajer.",
                )
                approval_title = f"PO ke {best_sup['supplier_name']}, 1 SKU ({target['product_name']})"

            # --- Subtask 5: Pause at Approval Gate ---
            record_and_emit_step(db, run_id, step_idx, "step.started", {"subtask_id": "st-5", "title": subtasks[4]["title"]})
            step_idx += 1

            run.status = RunStatus.waiting_approval.value
            run.summary = f"Menunggu persetujuan manajer untuk: {approval_title}"
            record_and_emit_step(
                db,
                run_id,
                step_idx,
                "approval.required",
                {
                    "approval_id": approval_info["approval_id"],
                    "title": approval_title,
                    "risk": approval_risk,
                },
            )
            db.commit()

        except Exception as exc:
            db.rollback()
            run = db.get(AgentRun, run_id)
            if run:
                run.status = RunStatus.failed.value
                run.summary = str(exc)
                record_and_emit_step(
                    db,
                    run_id,
                    999,
                    "run.failed",
                    {"code": "ORCHESTRATOR_ERROR", "message": str(exc)},
                )
                db.commit()
