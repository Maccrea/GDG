import asyncio
import os
from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.enums import CompletionReason, FieldTaskStatus, RunStatus, TelegramKind
from app.exceptions import AppError
from app.models.agent import AgentRun, AgentStep, BriefItem, DivisionReport, FieldTask, PendingAction
from app.models.master import Branch, Category, Product, User
from app.schemas.agent import AgentRunCreateIn
from app.security import get_current_user, require_role
from app.services.agent_orchestrator import create_run_with_snapshot, run_multi_agent_pipeline
from app.services.approval_svc import serialize_approval
from app.services.audit import log_audit
from app.services.sse_hub import TERMINAL_EVENTS, format_sse_frame, record_and_emit_event, sse_hub
from app.services.telegram_svc import send_final_report_for_run, send_telegram_message
from app.tools.registry import AGENT_DEFINITIONS
from app.utils import now_utc, paginate_meta, to_iso_wib

router = APIRouter(tags=["Agent AI, SSE & Brief"])


@router.post("/agent/runs", status_code=status.HTTP_202_ACCEPTED)
async def create_agent_run(
    body: AgentRunCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    run, snap = create_run_with_snapshot(
        db,
        goal=body.goal.strip(),
        trigger=body.trigger,
        scope=body.scope.model_dump() if body.scope else None,
        user=current_user,
    )
    if os.getenv("VERCEL"):
        await run_multi_agent_pipeline(run.id, step_delay=0.0)
        db.refresh(run)
    else:
        asyncio.create_task(run_multi_agent_pipeline(run.id))
    return {"run_id": run.id, "snapshot_id": snap.id, "status": run.status}


@router.get("/agent/runs")
def list_agent_runs(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager", "inventory_staff", "procurement_staff")),
):
    rows = db.execute(select(AgentRun).order_by(AgentRun.created_at.desc())).scalars().all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {
        "data": [
            {
                "id": r.id,
                "snapshot_id": r.snapshot_id,
                "goal": r.goal,
                "trigger": r.trigger,
                "status": r.status,
                "completion_reason": r.completion_reason,
                "started_by": r.started_by,
                "summary": r.summary,
                "created_at": to_iso_wib(r.created_at),
                "finished_at": to_iso_wib(r.finished_at),
            }
            for r in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/agent/runs/{run_id}")
def get_agent_run_detail(
    run_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    run = db.get(AgentRun, run_id)
    if not run:
        raise AppError("NOT_FOUND", "Agent run tidak ditemukan", status_code=404)

    steps = db.execute(select(AgentStep).where(AgentStep.run_id == run_id).order_by(AgentStep.created_at.asc())).scalars().all()
    reports = db.execute(select(DivisionReport).where(DivisionReport.run_id == run_id)).scalars().all()
    approvals = db.execute(select(PendingAction).where(PendingAction.run_id == run_id)).scalars().all()

    return {
        "id": run.id,
        "snapshot_id": run.snapshot_id,
        "status": run.status,
        "completion_reason": run.completion_reason,
        "goal": run.goal,
        "trigger": run.trigger,
        "summary": run.summary,
        "steps": [
            {
                "id": s.id,
                "division": s.division,
                "tool": s.tool,
                "args_json": s.args_json,
                "result_summary": s.result_summary,
                "ok": s.ok,
                "duration_ms": s.duration_ms,
                "created_at": to_iso_wib(s.created_at),
            }
            for s in steps
        ],
        "division_reports_count": len(reports),
        "pending_approvals": [serialize_approval(pa) for pa in approvals],
        "created_at": to_iso_wib(run.created_at),
        "finished_at": to_iso_wib(run.finished_at),
    }


@router.get("/agent/runs/{run_id}/divisions")
def get_run_divisions(
    run_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    if not db.get(AgentRun, run_id):
        raise AppError("NOT_FOUND", "Agent run tidak ditemukan", status_code=404)
    reports = db.execute(select(DivisionReport).where(DivisionReport.run_id == run_id)).scalars().all()
    grouped: dict[str, list[dict]] = {"inventory": [], "warehouse": [], "procurement": [], "store": []}
    for r in reports:
        grouped.setdefault(r.division, []).append(
            {
                "id": r.id,
                "product_id": r.product_id,
                "branch_id": r.branch_id,
                "findings_json": r.findings_json,
                "evidence_json": r.evidence_json,
            }
        )
    return {"run_id": run_id, "divisions": grouped}


@router.get("/agent/runs/{run_id}/stream")
async def stream_agent_run(
    run_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    run = db.get(AgentRun, run_id)
    if not run:
        raise AppError("NOT_FOUND", "Agent run tidak ditemukan", status_code=404)

    queue = sse_hub.subscribe(run_id)
    existing_steps = db.execute(
        select(AgentStep).where(AgentStep.run_id == run_id).order_by(AgentStep.created_at.asc())
    ).scalars().all()
    initial_frames = [(s.tool, s.args_json) for s in existing_steps]
    initial_status = run.status

    async def event_generator():
        try:
            seen_ids: set[str] = set()
            for ev_name, payload in initial_frames:
                sid = payload.get("step_id")
                if sid:
                    seen_ids.add(sid)
                yield format_sse_frame(ev_name, payload)
            if initial_status in (RunStatus.completed.value, RunStatus.failed.value, RunStatus.cancelled.value):
                return
            if os.getenv("VERCEL") and initial_status == RunStatus.waiting_approval.value:
                return
            while True:
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=15.0)
                    ev_name = item["event"]
                    payload = item["data"]
                    sid = payload.get("step_id")
                    if sid and sid in seen_ids:
                        continue
                    if sid:
                        seen_ids.add(sid)
                    yield format_sse_frame(ev_name, payload)
                    if ev_name in TERMINAL_EVENTS:
                        break
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            sse_hub.unsubscribe(run_id, queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive"},
    )


@router.post("/agent/runs/{run_id}/cancel")
def cancel_agent_run(
    run_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    run = db.get(AgentRun, run_id)
    if not run:
        raise AppError("NOT_FOUND", "Agent run tidak ditemukan", status_code=404)
    if run.status in (RunStatus.completed.value, RunStatus.failed.value, RunStatus.cancelled.value):
        return {"status": run.status}

    run.status = RunStatus.cancelled.value
    run.finished_at = now_utc()
    record_and_emit_event(db, run_id, "run.cancelled", {"cancelled_by": current_user.id}, division="manager", result_summary="Run dibatalkan manajer.")
    db.commit()
    return {"status": run.status}


@router.post("/agent/runs/{run_id}/close")
def close_agent_run(
    run_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    run = db.get(AgentRun, run_id)
    if not run:
        raise AppError("NOT_FOUND", "Agent run tidak ditemukan", status_code=404)

    open_tasks = db.execute(
        select(FieldTask).where(FieldTask.run_id == run_id, FieldTask.status == FieldTaskStatus.open.value)
    ).scalars().all()
    for t in open_tasks:
        t.status = FieldTaskStatus.expired.value

    run.status = RunStatus.completed.value
    run.completion_reason = CompletionReason.closed_by_manager.value
    run.finished_at = now_utc()
    run.summary = f"Run ditutup manual oleh {current_user.name}. {len(open_tasks)} tugas terbuka diubah ke expired."

    record_and_emit_event(
        db, run_id, "run.completed",
        {"completion_reason": run.completion_reason, "expired_tasks": len(open_tasks), "summary": run.summary},
        division="manager", result_summary=run.summary,
    )
    tg_log = send_final_report_for_run(db, run)
    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="close_agent_run",
        entity="agent_run",
        entity_id=run.id,
        meta_json={"expired_tasks": len(open_tasks), "telegram_status": tg_log.status},
        run_id=run.id,
    )
    db.commit()
    return {
        "id": run.id,
        "status": run.status,
        "completion_reason": run.completion_reason,
        "expired_tasks": len(open_tasks),
        "telegram_status": tg_log.status,
    }


@router.get("/agents")
def list_agents(_: User = Depends(get_current_user)):
    return {"data": AGENT_DEFINITIONS}


@router.get("/briefs/{run_id}")
def get_brief_by_run(
    run_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager", "procurement_staff")),
):
    run = db.get(AgentRun, run_id)
    if not run:
        raise AppError("NOT_FOUND", "Agent run tidak ditemukan", status_code=404)

    items = db.execute(select(BriefItem).where(BriefItem.run_id == run_id)).scalars().all()
    cats = {c.id: c.name for c in db.execute(select(Category)).scalars().all()}
    prods = {p.id: p.name for p in db.execute(select(Product)).scalars().all()}
    branches = {b.id: b.name for b in db.execute(select(Branch)).scalars().all()}

    by_category: dict[str, list[dict]] = {}
    conflicts: list[dict] = []
    for bi in items:
        row = {
            "id": bi.id,
            "product_id": bi.product_id,
            "product_name": prods.get(bi.product_id, ""),
            "branch_id": bi.branch_id,
            "branch_name": branches.get(bi.branch_id, ""),
            "category_id": bi.category_id,
            "category_name": cats.get(bi.category_id, ""),
            "conflict": bi.conflict,
            "conflict_note": bi.conflict_note,
            "plan_json": bi.plan_json,
            "evidence_json": bi.evidence_json,
        }
        by_category.setdefault(row["category_name"] or bi.category_id, []).append(row)
        if bi.conflict:
            conflicts.append(row)

    return {
        "run_id": run_id,
        "snapshot_id": run.snapshot_id,
        "total_items": len(items),
        "conflicts_count": len(conflicts),
        "by_category": by_category,
        "conflicts": conflicts,
    }


@router.get("/briefs/items/{item_id}")
def get_brief_item_detail(
    item_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager", "procurement_staff")),
):
    bi = db.get(BriefItem, item_id)
    if not bi:
        raise AppError("NOT_FOUND", "Brief item tidak ditemukan", status_code=404)
    return {
        "id": bi.id,
        "run_id": bi.run_id,
        "product_id": bi.product_id,
        "branch_id": bi.branch_id,
        "category_id": bi.category_id,
        "conflict": bi.conflict,
        "conflict_note": bi.conflict_note,
        "plan_json": bi.plan_json,
        "evidence_json": bi.evidence_json,
    }


@router.post("/briefs/{run_id}/telegram")
def send_brief_to_telegram(
    run_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager", "procurement_staff")),
):
    run = db.get(AgentRun, run_id)
    if not run:
        raise AppError("NOT_FOUND", "Agent run tidak ditemukan", status_code=404)

    items = db.execute(select(BriefItem).where(BriefItem.run_id == run_id)).scalars().all()
    conflicts = sum(1 for bi in items if bi.conflict)
    msg = (
        f"[JagaRak Brief Ringkasan]\n"
        f"Run: {run.id[:8]} | Status: {run.status}\n"
        f"Total item brief: {len(items)} | Konflik: {conflicts}\n"
        f"Dikirim oleh: {current_user.name}"
    )
    tg_log = send_telegram_message(db, kind=TelegramKind.brief_summary.value, message=msg, run_id=run_id)
    db.commit()
    return {"telegram_log_id": tg_log.id, "status": tg_log.status, "error": tg_log.error}
