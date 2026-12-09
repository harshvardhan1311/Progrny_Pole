"""Authentication and session endpoints."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import User
from ..schemas import LoginRequest
from ..security import create_token, hash_secret, require_role, verify_secret

router = APIRouter(prefix="/api/auth", tags=["authentication"])


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> dict:
    user = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    if not user or not user.active or not verify_secret(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {
        "token": create_token(user),
        "user": {"email": user.email, "name": user.name, "role": user.role, "farm_id": user.farm_id},
    }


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
