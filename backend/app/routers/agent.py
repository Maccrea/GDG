import asyncio
from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.enums import RunStatus
from app.exceptions import AppError
from app.models.agent import AgentRun, AgentStep, PendingAction
from app.models.master import User
from app.schemas.agent import AgentRunCreateIn
from app.security import get_current_user
from app.services.agent_orchestrator import run_agent_orchestrator
from app.services.approval_svc import serialize_approval
from app.services.sse_hub import TERMINAL_EVENTS, format_sse_frame, sse_hub
from app.utils import now_wib, paginate_meta, to_iso_wib

router = APIRouter(prefix="/agent", tags=["Agent AI & SSE"])


@router.post("/runs", status_code=status.HTTP_202_ACCEPTED)
async def create_agent_run(
    body: AgentRunCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = AgentRun(
        goal=body.goal.strip(),
        trigger=body.trigger,
        scope=body.scope.model_dump() if body.scope else None,
        status=RunStatus.queued.value,
        created_by=current_user.name,
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    asyncio.create_task(run_agent_orchestrator(run.id))
    return {"run_id": run.id, "status": run.status}


@router.get("/runs")
def list_agent_runs(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    rows = db.execute(select(AgentRun).order_by(AgentRun.created_at.desc())).scalars().all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {
        "data": [
            {
                "id": r.id,
                "goal": r.goal,
                "trigger": r.trigger,
                "status": r.status,
                "summary": r.summary,
                "created_by": r.created_by,
                "created_at": to_iso_wib(r.created_at),
                "completed_at": to_iso_wib(r.completed_at),
            }
            for r in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/runs/{run_id}")
def get_agent_run_detail(
    run_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    run = db.get(AgentRun, run_id)
    if not run:
        raise AppError("NOT_FOUND", "Agent run tidak ditemukan", status_code=404)

    steps = db.execute(
        select(AgentStep).where(AgentStep.run_id == run_id).order_by(AgentStep.step_index.asc())
    ).scalars().all()
    approvals = db.execute(
        select(PendingAction).where(PendingAction.run_id == run_id).order_by(PendingAction.created_at.desc())
    ).scalars().all()

    return {
        "id": run.id,
        "status": run.status,
        "goal": run.goal,
        "trigger": run.trigger,
        "summary": run.summary,
        "output_json": run.output_json,
        "steps": [
            {"id": s.id, "step_index": s.step_index, "event_type": s.event_type, "payload": s.payload}
            for s in steps
        ],
        "pending_approvals": [serialize_approval(pa).model_dump() for pa in approvals],
        "created_at": to_iso_wib(run.created_at),
        "completed_at": to_iso_wib(run.completed_at),
    }


@router.get("/runs/{run_id}/stream")
async def stream_agent_run(
    run_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    run = db.get(AgentRun, run_id)
    if not run:
        raise AppError("NOT_FOUND", "Agent run tidak ditemukan", status_code=404)

    # Subscribe before replaying persisted steps so no events are missed
    queue = sse_hub.subscribe(run_id)
    existing_steps = db.execute(
        select(AgentStep).where(AgentStep.run_id == run_id).order_by(AgentStep.step_index.asc())
    ).scalars().all()
    initial_frames = [(s.event_type, s.payload) for s in existing_steps]
    initial_status = run.status

    async def event_generator():
        try:
            seen_step_ids: set[str] = set()
            for ev_name, payload in initial_frames:
                sid = payload.get("step_id")
                if sid:
                    seen_step_ids.add(sid)
                yield format_sse_frame(ev_name, payload)
                if ev_name in TERMINAL_EVENTS:
                    return

            if initial_status in (RunStatus.completed.value, RunStatus.failed.value, RunStatus.cancelled.value):
                return

            while True:
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=15.0)
                    ev_name = item["event"]
                    payload = item["data"]
                    sid = payload.get("step_id")
                    if sid and sid in seen_step_ids:
                        continue
                    if sid:
                        seen_step_ids.add(sid)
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


@router.post("/runs/{run_id}/cancel")
def cancel_agent_run(
    run_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    run = db.get(AgentRun, run_id)
    if not run:
        raise AppError("NOT_FOUND", "Agent run tidak ditemukan", status_code=404)
    if run.status in (RunStatus.completed.value, RunStatus.failed.value, RunStatus.cancelled.value):
        return {"status": run.status}

    run.status = RunStatus.cancelled.value
    run.completed_at = now_wib()
    db.commit()
    sse_hub.publish(run_id, "run.cancelled", {"run_id": run_id, "step_id": "cancel", "ts": to_iso_wib(now_wib())})
    return {"status": run.status}
