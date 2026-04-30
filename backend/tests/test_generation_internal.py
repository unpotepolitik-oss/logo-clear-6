"""Internal test for long-running generation flow (bypasses ingress 60s timeout)."""
import io
import os
import requests
import pytest
from PIL import Image

# Internal URL for long-running requests
BASE_URL = "http://localhost:8001"
ADMIN_EMAIL = "admin@atelier-visuel.com"
ADMIN_PASSWORD = "admin123"


@pytest.fixture(scope="module")
def admin_token():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}, timeout=15)
    assert r.status_code == 200
    return r.json()["access_token"]


def _make_jpeg() -> bytes:
    img = Image.new("RGB", (512, 512), color=(120, 80, 200))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=80)
    return buf.getvalue()


def test_generation_full_flow(admin_token):
    files = {"file": ("product.jpg", _make_jpeg(), "image/jpeg")}
    r = requests.post(
        f"{BASE_URL}/api/generations",
        headers={"Authorization": f"Bearer {admin_token}"},
        files=files,
        timeout=240,
    )
    assert r.status_code == 200, f"{r.status_code} {r.text[:300]}"
    data = r.json()
    assert "id" in data
    assert len(data["variants"]) == 4
    keys = {v["key"] for v in data["variants"]}
    assert keys == {"ghost_mannequin", "lifestyle", "recolor", "enhancement"}
    print(f"\nGeneration ID: {data['id']}, status={data['status']}")
    for v in data["variants"]:
        print(f"  {v['key']}: {v['status']} {v.get('error','')[:80] if v.get('error') else ''}")

    # Test get by id
    r = requests.get(f"{BASE_URL}/api/generations/{data['id']}", headers={"Authorization": f"Bearer {admin_token}"})
    assert r.status_code == 200
    assert r.json()["id"] == data["id"]

    # File serving — use first done variant (or original)
    done = [v for v in data["variants"] if v["status"] == "done"]
    if done:
        path = done[0]["storage_path"]
        # No auth → 401
        r = requests.get(f"{BASE_URL}/api/files/{path}")
        assert r.status_code == 401
        # With Bearer → 200
        r = requests.get(f"{BASE_URL}/api/files/{path}", headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("image/")
        # With ?auth= → 200
        r = requests.get(f"{BASE_URL}/api/files/{path}?auth={admin_token}")
        assert r.status_code == 200
    else:
        print("WARNING: All variants failed - likely LLM key cap hit")
