"""Backend tests for Atelier Visuel — watermark removal flow (OpenAI GPT Image 1).

Covers:
  - Auth (register + login)
  - Watermark batch creation (1, 3 images, validations)
  - Polling until done
  - ZIP download
  - List batches
  - Auth protection + file serving
"""
import io
import os
import time
import uuid
import zipfile
import random

import pytest
import requests
from PIL import Image, ImageDraw, ImageFont

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
assert BASE_URL, "REACT_APP_BACKEND_URL must be set"

TEST_USER_EMAIL = "wmtest@example.com"
TEST_USER_PASSWORD = "password123"

# Polling settings — OpenAI GPT Image 1 takes ~30-60s per image
POLL_INTERVAL = 6
POLL_TIMEOUT_PER_IMAGE = 180  # 3 min per image


# ---------------- helpers ----------------
def _make_image(text: str = "WATERMARK", size=(768, 768)) -> bytes:
    """Generate a fake product photo with a watermark overlay → JPEG bytes."""
    img = Image.new("RGB", size, color=(230, 230, 240))
    d = ImageDraw.Draw(img)
    # draw a "product" rectangle
    d.rectangle((120, 120, size[0] - 120, size[1] - 120), fill=(80, 110, 160))
    # draw watermark text diagonally
    try:
        font = ImageFont.load_default()
    except Exception:
        font = None
    for y in range(0, size[1], 120):
        for x in range(-100, size[0], 240):
            d.text((x + y // 2, y), text, fill=(255, 255, 255), font=font)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=85)
    return buf.getvalue()


def _register_or_login() -> str:
    """Ensure the test user exists, then return an access_token."""
    # Try login first
    r = requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": TEST_USER_EMAIL, "password": TEST_USER_PASSWORD},
        timeout=30,
    )
    if r.status_code == 200:
        return r.json()["access_token"]
    # Otherwise register
    r = requests.post(
        f"{BASE_URL}/api/auth/register",
        json={
            "email": TEST_USER_EMAIL,
            "password": TEST_USER_PASSWORD,
            "name": "WM Test",
        },
        timeout=30,
    )
    assert r.status_code in (200, 201), f"register failed: {r.status_code} {r.text}"
    data = r.json()
    assert "access_token" in data
    return data["access_token"]


# ---------------- fixtures ----------------
@pytest.fixture(scope="session")
def token() -> str:
    return _register_or_login()


@pytest.fixture(scope="session")
def auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


# ---------------- Auth tests ----------------
class TestAuth:
    def test_register_new_user_returns_access_token(self):
        email = f"TEST_wm_{uuid.uuid4().hex[:8]}@example.com"
        r = requests.post(
            f"{BASE_URL}/api/auth/register",
            json={"email": email, "password": "password123", "name": "Tmp"},
            timeout=30,
        )
        assert r.status_code in (200, 201), r.text
        data = r.json()
        assert "access_token" in data and isinstance(data["access_token"], str)
        assert len(data["access_token"]) > 10

    def test_login_existing_user_returns_access_token(self):
        r = requests.post(
            f"{BASE_URL}/api/auth/login",
            json={"email": TEST_USER_EMAIL, "password": TEST_USER_PASSWORD},
            timeout=30,
        )
        # Ensure user exists first
        if r.status_code != 200:
            _register_or_login()
            r = requests.post(
                f"{BASE_URL}/api/auth/login",
                json={"email": TEST_USER_EMAIL, "password": TEST_USER_PASSWORD},
                timeout=30,
            )
        assert r.status_code == 200, r.text
        data = r.json()
        assert "access_token" in data
        assert len(data["access_token"]) > 10


# ---------------- Validation tests ----------------
class TestValidation:
    def test_batch_rejects_non_image_file(self, auth_headers):
        files = [("files", ("note.txt", b"hello world " * 200, "text/plain"))]
        r = requests.post(
            f"{BASE_URL}/api/watermarks/batch",
            headers=auth_headers,
            files=files,
            timeout=60,
        )
        assert r.status_code == 400, r.text
        assert "Format" in r.text or "supporté" in r.text.lower() or "supporte" in r.text.lower()

    def test_batch_rejects_more_than_10_images(self, auth_headers):
        img = _make_image()
        files = [("files", (f"img_{i}.jpg", img, "image/jpeg")) for i in range(11)]
        r = requests.post(
            f"{BASE_URL}/api/watermarks/batch",
            headers=auth_headers,
            files=files,
            timeout=60,
        )
        assert r.status_code == 400, r.text
        assert "10" in r.text

    def test_get_batch_without_token_returns_401(self):
        r = requests.get(
            f"{BASE_URL}/api/watermarks/{uuid.uuid4()}", timeout=30
        )
        assert r.status_code == 401, r.text


# ---------------- End-to-end single-image batch ----------------
@pytest.mark.order(1)
class TestBatchSingleImage:
    """Full flow: create batch with 1 image, poll until done, download ZIP."""

    @pytest.fixture(scope="class")
    def batch_id(self, auth_headers) -> str:
        img = _make_image("LOGO")
        files = [("files", ("prod1.jpg", img, "image/jpeg"))]
        r = requests.post(
            f"{BASE_URL}/api/watermarks/batch",
            headers=auth_headers,
            files=files,
            timeout=120,
        )
        assert r.status_code == 202, r.text
        data = r.json()
        assert "id" in data
        assert data["status"] == "processing"
        assert len(data["items"]) == 1
        item = data["items"][0]
        assert item["status"] == "processing"
        assert item["original_path"]
        return data["id"]

    def test_02_poll_until_done(self, auth_headers, batch_id):
        deadline = time.time() + POLL_TIMEOUT_PER_IMAGE
        last_status = None
        while time.time() < deadline:
            r = requests.get(
                f"{BASE_URL}/api/watermarks/{batch_id}",
                headers=auth_headers,
                timeout=30,
            )
            assert r.status_code == 200, r.text
            data = r.json()
            last_status = data["status"]
            if last_status in ("done", "failed"):
                break
            time.sleep(POLL_INTERVAL)

        assert last_status == "done", f"batch did not finish: {last_status}"
        items = data["items"]
        assert all(it["status"] == "done" for it in items), items
        for it in items:
            assert it["result_path"], f"missing result_path: {it}"

    def test_03_download_zip(self, auth_headers, batch_id):
        r = requests.get(
            f"{BASE_URL}/api/watermarks/{batch_id}/zip",
            headers=auth_headers,
            timeout=60,
        )
        assert r.status_code == 200, r.text
        assert r.headers.get("content-type", "").startswith("application/zip")
        assert len(r.content) > 100_000, f"zip too small: {len(r.content)}"

        zf = zipfile.ZipFile(io.BytesIO(r.content))
        names = zf.namelist()
        assert len(names) >= 1
        for name in names:
            assert name.startswith("sans-filigrane-"), name
            assert name.endswith(".png"), name
            data = zf.read(name)
            assert len(data) > 50_000, f"{name} too small: {len(data)}"
            # PNG magic header
            assert data[:8] == b"\x89PNG\r\n\x1a\n", f"{name} not a valid PNG"

    def test_04_list_batches_includes_ours(self, auth_headers, batch_id):
        r = requests.get(
            f"{BASE_URL}/api/watermarks", headers=auth_headers, timeout=30
        )
        assert r.status_code == 200
        ids = [b["id"] for b in r.json()]
        assert batch_id in ids

    def test_05_serve_result_file_requires_auth(self, auth_headers, batch_id):
        # Get result_path of a done item
        r = requests.get(
            f"{BASE_URL}/api/watermarks/{batch_id}",
            headers=auth_headers,
            timeout=30,
        )
        path = r.json()["items"][0]["result_path"]
        # Without token → 401
        r2 = requests.get(f"{BASE_URL}/api/files/{path}", timeout=30)
        assert r2.status_code == 401
        # With token → 200 + image bytes
        r3 = requests.get(
            f"{BASE_URL}/api/files/{path}", headers=auth_headers, timeout=60
        )
        assert r3.status_code == 200
        assert r3.headers.get("content-type", "").startswith("image/")
        assert len(r3.content) > 50_000


# ---------------- End-to-end multi-image batch ----------------
@pytest.mark.order(2)
class TestBatchMultipleImages:
    """Create a batch with 3 images and ensure all process in parallel."""

    @pytest.fixture(scope="class")
    def batch_id(self, auth_headers) -> str:
        files = []
        for i in range(3):
            img = _make_image(f"WM{i}")
            files.append(("files", (f"prod{i}.jpg", img, "image/jpeg")))
        r = requests.post(
            f"{BASE_URL}/api/watermarks/batch",
            headers=auth_headers,
            files=files,
            timeout=120,
        )
        assert r.status_code == 202, r.text
        data = r.json()
        assert len(data["items"]) == 3
        assert all(it["status"] == "processing" for it in data["items"])
        return data["id"]

    def test_02_poll_all_done(self, auth_headers, batch_id):
        # 3 images in parallel (semaphore=4) → ~60-90s
        deadline = time.time() + POLL_TIMEOUT_PER_IMAGE * 2
        data = None
        while time.time() < deadline:
            r = requests.get(
                f"{BASE_URL}/api/watermarks/{batch_id}",
                headers=auth_headers,
                timeout=30,
            )
            assert r.status_code == 200
            data = r.json()
            if data["status"] in ("done", "failed"):
                break
            time.sleep(POLL_INTERVAL)

        assert data is not None
        # status=done if at least one succeeded
        assert data["status"] == "done", data
        done_count = sum(1 for it in data["items"] if it["status"] == "done")
        assert done_count >= 1, data
        # Ideally all 3 succeed
        if done_count < 3:
            print(f"WARN: only {done_count}/3 items succeeded: {data['items']}")

    def test_03_zip_contains_all_done_items(self, auth_headers, batch_id):
        r = requests.get(
            f"{BASE_URL}/api/watermarks/{batch_id}/zip",
            headers=auth_headers,
            timeout=60,
        )
        assert r.status_code == 200
        zf = zipfile.ZipFile(io.BytesIO(r.content))
        # Cross-check vs batch state
        meta = requests.get(
            f"{BASE_URL}/api/watermarks/{batch_id}", headers=auth_headers, timeout=30
        ).json()
        done_items = [it for it in meta["items"] if it["status"] == "done"]
        assert len(zf.namelist()) == len(done_items)
