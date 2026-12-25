import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.config import get_settings
from app.enums import TelegramKind, TelegramStatus
from app.exceptions import AppError
from app.models.agent import AgentRun
from app.models.ops import TelegramLog, TelegramSetting
from app.services.sse_hub import record_and_emit_event
from app.utils import new_uuid, now_utc


def get_or_create_telegram_settings(db: Session) -> TelegramSetting:
    row = db.execute(select(TelegramSetting)).scalars().first()
    if row is None:
        row = TelegramSetting(id="tg-default", chat_id="", is_enabled=False)
        db.add(row)
        db.flush()
    return row


def _deliver_via_bot_api(token: str, chat_id: str, message: str) -> tuple[str, str | None]:
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    try:
        res = httpx.post(url, json={"chat_id": chat_id, "text": message}, timeout=5.0)
        if res.status_code == 200 and res.json().get("ok"):
            return TelegramStatus.sent.value, None
        return TelegramStatus.failed.value, f"Telegram API HTTP {res.status_code}: {res.text[:200]}"
    except Exception as exc:
        return TelegramStatus.failed.value, str(exc)[:300]


def send_telegram_message(
    db: Session,
    *,
    kind: str,
    message: str,
    run_id: str | None = None,
) -> TelegramLog:
    """
    Gracefully send a Telegram notification. Network or config errors NEVER
    raise or roll back `agent_runs` — failures are persisted as `status='failed'`
    and can be retried via POST /telegram/logs/{id}/resend.
    """
    settings = get_settings()
    tg_cfg = get_or_create_telegram_settings(db)
    token = settings.telegram_bot_token.strip()
    chat_id = (tg_cfg.chat_id or settings.telegram_chat_id).strip()

    now = now_utc()
    if not tg_cfg.is_enabled and not (token and chat_id):
        status_val, err_val = TelegramStatus.skipped.value, "Telegram disabled or token/chat_id not configured"
    elif not token or not chat_id:
        status_val, err_val = TelegramStatus.skipped.value, "TELEGRAM_BOT_TOKEN atau chat_id belum diisi"
    else:
        status_val, err_val = _deliver_via_bot_api(token, chat_id, message)

    log = TelegramLog(
        id=new_uuid(),
        run_id=run_id,
        kind=kind,
        message=message,
        status=status_val,
        attempts=1,
        error=err_val,
        sent_at=now if status_val == TelegramStatus.sent.value else None,
    )
    db.add(log)
    db.flush()

    if run_id:
        record_and_emit_event(
            db,
            run_id,
            "telegram.sent",
            {"status": status_val, "kind": kind, "telegram_log_id": log.id},
            division="manager",
            result_summary=f"Telegram ({kind}): {status_val}",
        )
    return log


def resend_telegram_log(db: Session, log_id: str) -> TelegramLog:
    log = db.get(TelegramLog, log_id)
    if not log:
        raise AppError("NOT_FOUND", "Telegram log tidak ditemukan", status_code=404)

    settings = get_settings()
    tg_cfg = get_or_create_telegram_settings(db)
    token = settings.telegram_bot_token.strip()
    chat_id = (tg_cfg.chat_id or settings.telegram_chat_id).strip()

    log.attempts += 1
    if not token or not chat_id:
        log.status = TelegramStatus.skipped.value
        log.error = "TELEGRAM_BOT_TOKEN atau chat_id belum diisi"
    else:
        status_val, err_val = _deliver_via_bot_api(token, chat_id, log.message)
        log.status = status_val
        log.error = err_val
        if status_val == TelegramStatus.sent.value:
            log.sent_at = now_utc()
    db.flush()
    return log


def send_final_report_for_run(db: Session, run: AgentRun) -> TelegramLog:
    msg = (
        f"[JagaRak Laporan Akhir]\n"
        f"Run ID: {run.id[:8]}\n"
        f"Status: {run.status} ({run.completion_reason or 'selesai'})\n"
        f"Ringkasan: {run.summary or '-'}"
    )
    return send_telegram_message(db, kind=TelegramKind.final_report.value, message=msg, run_id=run.id)
