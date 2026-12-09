"""Password hashing, signed session tokens and role-based access control."""
import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import User

ROLE_HIERARCHY = {"farmer": 0, "technical_operator": 1, "administrator": 2}


def hash_secret(value: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", value.encode(), salt, 200_000)
    return f"pbkdf2_sha256$200000${salt.hex()}${digest.hex()}"


def verify_secret(value: str, encoded: str) -> bool:
    try:
        algorithm, rounds, salt_hex, digest_hex = encoded.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", value.encode(), bytes.fromhex(salt_hex), int(rounds))
        return hmac.compare_digest(digest.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def create_token(user: User) -> str:
    payload = {
        "sub": user.email,
        "role": user.role,
        "name": user.name,
        "exp": int(time.time() + settings.token_ttl_hours * 3600),
    }
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    signature = _b64(hmac.new(settings.jwt_secret.encode(), body.encode(), hashlib.sha256).digest())
    return f"{body}.{signature}"


def decode_token(token: str) -> dict:
    try:
        body, signature = token.split(".")
        expected = _b64(hmac.new(settings.jwt_secret.encode(), body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            raise ValueError("bad signature")
        payload = json.loads(_unb64(body))
        if payload.get("exp", 0) < time.time():
            raise ValueError("expired")
        return payload
    except (ValueError, KeyError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session") from exc


def extract_token(request: Request) -> str | None:
    auth = request.headers.get("authorization", "")
    if auth.startswith("Bearer "):
        return auth[7:]
    cookie = request.cookies.get(settings.session_cookie_name)
    return cookie or None


def require_role(minimum: str = "farmer"):
    def dependency(
        request: Request,
        db: Session = Depends(get_db),
    ) -> dict:
        token = extract_token(request)
        if not token:
            raise HTTPException(status_code=401, detail="Authentication required")
        payload = decode_token(token)
        if ROLE_HIERARCHY.get(payload.get("role", ""), -1) < ROLE_HIERARCHY[minimum]:
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        user = db.query(User).filter(User.email == payload["sub"], User.active.is_(True)).first()
        if not user:
            raise HTTPException(status_code=401, detail="Account unavailable")
        return {"email": user.email, "name": user.name, "role": user.role, "farm_id": user.farm_id}

    return dependency


CurrentUser = Annotated[dict, Depends(require_role())]
