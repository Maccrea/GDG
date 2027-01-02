from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.agent import PendingAction
from app.models.master import User
from app.schemas.approvals import ApproveIn, ModifyIn, RejectIn
from app.security import can_decide, require_role
from app.services.approval_svc import approve_or_modify_action, reject_action, serialize_approval
from app.utils import paginate_meta

router = APIRouter(prefix="/approvals", tags=["Approvals"])


def _payload_dict(pa: PendingAction) -> dict:
    return pa.payload_json if isinstance(pa.payload_json, dict) else {}


@router.get("")
def list_approvals(
    status: str | None = Query(default=None),
    run_id: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager", "procurement_staff")),
):
    stmt = select(PendingAction)
    if status:
        stmt = stmt.where(PendingAction.status == status)
    if run_id:
        stmt = stmt.where(PendingAction.run_id == run_id)

    rows = db.execute(stmt.order_by(PendingAction.expires_at.desc())).scalars().all()
    if current_user.role == "procurement_staff":
        rows = [pa for pa in rows if can_decide(current_user.role, pa.action_type, _payload_dict(pa))]

    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {"data": [serialize_approval(pa) for pa in sliced], "meta": paginate_meta(page, limit, total)}


@router.get("/{approval_id}")
def get_approval(
    approval_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager", "procurement_staff")),
):
    pa = db.get(PendingAction, approval_id)
    if not pa:
        raise AppError("NOT_FOUND", "Approval item tidak ditemukan", status_code=404)
    if current_user.role == "procurement_staff" and not can_decide(
        current_user.role, pa.action_type, _payload_dict(pa)
    ):
        raise AppError("FORBIDDEN", "Peran tidak berwenang", status_code=403)
    return serialize_approval(pa)


@router.post("/{approval_id}/approve")
def approve_item(
    approval_id: str,
    body: ApproveIn | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager", "procurement_staff")),
):
    pa = db.get(PendingAction, approval_id)
    if not pa:
        raise AppError("NOT_FOUND", "Approval item tidak ditemukan", status_code=404)
    pa, result = approve_or_modify_action(db, pa, current_user, note=body.note if body else None)
    return {"status": pa.status, "result": result, "approval": serialize_approval(pa)}


@router.post("/{approval_id}/modify")
def modify_item(
    approval_id: str,
    body: ModifyIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager", "procurement_staff")),
):
    pa = db.get(PendingAction, approval_id)
    if not pa:
        raise AppError("NOT_FOUND", "Approval item tidak ditemukan", status_code=404)
    pa, result = approve_or_modify_action(
        db, pa, current_user, modified_payload=body.payload, note=body.note
    )
    return {"status": pa.status, "result": result, "approval": serialize_approval(pa)}


@router.post("/{approval_id}/reject")
def reject_item(
    approval_id: str,
    body: RejectIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager", "procurement_staff")),
):
    pa = db.get(PendingAction, approval_id)
    if not pa:
        raise AppError("NOT_FOUND", "Approval item tidak ditemukan", status_code=404)
    reason = body.reason.strip()
    if not reason:
        raise AppError("VALIDATION_ERROR", "Alasan penolakan wajib diisi", status_code=422)
    pa = reject_action(db, pa, current_user, reason)
    return {"status": pa.status, "approval": serialize_approval(pa)}