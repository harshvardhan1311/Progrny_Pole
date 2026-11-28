import os
import tempfile

os.environ["DEMO_MODE"] = "true"
os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(tempfile.gettempdir(), "progeny-test.db")
os.environ["JWT_SECRET"] = "test-secret"

import pytest
from fastapi.testclient import TestClient

if os.path.exists(os.path.join(tempfile.gettempdir(), "progeny-test.db")):
    os.remove(os.path.join(tempfile.gettempdir(), "progeny-test.db"))

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="module")
def admin_token(client):
    response = client.post("/api/auth/login", json={"email": "admin@progeny.local", "password": "DemoPass123!"})
    assert response.status_code == 200, response.text
    return response.json()["token"]


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}
