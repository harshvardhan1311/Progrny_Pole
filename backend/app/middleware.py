"""Simple fixed-window rate limiting for the HTTP API.

This in-process limiter protects a single API process. A multi-worker or
multi-container deployment should replace it with a shared store such as Redis.
"""
import threading
import time
from collections import defaultdict, deque
from typing import Iterable

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(
        self,
        app,
        limit: int = 300,
        window_seconds: int = 60,
        exempt_paths: Iterable[str] = (),
        trust_proxy_headers: bool = False,
    ) -> None:
        super().__init__(app)
        self.limit = max(1, int(limit))
        self.window = max(1, int(window_seconds))
        self.exempt = {path for path in exempt_paths if path}
        self.trust_proxy_headers = trust_proxy_headers
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if path in self.exempt or path.startswith(("/media/", "/static/")):
            return await call_next(request)

        client = request.client.host if request.client else "unknown"
        if self.trust_proxy_headers:
            forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
            if forwarded:
                client = forwarded
        now = time.monotonic()
        with self._lock:
            hits = self._hits[client]
            while hits and now - hits[0] >= self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                retry_after = max(1, int(self.window - (now - hits[0])))
                return JSONResponse(
                    {"detail": "Rate limit exceeded"},
                    status_code=429,
                    headers={"Retry-After": str(retry_after)},
                )
            hits.append(now)
            remaining = self.limit - len(hits)
        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(self.limit)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        return response
