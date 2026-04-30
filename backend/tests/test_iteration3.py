"""Iteration 3 regression: new fields on /auth/me, plans payments[] for all paid plans,
webhook ignored when secret empty, start-trial activates trial_ends_at."""
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    with open("/app/frontend/.env") as f:
        for ln in f:
            if ln.startswith("REACT_APP_BACKEND_URL"):
                BASE_URL = ln.split("=", 1)[1].strip().rstrip("/")
API = f"{BASE_URL}/api"

USER_EMAIL = "wmtest@example.com"
USER_PASSWORD = "password123"


def _headers(token):
    return {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "Origin": BASE_URL,
    }


@pytest.fixture(scope="module")
def auth_token():
    r = requests.post(f"{API}/auth/login",
                      json={"email": USER_EMAIL, "password": USER_PASSWORD}, timeout=20)
    if r.status_code != 200:
        reg = requests.post(f"{API}/auth/register",
                            json={"email": USER_EMAIL, "password": USER_PASSWORD, "name": "WM"},
                            timeout=20)
        if reg.status_code == 200:
            return reg.json()["access_token"]
        pytest.skip(f"login failed: {r.status_code} {r.text}")
    return r.json()["access_token"]


# --- /api/plans: all paid plans expose 5 payment methods ---
class TestPlansAllProviders:
    def test_paid_plans_have_five_providers(self):
        r = requests.get(f"{API}/plans", timeout=15)
        assert r.status_code == 200
        data = r.json()
        expected = {"orange-money", "mtn-money", "card", "apple-pay", "google-pay"}
        for plan in data["plans"]:
            if plan["key"] == "trial":
                continue
            assert "payments" in plan, f"plan {plan['key']} missing payments[]"
            got = set(plan["payments"])
            assert got == expected, f"plan {plan['key']} payments={got}"
            # all 3 paid plans must be present
        keys = {p["key"] for p in data["plans"]}
        assert {"basic", "standard", "premium"}.issubset(keys)

    def test_providers_dict_contains_all_five(self):
        r = requests.get(f"{API}/plans", timeout=15)
        providers = r.json()["providers"]
        for k in ("orange-money", "mtn-money", "card", "apple-pay", "google-pay"):
            assert k in providers


# --- /api/auth/me exposes plan, trial_ends_at, plan_renew_at ---
class TestAuthMeFields:
    def test_me_exposes_plan_fields(self, auth_token):
        r = requests.get(f"{API}/auth/me", headers=_headers(auth_token), timeout=15)
        assert r.status_code == 200
        d = r.json()
        # field MUST be present (value can be None)
        assert "plan" in d
        assert "trial_ends_at" in d
        assert "plan_renew_at" in d
        # no _id leakage
        assert "_id" not in d


# --- /api/subscriptions/start-trial activates a 7d trial ---
class TestStartTrial:
    def test_start_trial_then_me_shows_trial_ends_at(self, auth_token):
        # Reset user to free first via direct DB? not allowed by API.
        # Just call start-trial; if already on a paid plan endpoint returns 400.
        r = requests.post(f"{API}/subscriptions/start-trial",
                          headers=_headers(auth_token), timeout=15)
        if r.status_code == 400:
            # User already has an active plan from earlier tests — accept as no-op
            assert "abonnement actif" in r.json().get("detail", "").lower() \
                or "déjà" in r.json().get("detail", "").lower()
            pytest.skip("user already has active plan — start-trial idempotency not testable")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body.get("plan") == "trial"
        assert body.get("trial_ends_at")

        # /auth/me reflects it
        me = requests.get(f"{API}/auth/me", headers=_headers(auth_token), timeout=15).json()
        assert me.get("plan") == "trial"
        assert me.get("trial_ends_at") == body["trial_ends_at"]


# --- /api/payments/card/initiate for plan=basic still works (5 providers per plan) ---
class TestCardInitiateBasic:
    def test_card_basic_returns_checkout_url(self, auth_token):
        r = requests.post(f"{API}/payments/card/initiate",
                          headers=_headers(auth_token),
                          json={"plan": "basic"}, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["configured"] is True
        assert d.get("checkout_url", "").startswith("https://pay.genius.ci/checkout/")
        assert d.get("provider") == "card"


# --- /api/payments/webhook with empty GENIUSPAY_WEBHOOK_SECRET is ignored ---
class TestWebhookIgnoredWhenSecretEmpty:
    def test_webhook_returns_ignored_and_does_not_mutate(self, auth_token):
        # Create a payment to target
        init = requests.post(f"{API}/payments/card/initiate",
                             headers=_headers(auth_token),
                             json={"plan": "standard"}, timeout=30)
        assert init.status_code == 200
        ref = init.json()["reference"]

        # Snapshot status
        before = requests.get(f"{API}/payments/{ref}/status",
                              headers=_headers(auth_token), timeout=15).json()
        before_status = before.get("status")

        # Send a webhook claiming success — must be ignored since secret is empty
        wh = requests.post(f"{API}/payments/webhook",
                           json={"event": "payment.success",
                                 "data": {"reference": ref, "status": "completed"}},
                           timeout=15)
        assert wh.status_code == 200, wh.text
        body = wh.json()
        # New behaviour: ignored:True returned when secret empty
        assert body.get("ok") is True
        assert body.get("ignored") is True

        # Status must NOT have flipped to completed
        time.sleep(0.5)
        after = requests.get(f"{API}/payments/{ref}/status",
                             headers=_headers(auth_token), timeout=15).json()
        assert after.get("status") == before_status, \
            f"status mutated despite empty secret: {before_status} -> {after.get('status')}"
        assert after.get("status") != "completed"
