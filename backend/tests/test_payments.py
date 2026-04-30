"""Tests for GeniusPay payment integration (sandbox)."""
import os
import pytest
import requests
from motor.motor_asyncio import AsyncIOMotorClient
import asyncio

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    # fallback to frontend .env
    try:
        with open("/app/frontend/.env") as f:
            for ln in f:
                if ln.startswith("REACT_APP_BACKEND_URL"):
                    BASE_URL = ln.split("=", 1)[1].strip().strip('"').rstrip("/")
    except Exception:
        pass

API = f"{BASE_URL}/api"

USER_EMAIL = "wmtest@example.com"
USER_PASSWORD = "password123"


@pytest.fixture(scope="module")
def auth_token():
    r = requests.post(
        f"{API}/auth/login",
        json={"email": USER_EMAIL, "password": USER_PASSWORD},
        timeout=20,
    )
    if r.status_code != 200:
        # Try to register
        reg = requests.post(
            f"{API}/auth/register",
            json={"email": USER_EMAIL, "password": USER_PASSWORD, "name": "WM Test"},
            timeout=20,
        )
        if reg.status_code == 200:
            return reg.json()["access_token"]
        pytest.skip(f"login failed: {r.status_code} {r.text}")
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def other_token():
    email = "TEST_otherpayuser@example.com"
    # register or login
    r = requests.post(
        f"{API}/auth/login",
        json={"email": email, "password": "password123"},
        timeout=20,
    )
    if r.status_code == 200:
        return r.json()["access_token"]
    reg = requests.post(
        f"{API}/auth/register",
        json={"email": email, "password": "password123", "name": "Other"},
        timeout=20,
    )
    if reg.status_code == 200:
        return reg.json()["access_token"]
    pytest.skip(f"other user setup failed: {reg.status_code} {reg.text}")


def _headers(token):
    return {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        # Origin is required because server falls back to FRONTEND_URL='*'
        # which then fails GeniusPay url validation. Simulate a real browser.
        "Origin": BASE_URL,
    }


# -------- /api/plans --------
class TestPlans:
    def test_plans_returns_plans_providers_and_config(self):
        r = requests.get(f"{API}/plans", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert "plans" in data and isinstance(data["plans"], list) and len(data["plans"]) >= 4
        assert "providers" in data and isinstance(data["providers"], dict)
        assert "card" in data["providers"]
        assert "orange-money" in data["providers"]
        assert data.get("payments_configured") is True
        assert data.get("environment") == "sandbox"


# -------- /api/payments/{provider}/initiate --------
class TestInitiate:
    def test_orange_money_standard(self, auth_token):
        r = requests.post(
            f"{API}/payments/orange-money/initiate",
            headers=_headers(auth_token),
            json={"plan": "standard"},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["configured"] is True
        assert d["provider"] == "orange-money"
        assert d.get("reference")
        assert d["reference"].startswith("SANDBOX_") or d["reference"].startswith("MTX-")
        assert d.get("checkout_url", "").startswith("https://pay.genius.ci/checkout/")
        assert d.get("environment") == "sandbox"

    def test_card_premium(self, auth_token):
        r = requests.post(
            f"{API}/payments/card/initiate",
            headers=_headers(auth_token),
            json={"plan": "premium"},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["configured"] is True
        assert d.get("reference")
        assert d.get("checkout_url", "").startswith("https://pay.genius.ci/checkout/")
        assert d.get("environment") == "sandbox"

    def test_apple_pay_basic(self, auth_token):
        r = requests.post(
            f"{API}/payments/apple-pay/initiate",
            headers=_headers(auth_token),
            json={"plan": "basic"},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["configured"] is True
        assert d["provider"] == "apple-pay"
        assert d.get("checkout_url", "").startswith("https://pay.genius.ci/checkout/")

    def test_mtn_money_with_phone(self, auth_token):
        r = requests.post(
            f"{API}/payments/mtn-money/initiate",
            headers=_headers(auth_token),
            json={"plan": "standard", "phone": "+22500000000"},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["configured"] is True
        assert d.get("checkout_url", "").startswith("https://pay.genius.ci/checkout/")

    def test_google_pay_standard(self, auth_token):
        r = requests.post(
            f"{API}/payments/google-pay/initiate",
            headers=_headers(auth_token),
            json={"plan": "standard"},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["configured"] is True
        assert d.get("reference")
        assert d.get("checkout_url", "").startswith("https://pay.genius.ci/checkout/")

    def test_invalid_provider(self, auth_token):
        r = requests.post(
            f"{API}/payments/invalid-provider/initiate",
            headers=_headers(auth_token),
            json={"plan": "standard"},
            timeout=15,
        )
        assert r.status_code == 400
        assert "inconnu" in r.json().get("detail", "").lower()

    def test_trial_plan_rejected(self, auth_token):
        r = requests.post(
            f"{API}/payments/card/initiate",
            headers=_headers(auth_token),
            json={"plan": "trial"},
            timeout=15,
        )
        assert r.status_code == 400
        assert "essai" in r.json().get("detail", "").lower() or "gratuit" in r.json().get("detail", "").lower()

    def test_unknown_plan_rejected(self, auth_token):
        r = requests.post(
            f"{API}/payments/card/initiate",
            headers=_headers(auth_token),
            json={"plan": "doesnotexist"},
            timeout=15,
        )
        assert r.status_code == 400

    def test_no_auth_returns_401(self):
        r = requests.post(
            f"{API}/payments/card/initiate",
            headers={"Content-Type": "application/json"},
            json={"plan": "standard"},
            timeout=15,
        )
        assert r.status_code == 401


# -------- /api/payments/{reference}/status --------
class TestStatus:
    @pytest.fixture(scope="class")
    def payment_ref(self, auth_token):
        r = requests.post(
            f"{API}/payments/card/initiate",
            headers=_headers(auth_token),
            json={"plan": "standard"},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        return r.json()["reference"]

    def test_status_returns_payment_doc(self, auth_token, payment_ref):
        r = requests.get(
            f"{API}/payments/{payment_ref}/status",
            headers=_headers(auth_token),
            timeout=20,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("reference") == payment_ref
        assert "user_id" in d
        assert d.get("plan") == "standard"
        assert d.get("checkout_url", "").startswith("https://pay.genius.ci/checkout/")
        assert d.get("status") in ("pending", "completed", "processing", "initiated", "created", "success")
        # _id must not leak
        assert "_id" not in d

    def test_status_cross_user_returns_404(self, other_token, payment_ref):
        r = requests.get(
            f"{API}/payments/{payment_ref}/status",
            headers=_headers(other_token),
            timeout=15,
        )
        assert r.status_code == 404


# -------- Webhook --------
class TestWebhook:
    def test_webhook_without_secret_returns_ok(self, auth_token):
        # Create a payment first so there is a reference to target
        r = requests.post(
            f"{API}/payments/card/initiate",
            headers=_headers(auth_token),
            json={"plan": "standard"},
            timeout=30,
        )
        assert r.status_code == 200
        ref = r.json()["reference"]

        wh = requests.post(
            f"{API}/payments/webhook",
            json={
                "event": "payment.success",
                "data": {"reference": ref, "status": "completed"},
            },
            timeout=15,
        )
        assert wh.status_code == 200, wh.text
        # Iteration 3: webhook is now ignored (returns ignored:True) when secret is empty
        assert wh.json() == {"ok": True, "ignored": True}


# -------- DB persistence --------
class TestDBPersistence:
    @pytest.mark.asyncio
    async def test_initiate_persists_payment_doc(self, auth_token):
        r = requests.post(
            f"{API}/payments/orange-money/initiate",
            headers=_headers(auth_token),
            json={"plan": "premium"},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        ref = r.json()["reference"]

        mongo_url = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
        db_name = os.environ.get("DB_NAME", "atelier_visuel")
        client = AsyncIOMotorClient(mongo_url)
        try:
            doc = await client[db_name].payments.find_one({"reference": ref})
            assert doc is not None
            assert doc["plan"] == "premium"
            assert doc["provider"] == "orange-money"
            assert doc.get("checkout_url", "").startswith("https://pay.genius.ci/checkout/")
            assert doc.get("status")
            assert doc.get("user_id")
            assert doc.get("environment") == "sandbox"
        finally:
            client.close()
