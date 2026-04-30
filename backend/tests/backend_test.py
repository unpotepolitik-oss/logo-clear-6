"""Backend API tests for Atelier Visuel — auth, generations, files."""
import io
import os
import time
import uuid
import pytest
import requests
from PIL import Image

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://product-refiner-app.preview.emergentagent.com').rstrip('/')
ADMIN_EMAIL = "admin@atelier-visuel.com"
ADMIN_PASSWORD = "admin123"

session = requests.Session()


@pytest.fixture(scope="module")
def admin_token():
    r = session.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"Admin login failed: {r.status_code} {r.text}"
    data = r.json()
    assert "access_token" in data
    assert data["email"] == ADMIN_EMAIL
    return data["access_token"]


@pytest.fixture(scope="module")
def new_user():
    email = f"test_{uuid.uuid4().hex[:8]}@atelier-visuel.com"
    password = "test123456"
    r = session.post(f"{BASE_URL}/api/auth/register", json={"email": email, "password": password, "name": "Test User"})
    assert r.status_code == 200, f"Register failed: {r.status_code} {r.text}"
    data = r.json()
    return {"email": email, "password": password, "token": data["access_token"], "id": data["id"]}


# ---- Health ----
def test_health():
    r = session.get(f"{BASE_URL}/api/")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


# ---- Auth ----
def test_register_duplicate(new_user):
    r = session.post(f"{BASE_URL}/api/auth/register", json={"email": new_user["email"], "password": "abcdef", "name": "Dup"})
    assert r.status_code == 400
    assert "déjà" in r.json()["detail"].lower() or "existe" in r.json()["detail"].lower()


def test_login_admin(admin_token):
    assert admin_token is not None and len(admin_token) > 20


def test_login_wrong_password():
    r = session.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": "wrongpassword"})
    assert r.status_code == 401
    assert "incorrect" in r.json()["detail"].lower() or "identifiant" in r.json()["detail"].lower()


def test_me_with_bearer(admin_token):
    r = session.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {admin_token}"})
    assert r.status_code == 200
    assert r.json()["email"] == ADMIN_EMAIL


def test_me_without_auth():
    r = requests.get(f"{BASE_URL}/api/auth/me")
    assert r.status_code == 401


def test_logout():
    r = requests.post(f"{BASE_URL}/api/auth/logout")
    assert r.status_code == 200
    assert r.json()["ok"] is True


# ---- Generations validation ----
def _make_jpeg(size=(300, 300)) -> bytes:
    img = Image.new("RGB", size, color=(120, 80, 200))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=80)
    return buf.getvalue()


def test_generation_rejects_non_image(admin_token):
    files = {"file": ("test.txt", b"hello world this is not an image", "text/plain")}
    r = requests.post(f"{BASE_URL}/api/generations", headers={"Authorization": f"Bearer {admin_token}"}, files=files)
    assert r.status_code == 400
    assert "format" in r.json()["detail"].lower() or "supporté" in r.json()["detail"].lower()


def test_generation_rejects_unauth():
    files = {"file": ("test.jpg", _make_jpeg(), "image/jpeg")}
    r = requests.post(f"{BASE_URL}/api/generations", files=files)
    assert r.status_code == 401


def test_list_generations_empty_or_list(new_user):
    r = requests.get(f"{BASE_URL}/api/generations", headers={"Authorization": f"Bearer {new_user['token']}"})
    assert r.status_code == 200
    assert isinstance(r.json(), list)


# ---- Full generation flow (slow — calls Nano Banana) ----
@pytest.fixture(scope="module")
def generation(admin_token):
    files = {"file": ("product.jpg", _make_jpeg((512, 512)), "image/jpeg")}
    r = requests.post(
        f"{BASE_URL}/api/generations",
        headers={"Authorization": f"Bearer {admin_token}"},
        files=files,
        timeout=180,
    )
    assert r.status_code == 200, f"Generation failed: {r.status_code} {r.text[:300]}"
    return r.json()


def test_generation_response_shape(generation):
    assert "id" in generation
    assert "variants" in generation
    assert len(generation["variants"]) == 4
    keys = {v["key"] for v in generation["variants"]}
    assert keys == {"ghost_mannequin", "lifestyle", "recolor", "enhancement"}
    for v in generation["variants"]:
        assert v["status"] in {"done", "failed"}
        assert v["label"] in {"Mannequin fantôme", "Mise en scène lifestyle", "Recolorisation", "Embellissement"}


def test_get_generation_by_id(admin_token, generation):
    r = requests.get(f"{BASE_URL}/api/generations/{generation['id']}", headers={"Authorization": f"Bearer {admin_token}"})
    assert r.status_code == 200
    assert r.json()["id"] == generation["id"]


def test_list_generations_admin(admin_token, generation):
    r = requests.get(f"{BASE_URL}/api/generations", headers={"Authorization": f"Bearer {admin_token}"})
    assert r.status_code == 200
    ids = [g["id"] for g in r.json()]
    assert generation["id"] in ids


# ---- File serving ----
def test_file_serve_requires_auth(generation):
    done = [v for v in generation["variants"] if v["status"] == "done"]
    if not done:
        pytest.skip("All variants failed - cannot test file serving (likely LLM key cap)")
    path = done[0]["storage_path"]
    r = requests.get(f"{BASE_URL}/api/files/{path}")
    assert r.status_code == 401


def test_file_serve_with_query_auth(admin_token, generation):
    done = [v for v in generation["variants"] if v["status"] == "done"]
    if not done:
        pytest.skip("All variants failed - cannot test file serving (likely LLM key cap)")
    path = done[0]["storage_path"]
    r = requests.get(f"{BASE_URL}/api/files/{path}?auth={admin_token}")
    assert r.status_code == 200
    assert r.headers.get("content-type", "").startswith("image/")


def test_file_serve_cross_user_forbidden(new_user, generation):
    done = [v for v in generation["variants"] if v["status"] == "done"]
    if not done:
        pytest.skip("All variants failed - cannot test file serving")
    path = done[0]["storage_path"]
    r = requests.get(f"{BASE_URL}/api/files/{path}", headers={"Authorization": f"Bearer {new_user['token']}"})
    assert r.status_code == 403
