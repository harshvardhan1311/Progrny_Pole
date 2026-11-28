"""Thread-safe event bus used to push REST/MQTT changes to dashboard WebSockets."""
import asyncio
from typing import Any

_listeners: set[asyncio.Queue] = set()
_loop: asyncio.AbstractEventLoop | None = None


def bind(loop: asyncio.AbstractEventLoop) -> None:
    global _loop
    _loop = loop


def publish(event: dict[str, Any]) -> None:
    """Safe to call from sync endpoints and adapter threads."""
    if _loop is None:
        return
    for queue in tuple(_listeners):
        _loop.call_soon_threadsafe(queue.put_nowait, event)


def subscribe() -> asyncio.Queue:
    queue: asyncio.Queue = asyncio.Queue(maxsize=200)
    _listeners.add(queue)
    return queue


def unsubscribe(queue: asyncio.Queue) -> None:
    _listeners.discard(queue)
