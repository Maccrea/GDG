from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.agent import FieldTask
from app.models.inventory import Inventory
from app.models.master import Location, User
from app.models.ops import Notification
from app.security import get_current_user
from app.services.audit import log_audit
from app.services.inventory_svc import apply_stock_change
from app.services.task_svc import complete_task_and_check_run
from app.utils import now_utc, paginate_meta, to_iso_wib

router = APIRouter(tags=["Tasks & Notifications"])


def _serialize_task(t: FieldTask) -> dict:
    return {
        "id": t.id,
        "run_id": t.run_id,
        "action_id": t.action_id,
        "assignee_role": t.assignee_role,
        "branch_id": t.branch_id,
        "type": t.type,
        "ref_type": t.ref_type,
        "ref_id": t.ref_id,
        "status": t.status,
        "due_at": to_iso_wib(t.due_at),
        "done_by": t.done_by,
        "done_at": to_iso_wib(t.done_at),
    }


@router.get("/me/tasks")
def list_my_tasks(
    status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = select(FieldTask).where(FieldTask.assignee_role == current_user.role)
    if current_user.role == "store_staff" and current_user.branch_id:
        stmt = stmt.where(FieldTask.branch_id == current_user.branch_id)
    if status:
        stmt = stmt.where(FieldTask.status == status)

    rows = db.execute(stmt.order_by(FieldTask.due_at.asc())).scalars().all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {"data": [_serialize_task(t) for t in sliced], "meta": paginate_meta(page, limit, total)}


@router.post("/tasks/{task_id}/complete")
def complete_task(
    task_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    task = db.get(FieldTask, task_id)
    if not task:
        raise AppError("NOT_FOUND", "Tugas lapangan tidak ditemukan", status_code=404)
    if task.assignee_role != current_user.role:
        raise AppError("FORBIDDEN", "Peran tidak berwenang", status_code=403)
    if current_user.role == "store_staff" and task.branch_id and task.branch_id != current_user.branch_id:
        raise AppError("FORBIDDEN", "Peran tidak berwenang", status_code=403)
    if task.status != "open":
        raise AppError("CONFLICT", f"Tugas sudah berstatus '{task.status}'", status_code=409)

    extra: dict = {}
    if task.type == "fill_shelf" and task.ref_id and task.branch_id:
        # Execute backroom -> shelf movement when store staff finishes fill_shelf task
        back_loc = db.execute(
            select(Location).where(Location.branch_id == task.branch_id, Location.type == "backroom")
        ).scalar_one_or_none()
        shelf_loc = db.execute(
            select(Location).where(Location.branch_id == task.branch_id, Location.type == "shelf")
        ).scalar_one_or_none()
        if back_loc and shelf_loc:
            back_inv = db.execute(
                select(Inventory).where(Inventory.product_id == task.ref_id, Inventory.location_id == back_loc.id)
            ).scalar_one_or_none()
            move_qty = min(24, back_inv.on_hand) if (back_inv and back_inv.on_hand > 0) else 0
            if move_qty > 0:
                apply_stock_change(
                    db,
                    product_id=task.ref_id,
                    location_id=back_loc.id,
                    qty_delta=-move_qty,
                    movement_type="replenish",
                    ref_type="field_task",
                    ref_id=task.id,
                    actor_type="user",
                    actor_id=current_user.id,
                )
                apply_stock_change(
                    db,
                    product_id=task.ref_id,
                    location_id=shelf_loc.id,
                    qty_delta=move_qty,
                    movement_type="replenish",
                    ref_type="field_task",
                    ref_id=task.id,
                    actor_type="user",
                    actor_id=current_user.id,
                )
            extra["moved_qty"] = move_qty

    run_completed = complete_task_and_check_run(db, task, current_user)
    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="complete_field_task",
        entity="field_task",
        entity_id=task.id,
        meta_json={"type": task.type, "run_completed": run_completed, **extra},
        run_id=task.run_id,
    )
    db.commit()
    return {"task": _serialize_task(task), "run_completed": run_completed, **extra}


@router.get("/notifications")
def list_notifications(
    unread_only: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = select(Notification).where(Notification.user_id == current_user.id)
    if unread_only:
        stmt = stmt.where(Notification.read_at.is_(None))
    rows = db.execute(stmt.order_by(Notification.created_at.desc())).scalars().all()
    return {
        "data": [
            {
                "id": n.id,
                "message": n.message,
                "read_at": to_iso_wib(n.read_at),
                "created_at": to_iso_wib(n.created_at),
            }
            for n in rows
        ]
    }


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    n = db.get(Notification, notification_id)
    if not n or n.user_id != current_user.id:
        raise AppError("NOT_FOUND", "Notifikasi tidak ditemukan", status_code=404)
    n.read_at = now_utc()
    db.commit()
    return {"id": n.id, "read_at": to_iso_wib(n.read_at)}
