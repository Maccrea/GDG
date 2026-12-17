import asyncio
import json
from typing import Any
from sqlalchemy.orm import Session
from app.models.agent import AgentStep
from app.utils import new_uuid, now_wib, to_iso_wib

TERMINAL_EVENTS = {"run.completed", "run.failed", "run.cancelled"}


class SSEHub:
    def __init__(self) -> None:
        self._subscribers: dict[str, list[tuple[asyncio.AbstractEventLoop, asyncio.Queue]]] = {}

    def subscribe(self, run_id: str) -> asyncio.Queue:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue = asyncio.Queue()
        self._subscribers.setdefault(run_id, []).append((loop, queue))
        return queue

    def unsubscribe(self, run_id: str, queue: asyncio.Queue) -> None:
        subs = self._subscribers.get(run_id, [])
        self._subscribers[run_id] = [(lp, q) for lp, q in subs if q is not queue]
        if not self._subscribers[run_id]:
            self._subscribers.pop(run_id, None)

    def publish(self, run_id: str, event_name: str, payload: dict[str, Any]) -> None:
        subs = list(self._subscribers.get(run_id, []))
        item = {"event": event_name, "data": payload}
        for loop, queue in subs:
            if not loop.is_closed():
                loop.call_soon_threadsafe(queue.put_nowait, item)


sse_hub = SSEHub()


def record_and_emit_step(
    db: Session,
    run_id: str,
    step_index: int,
    event_type: str,
    data: dict[str, Any],
) -> AgentStep:
    step_id = new_uuid()
    ts = to_iso_wib(now_wib()) or ""
    envelope = {
        "run_id": run_id,
        "step_id": step_id,
        "ts": ts,
        **data,
    }
    step = AgentStep(
        id=step_id,
        run_id=run_id,
        step_index=step_index,
        event_type=event_type,
        payload=envelope,
        created_at=now_wib(),
    )
    db.add(step)
    db.flush()
    sse_hub.publish(run_id, event_type, envelope)
    return step


def format_sse_frame(event_name: str, data: dict[str, Any]) -> str:
    return f"event: {event_name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
