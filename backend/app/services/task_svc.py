from datetime import timedelta
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.enums import CompletionReason, FieldTaskStatus, RunStatus
from app.models.agent import AgentRun, FieldTask
from app.models.master import User
from app.models.ops import Notification
from app.services.sse_hub import record_and_emit_event
from app.utils import new_uuid, now_utc


def notify_role(
    db: Session,
    role: str,
    message: str,
    *,
    branch_id: str | None = None,
) -> list[Notification]:
    stmt = select(User).where(User.role == role, User.is_active.is_(True))
    if role == "store_staff" and branch_id:
        stmt = stmt.where(User.branch_id == branch_id)
    users = db.execute(stmt).scalars().all()
    created: list[Notification] = []
    for u in users:
        n = Notification(id=new_uuid(), user_id=u.id, message=message, created_at=now_utc())
        db.add(n)
        created.append(n)
    return created


def create_field_task(
    db: Session,
    *,
    run_id: str,
    action_id: str | None,
    assignee_role: str,
    branch_id: str | None,
    task_type: str,
    ref_type: str,
    ref_id: str | None,
    due_hours: int = 24,
    message: str | None = None,
) -> FieldTask:
    task = FieldTask(
        id=new_uuid(),
        run_id=run_id,
        action_id=action_id,
        assignee_role=assignee_role,
        branch_id=branch_id,
        type=task_type,
        ref_type=ref_type,
        ref_id=ref_id,
        status=FieldTaskStatus.open.value,
        due_at=now_utc() + timedelta(hours=due_hours),
    )
    db.add(task)
    db.flush()
    if message:
        notify_role(db, assignee_role, message, branch_id=branch_id)
    return task


def check_and_finalize_run(db: Session, run_id: str | None) -> bool:
    """If all field tasks for the executing run are closed, mark run completed (all_done)."""
    if not run_id:
        return False
    run = db.get(AgentRun, run_id)
    if not run or run.status != RunStatus.executing.value:
        return False

    open_count = db.execute(
        select(func.count(FieldTask.id)).where(
            FieldTask.run_id == run_id,
            FieldTask.status == FieldTaskStatus.open.value,
        )
    ).scalar_one()

    if open_count == 0:
        run.status = RunStatus.completed.value
        run.completion_reason = CompletionReason.all_done.value
        run.finished_at = now_utc()
        run.summary = (run.summary or "Siklus selesai") + " — Semua tugas lapangan selesai."
        record_and_emit_event(
            db,
            run.id,
            "run.completed",
            {"completion_reason": run.completion_reason, "summary": run.summary},
            division="manager",
            result_summary="Semua tugas lapangan selesai; run ditutup otomatis.",
        )
        from app.services.telegram_svc import send_final_report_for_run
        send_final_report_for_run(db, run)
        return True
    return False


def complete_task_and_check_run(db: Session, task: FieldTask, user: User) -> bool:
    task.status = FieldTaskStatus.done.value
    task.done_by = user.id
    task.done_at = now_utc()
    db.flush()

    record_and_emit_event(
        db,
        task.run_id,
        "task.completed",
        {"task_id": task.id, "type": task.type, "done_by": user.id},
        division="store" if user.role == "store_staff" else "warehouse",
        result_summary=f"Tugas {task.type} diselesaikan oleh {user.name}.",
    )
    return check_and_finalize_run(db, task.run_id)


def complete_matching_field_task(
    db: Session,
    *,
    task_type: str,
    ref_id: str,
    user: User,
) -> FieldTask | None:
    task = db.execute(
        select(FieldTask).where(
            FieldTask.type == task_type,
            FieldTask.ref_id == ref_id,
            FieldTask.status == FieldTaskStatus.open.value,
        )
    ).scalars().first()
    if not task:
        return None
    complete_task_and_check_run(db, task, user)
    return task
