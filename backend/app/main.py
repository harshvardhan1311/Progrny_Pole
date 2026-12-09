"""FastAPI application assembly for Project Progeny."""
import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import events
from .config import settings
from .db import Base, SessionLocal, engine
from .demo import seed_demo, tick
from .events import publish
from .hardware.registry import shutdown, startup
from .middleware import RateLimitMiddleware
from .models import User
from .routers import agriculture, analytics, auth, core, irrigation
from .security import decode_token, hash_secret

log = logging.getLogger("progeny")


def bootstrap() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if settings.demo_mode:
            seed_demo(db)
        if not db.query(User).first():
            db.add(User(
                email="admin@progeny.local", name="Administrator", role="administrator",
                password_hash=hash_secret("ChangeMe123!Progeny"),
            ))
            db.commit()
            log.warning("Bootstrap admin created. Change the password before deployment.")
    finally:
        db.close()


async def demo_loop() -> None:
    while True:
        await asyncio.sleep(settings.demo_interval_seconds)
        try:
            db = SessionLocal()
            try:
                await asyncio.to_thread(tick, db)
            finally:
                db.close()
        except Exception as exc:  # noqa: BLE001
            log.warning("Demo tick failed: %s", exc)


@asynccontextmanager
async def lifespan(app: FastAPI):
    events.bind(asyncio.get_running_loop())
    bootstrap()
    startup()
    task = asyncio.create_task(demo_loop()) if settings.demo_mode else None
    yield
    if task:
        task.cancel()
    shutdown()


app = FastAPI(
    title="Project Progeny API",
    description="Smart agro management and control platform. Telemetry values in examples are schema samples, not readings.",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    RateLimitMiddleware,
    limit=settings.rate_limit_per_minute,
    window_seconds=60,
    exempt_paths=settings.rate_limit_exempt,
    trust_proxy_headers=settings.trust_proxy_headers,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/media", StaticFiles(directory=settings.upload_dir), name="media")

for module in (auth, core, irrigation, agriculture, analytics):
    app.include_router(module.router)


@app.get("/health", tags=["system"])
def health() -> dict:
    return {"status": "ok", "demo_mode": settings.demo_mode, "version": "1.0.0"}


@app.websocket("/ws")
async def websocket_feed(socket: WebSocket) -> None:
    token = socket.cookies.get(settings.session_cookie_name, "")
    try:
        decode_token(token)
    except Exception:  # noqa: BLE001
        await socket.close(code=4401)
        return
    await socket.accept()
    queue = events.subscribe()
    try:
        while True:
            try:
                event = await asyncio.wait_for(queue.get(), timeout=20)
            except TimeoutError:
                event = {"type": "ping"}
            await socket.send_json(event)
    except WebSocketDisconnect:
        pass
    finally:
        events.unsubscribe(queue)
