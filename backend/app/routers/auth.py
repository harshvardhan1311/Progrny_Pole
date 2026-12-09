"""Authentication and session endpoints."""
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..models import User
from ..schemas import LoginRequest
from ..security import create_token, hash_secret, require_role, verify_secret

router = APIRouter(prefix="/api/auth", tags=["authentication"])


def _cookie_options(request: Request) -> dict:
    forwarded = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    scheme = forwarded or request.url.scheme
    secure = settings.session_cookie_secure or scheme == "https"
    # Cross-origin browser sessions (Firebase frontend -> external API) require SameSite=None + Secure.
    samesite = "none" if secure else settings.session_cookie_samesite
    return {
        "key": settings.session_cookie_name,
        "httponly": True,
        "secure": secure,
        "samesite": samesite,
        "path": "/",
    }


def _set_session_cookie(request: Request, response: Response, token: str) -> None:
    response.set_cookie(
        value=token,
        max_age=settings.token_ttl_hours * 3600,
        **_cookie_options(request),
    )


@router.post("/login")
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    user = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    if not user or not user.active or not verify_secret(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_token(user)
    _set_session_cookie(request, response, token)
    return {
        "token": token,
        "user": {"email": user.email, "name": user.name, "role": user.role, "farm_id": user.farm_id},
    }


@router.post("/logout")
def logout(request: Request, response: Response) -> dict:
    response.delete_cookie(**_cookie_options(request))
    return {"logged_out": True}


@router.get("/me")
def me(user: dict = Depends(require_role())) -> dict:
    return user


@router.post("/password")
def change_password(payload: dict, user: dict = Depends(require_role()), db: Session = Depends(get_db)) -> dict:
    current = payload.get("current_password", "")
    new = payload.get("new_password", "")
    if len(new) < 12:
        raise HTTPException(status_code=422, detail="New password must be at least 12 characters")
    account = db.query(User).filter(User.email == user["email"]).first()
    if not verify_secret(current, account.password_hash):
        raise HTTPException(status_code=401, detail="Current password is incorrect")
    account.password_hash = hash_secret(new)
    db.commit()
    return {"changed": True}
