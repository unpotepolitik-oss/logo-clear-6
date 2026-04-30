"""
Main FastAPI application for Atelier Visuel — SaaS produit photo.

Provides:
- Email/password JWT authentication (bcrypt, httpOnly cookies + Bearer header)
- Emergent Object Storage integration for uploaded + generated images
- Gemini Nano Banana image pipeline (4 variants per upload)
- MongoDB persistence for users + generation history
"""

from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import os
import asyncio
import base64
import logging
import uuid
from datetime import datetime, timezone, timedelta
from typing import List, Optional

import bcrypt
import jwt as pyjwt
import requests
from fastapi import (
    APIRouter,
    Depends,
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
)
from fastapi.responses import Response as FastAPIResponse, StreamingResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, ConfigDict, EmailStr, Field
import io
import json as jsonlib
import re
import zipfile

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent
from litellm import aimage_edit

# ----------------------------------------------------------------------
# Configuration
# ----------------------------------------------------------------------
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

APP_NAME = os.environ.get('APP_NAME', 'atelier-visuel')
STORAGE_URL = "https://integrations.emergentagent.com/objstore/api/v1/storage"
EMERGENT_KEY = os.environ.get('EMERGENT_LLM_KEY')
JWT_SECRET = os.environ.get('JWT_SECRET', 'change-me')
JWT_ALGORITHM = "HS256"
FREE_TIER_LIMIT = 3  # number of free generations per user

FRONTEND_URL = os.environ.get('FRONTEND_URL', '*')
CORS_ORIGINS_RAW = os.environ.get('CORS_ORIGINS', '*')

# Session-scoped storage key (set by init_storage())
storage_key: Optional[str] = None

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
)
logger = logging.getLogger("atelier")

# ----------------------------------------------------------------------
# Object Storage helpers
# ----------------------------------------------------------------------
def init_storage() -> str:
    """Initialize storage session. Called once at startup."""
    global storage_key
    if storage_key:
        return storage_key
    resp = requests.post(
        f"{STORAGE_URL}/init",
        json={"emergent_key": EMERGENT_KEY},
        timeout=30,
    )
    resp.raise_for_status()
    storage_key = resp.json()["storage_key"]
    return storage_key


def put_object(path: str, data: bytes, content_type: str) -> dict:
    """Upload bytes to storage. Returns path/size/etag dict."""
    key = init_storage()
    resp = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key, "Content-Type": content_type},
        data=data,
        timeout=120,
    )
    resp.raise_for_status()
    return resp.json()


def get_object(path: str) -> tuple[bytes, str]:
    """Download bytes from storage. Returns (content, content_type)."""
    key = init_storage()
    resp = requests.get(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key},
        timeout=60,
    )
    resp.raise_for_status()
    return resp.content, resp.headers.get(
        "Content-Type", "application/octet-stream"
    )


# ----------------------------------------------------------------------
# Password + JWT helpers
# ----------------------------------------------------------------------
def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))


def create_access_token(user_id: str, email: str) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=60 * 24),
        "type": "access",
    }
    return pyjwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def create_refresh_token(user_id: str) -> str:
    payload = {
        "sub": user_id,
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
        "type": "refresh",
    }
    return pyjwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def set_auth_cookies(response: Response, access: str, refresh: str):
    response.set_cookie(
        key="access_token",
        value=access,
        httponly=True,
        secure=True,
        samesite="none",
        max_age=60 * 60 * 24,
        path="/",
    )
    response.set_cookie(
        key="refresh_token",
        value=refresh,
        httponly=True,
        secure=True,
        samesite="none",
        max_age=60 * 60 * 24 * 7,
        path="/",
    )


def clear_auth_cookies(response: Response):
    response.delete_cookie("access_token", path="/")
    response.delete_cookie("refresh_token", path="/")


async def get_current_user(request: Request) -> dict:
    """Resolve the authenticated user from cookie or Bearer header."""
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Non authentifié")
    try:
        payload = pyjwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Type de jeton invalide")
        user = await db.users.find_one(
            {"id": payload["sub"]}, {"_id": 0, "password_hash": 0}
        )
        if not user:
            raise HTTPException(status_code=401, detail="Utilisateur introuvable")
        return user
    except pyjwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Session expirée")
    except pyjwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Jeton invalide")


# ----------------------------------------------------------------------
# Pydantic models
# ----------------------------------------------------------------------
class RegisterInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    name: str = Field(min_length=1, max_length=80)


class LoginInput(BaseModel):
    email: EmailStr
    password: str


class UserPublic(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    email: EmailStr
    name: str
    role: str = "user"
    generation_count: int = 0
    created_at: str
    plan: Optional[str] = None
    trial_ends_at: Optional[str] = None
    plan_renew_at: Optional[str] = None


class GenerationVariant(BaseModel):
    key: str  # ghost_mannequin / lifestyle / recolor / enhancement
    label: str
    storage_path: str
    status: str  # done | failed
    error: Optional[str] = None


class GenerationPublic(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    user_id: str
    original_path: str
    original_filename: str
    variants: List[GenerationVariant]
    created_at: str
    status: str


# ----------------------------------------------------------------------
# Gemini Nano Banana image pipeline
# ----------------------------------------------------------------------
# Each module has its own prompt. The realistic_mannequin prompt is built
# dynamically because users can customise environment, gender and skin tone.
GHOST_MANNEQUIN_PROMPT = (
    "Render this exact garment as a professional GHOST MANNEQUIN / INVISIBLE 3D MANNEQUIN "
    "photograph for a premium e-commerce catalog. The clothing must appear as if worn by an "
    "invisible 3D body: fully three-dimensional, with natural volume, drape and shape — "
    "shoulders, chest, waist, sleeves filled out — but with absolutely NO body, head, hands, "
    "limbs, skin, hair or face visible anywhere. The neckline, sleeve openings and bottom "
    "hem must show the inside of the garment, creating a hollow 3D effect. "
    "Place the result on a clean, neutral seamless studio backdrop (light grey or white) "
    "with soft directional studio lighting and a subtle natural shadow underneath. "
    "Preserve the original product's exact colors, fabric textures, stitching, seams, "
    "buttons, zippers, labels and logos with absolute fidelity. "
    "Do NOT simply rotate, tilt or display the flat image. Reconstruct the 3D worn shape. "
    "No text, no watermarks, no decorative props, no body parts."
)

LIFESTYLE_PROMPT = (
    "Place this exact product inside a premium lifestyle scene that tells a story: a warm, "
    "natural environment with soft ambient lighting, shallow depth of field, and subtle "
    "contextual props that suit the product. Preserve the product's geometry, colors, and "
    "branding with absolute fidelity. Cinematic editorial feel, photorealistic, no text, "
    "no watermarks, no artificial artifacts."
)

RECOLOR_PROMPT = (
    "Produce an alternate color variant of this exact product. Change only the main body "
    "color to a bold, desirable alternative shade. Preserve every texture, stitching, "
    "logo, label, reflection, and highlight. Keep the same pose, composition, and lighting. "
    "Photorealistic result, no text, no watermarks."
)

ENHANCEMENT_PROMPT = (
    "Transform this amateur product photograph into a PREMIUM MAGAZINE-QUALITY "
    "e-commerce image. The transformation MUST be dramatically visible when compared "
    "to the original. Apply ALL of the following changes aggressively:\n"
    "1. LIGHTING: replace flat or uneven light with bright, even, professional studio "
    "   lighting with a clear hero highlight and soft fill. The product must pop.\n"
    "2. CONTRAST & SHARPNESS: significantly boost micro-contrast, edge definition and "
    "   fine detail. Make textures visibly crisper.\n"
    "3. COLOR: enrich the colors so they appear vivid, saturated and true-to-life "
    "   (NOT over-saturated, not neon).\n"
    "4. BACKGROUND: replace messy, dark or distracting backgrounds with a clean, "
    "   uniform premium surface — pure white, light gradient grey, or subtle studio "
    "   seamless, whichever best fits the product.\n"
    "5. CLEANLINESS: remove dust, sensor noise, scratches, shadows artefacts and any "
    "   amateur imperfection. Produce a flawless packshot.\n"
    "Preserve the product's exact shape, proportions, branding and identity. "
    "The final image MUST be visibly and obviously superior to the original."
)


def realistic_mannequin_prompt(
    gender: Optional[str] = None,
    skin_tone: Optional[str] = None,
    environment: Optional[str] = None,
) -> str:
    """Build a dynamic prompt for the realistic mannequin module based on user choices."""
    g = (gender or "").lower().strip()
    gender_phrase = {
        "femme": "a female human model",
        "homme": "a male human model",
    }.get(g, "a realistic human model")

    skin_phrase = ""
    if skin_tone:
        skin_phrase = f" The model has {skin_tone.strip().lower()} skin."

    env = (environment or "").lower().strip()
    env_phrase = {
        "studio": "a clean neutral studio backdrop with soft even lighting",
        "exterieur": "a natural outdoor setting with soft daylight and gentle bokeh",
        "extérieur": "a natural outdoor setting with soft daylight and gentle bokeh",
        "urbain": "a stylish urban street setting with diffused city light",
        "minimaliste": "a minimalist architectural background with controlled lighting",
    }.get(env, "a clean neutral studio backdrop with soft even lighting")

    return (
        f"Place this exact garment or product on {gender_phrase} with a natural editorial "
        f"pose and realistic proportions, photographed in {env_phrase}.{skin_phrase} "
        "Preserve every detail of the product — colors, fabric textures, stitching, labels, "
        "logos, and proportions — with absolute fidelity. Photorealistic e-commerce quality, "
        "credible model, no text, no watermarks, no decorative props."
    )


VARIANT_PROMPTS = {
    "realistic_mannequin": realistic_mannequin_prompt(),  # default; overridden per-call
    "ghost_mannequin": GHOST_MANNEQUIN_PROMPT,
    "lifestyle": LIFESTYLE_PROMPT,
    "recolor": RECOLOR_PROMPT,
    "enhancement": ENHANCEMENT_PROMPT,
}

VARIANT_LABELS = {
    "realistic_mannequin": "Mannequin réaliste",
    "ghost_mannequin": "Mannequin fantôme",
    "lifestyle": "Mise en scène lifestyle",
    "recolor": "Recolorisation",
    "enhancement": "Embellissement",
}

# Negative prompt appended to EVERY prompt to guard against the most common
# Nano Banana failure modes (artifact zones, added text, altered colors, etc.).
NEGATIVE_PROMPT = (
    "\n\n[STRICT CONSTRAINTS — do NOT violate any of these]:\n"
    "- DO NOT deform the product, change its shape, proportions or geometry.\n"
    "- DO NOT over-saturate, apply unrealistic color filters, or shift the product hue.\n"
    "- DO NOT add any text, watermark, logo, signature, label, pattern or irrelevant object.\n"
    "- DO NOT introduce visual artifacts, blurry zones, glitches, double edges or duplicates.\n"
    "- DO NOT remove any part of the product itself.\n"
    "- DO NOT return the input unchanged — every requested change must be clearly visible.\n"
    "- Only modify what is explicitly requested above."
)


def with_negative(prompt: str) -> str:
    """Append the global negative prompt to a base prompt."""
    return prompt.rstrip() + NEGATIVE_PROMPT


# Watermark removal — completely separate workflow (multi-image batch).
# Uses OpenAI GPT Image 1 via the /v1/images/edits endpoint (proxied through
# Emergent), which keeps the original product/colors intact while erasing any
# watermarks, logos, stamps or overlay text.
WATERMARK_REMOVAL_PROMPT = (
    "Remove every watermark, logo, copyright mark, brand stamp and overlay "
    "text that appears on top of the product in this photo. Perfectly "
    "preserve the product itself, its colors, textures, proportions, "
    "materials, stitching, lighting and background. Reconstruct the pixels "
    "that were covered by watermarks using the surrounding context so the "
    "result looks like a clean, untouched, e-commerce-ready product photo. "
    "Do not alter the product, do not add any text, do not add any new "
    "elements. Output must be photorealistic."
)


# Limit concurrent OpenAI edit requests (the /v1/images/edits endpoint is
# slower than chat completions, ~15-30s per image).
_WATERMARK_SEMAPHORE = asyncio.Semaphore(4)


async def remove_watermark_openai(
    image_bytes: bytes,
    filename: str,
) -> bytes:
    """Call OpenAI GPT Image 1 (images.edit) through the Emergent proxy to
    erase watermarks. Returns the edited image bytes (PNG)."""
    if not EMERGENT_KEY:
        raise RuntimeError("EMERGENT_LLM_KEY not configured")

    buf = io.BytesIO(image_bytes)
    # litellm uses the .name attribute to detect the mime type.
    buf.name = filename if filename.lower().endswith((".png", ".jpg", ".jpeg")) else "image.png"
    buf.seek(0)

    async with _WATERMARK_SEMAPHORE:
        resp = await aimage_edit(
            image=buf,
            prompt=WATERMARK_REMOVAL_PROMPT,
            model="openai/gpt-image-1",
            api_key=EMERGENT_KEY,
            api_base="https://integrations.emergentagent.com/llm",
            n=1,
            size="1024x1024",
            quality="high",
            timeout=180,
        )

    if not resp or not getattr(resp, "data", None):
        raise RuntimeError("Aucune image retournée par le modèle")

    item = resp.data[0]
    b64 = getattr(item, "b64_json", None)
    if b64:
        return base64.b64decode(b64)

    url = getattr(item, "url", None)
    if url:
        r = requests.get(url, timeout=60)
        r.raise_for_status()
        return r.content

    raise RuntimeError("Réponse du modèle sans image")


# Color palette → display label + Nano Banana hint
COLOR_CHOICES: dict = {
    "noir":       "deep elegant black",
    "blanc":      "pure premium white",
    "rouge":      "vibrant rich red",
    "bleu":       "deep electric blue",
    "vert":       "forest green",
    "jaune":      "warm mustard yellow",
    "rose":       "soft dusty pink",
    "violet":     "deep royal purple",
    "marron":     "warm chocolate brown",
    "beige":      "soft camel beige",
    "gris":       "premium charcoal grey",
    "orange":     "warm terracotta orange",
}


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_") or "color"


def build_variant_specs(
    service: Optional[str],
    *,
    custom_prompt: Optional[str] = None,
    colors: Optional[List[str]] = None,
    gender: Optional[str] = None,
    skin_tone: Optional[str] = None,
    environment: Optional[str] = None,
) -> List[dict]:
    """
    Return a list of variant specifications: {key, label, prompt}.

    - service None → all 5 modules (legacy "catalog" mode)
    - service single → only that module, with module-specific options
    - service "recolor" with multiple colors → one variant per color
    """
    specs: List[dict] = []

    def push(key: str, label: str, prompt: str):
        specs.append({"key": key, "label": label, "prompt": with_negative(prompt)})

    if service is None:
        # Catalog mode: produce all 5 standard variants (no per-module options).
        push("realistic_mannequin", VARIANT_LABELS["realistic_mannequin"], realistic_mannequin_prompt())
        push("ghost_mannequin", VARIANT_LABELS["ghost_mannequin"], GHOST_MANNEQUIN_PROMPT)
        push("lifestyle", VARIANT_LABELS["lifestyle"], LIFESTYLE_PROMPT)
        push("recolor", VARIANT_LABELS["recolor"], RECOLOR_PROMPT)
        push("enhancement", VARIANT_LABELS["enhancement"], ENHANCEMENT_PROMPT)
        return specs

    if service == "realistic_mannequin":
        push(
            "realistic_mannequin",
            VARIANT_LABELS["realistic_mannequin"],
            realistic_mannequin_prompt(gender=gender, skin_tone=skin_tone, environment=environment),
        )
    elif service == "ghost_mannequin":
        push("ghost_mannequin", VARIANT_LABELS["ghost_mannequin"], GHOST_MANNEQUIN_PROMPT)
    elif service == "lifestyle":
        prompt = LIFESTYLE_PROMPT
        if custom_prompt:
            prompt += f"\n\nAdditional creative direction from the user: {custom_prompt[:400]}"
        push("lifestyle", VARIANT_LABELS["lifestyle"], prompt)
    elif service == "enhancement":
        prompt = ENHANCEMENT_PROMPT
        if custom_prompt:
            prompt += f"\n\nAdditional creative direction from the user: {custom_prompt[:400]}"
        push("enhancement", VARIANT_LABELS["enhancement"], prompt)
    elif service == "recolor":
        chosen = [c for c in (colors or []) if c]
        if not chosen:
            push("recolor", VARIANT_LABELS["recolor"], RECOLOR_PROMPT)
        else:
            for raw in chosen[:6]:  # cap at 6 to avoid quota explosion
                color_label = raw.strip()
                color_key = _slug(color_label)
                hint = COLOR_CHOICES.get(color_label.lower(), color_label)
                prompt = (
                    f"Produce an exact recolorisation of this product in {hint} "
                    f"({color_label}). Preserve every texture, stitching, logo, label, "
                    f"reflection, and highlight. Keep the same pose, composition, and lighting. "
                    f"Photorealistic result."
                )
                push(
                    f"recolor_{color_key}",
                    f"Recolorisation — {color_label.title()}",
                    prompt,
                )
    else:
        raise ValueError("Module inconnu.")

    return specs


async def generate_variant_with_prompt(
    variant_key: str,
    prompt: str,
    image_b64: str,
    session_id: str,
) -> tuple[str, Optional[bytes], Optional[str]]:
    """Call Gemini Nano Banana for a single variant. Returns (key, bytes or None, error or None)."""
    try:
        chat = LlmChat(
            api_key=EMERGENT_KEY,
            session_id=f"{session_id}-{variant_key}",
            system_message=(
                "You are a senior product photography retoucher. "
                "Produce premium, photorealistic e-commerce imagery."
            ),
        )
        chat.with_model("gemini", "gemini-3.1-flash-image-preview").with_params(
            modalities=["image", "text"]
        )
        msg = UserMessage(text=prompt, file_contents=[ImageContent(image_b64)])
        _, images = await chat.send_message_multimodal_response(msg)
        if not images:
            return variant_key, None, "Aucune image générée"
        img_bytes = base64.b64decode(images[0]["data"])
        return variant_key, img_bytes, None
    except Exception as exc:  # noqa: BLE001
        logger.exception("variant %s failed", variant_key)
        return variant_key, None, str(exc)[:240]


# ----------------------------------------------------------------------
# App + Router setup
# ----------------------------------------------------------------------
app = FastAPI(title="Atelier Visuel API")
api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"service": "atelier-visuel", "status": "ok"}


# --------------------------- Auth routes ------------------------------
@api_router.post("/auth/register")
async def register(payload: RegisterInput, response: Response):
    email = payload.email.lower().strip()
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        raise HTTPException(status_code=400, detail="Un compte existe déjà pour cet email")
    user_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    doc = {
        "id": user_id,
        "email": email,
        "name": payload.name.strip(),
        "role": "user",
        "password_hash": hash_password(payload.password),
        "generation_count": 0,
        "created_at": now_iso,
    }
    await db.users.insert_one(doc)
    access = create_access_token(user_id, email)
    refresh = create_refresh_token(user_id)
    set_auth_cookies(response, access, refresh)
    return {
        "id": user_id,
        "email": email,
        "name": payload.name.strip(),
        "role": "user",
        "generation_count": 0,
        "created_at": now_iso,
        "access_token": access,
    }


@api_router.post("/auth/login")
async def login(payload: LoginInput, response: Response):
    email = payload.email.lower().strip()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Identifiants incorrects")
    access = create_access_token(user["id"], email)
    refresh = create_refresh_token(user["id"])
    set_auth_cookies(response, access, refresh)
    return {
        "id": user["id"],
        "email": user["email"],
        "name": user["name"],
        "role": user.get("role", "user"),
        "generation_count": user.get("generation_count", 0),
        "created_at": user["created_at"],
        "access_token": access,
    }


@api_router.post("/auth/logout")
async def logout(response: Response):
    clear_auth_cookies(response)
    return {"ok": True}


@api_router.get("/auth/me", response_model=UserPublic)
async def me(current: dict = Depends(get_current_user)):
    return UserPublic(**current)


@api_router.post("/auth/refresh")
async def refresh_token(request: Request, response: Response):
    rt = request.cookies.get("refresh_token")
    if not rt:
        raise HTTPException(status_code=401, detail="Aucun jeton de rafraîchissement")
    try:
        payload = pyjwt.decode(rt, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "refresh":
            raise HTTPException(status_code=401, detail="Jeton invalide")
        user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0})
        if not user:
            raise HTTPException(status_code=401, detail="Utilisateur introuvable")
        access = create_access_token(user["id"], user["email"])
        response.set_cookie(
            key="access_token",
            value=access,
            httponly=True,
            secure=True,
            samesite="none",
            max_age=60 * 60 * 24,
            path="/",
        )
        return {"access_token": access}
    except pyjwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Jeton invalide")


# ------------------------ Generation routes ---------------------------
async def run_pipeline(
    gen_id: str,
    user_id: str,
    image_b64: str,
    specs: List[dict],
):
    """Background task: generate the requested variants from explicit specs."""
    try:
        tasks = [
            generate_variant_with_prompt(
                spec["key"], spec["prompt"], image_b64, session_id=gen_id
            )
            for spec in specs
        ]
        results = await asyncio.gather(*tasks)
        spec_by_key = {s["key"]: s for s in specs}

        variants: List[dict] = []
        for key, img_bytes, err in results:
            spec = spec_by_key.get(key, {"label": key})
            if img_bytes is None:
                variants.append(
                    {
                        "key": key,
                        "label": spec["label"],
                        "storage_path": "",
                        "status": "failed",
                        "error": err or "Erreur inconnue",
                    }
                )
                continue
            path = f"{APP_NAME}/generations/{user_id}/{gen_id}/{key}.png"
            try:
                put_object(path, img_bytes, "image/png")
                variants.append(
                    {
                        "key": key,
                        "label": spec["label"],
                        "storage_path": path,
                        "status": "done",
                        "error": None,
                    }
                )
            except Exception:  # noqa: BLE001
                logger.exception("variant upload %s failed", key)
                variants.append(
                    {
                        "key": key,
                        "label": spec["label"],
                        "storage_path": "",
                        "status": "failed",
                        "error": "Échec de l'enregistrement",
                    }
                )

        final_status = "done" if any(v["status"] == "done" for v in variants) else "failed"
        await db.generations.update_one(
            {"id": gen_id},
            {"$set": {"variants": variants, "status": final_status}},
        )
        if final_status == "done":
            await db.users.update_one(
                {"id": user_id},
                {"$inc": {"generation_count": 1}},
            )
        logger.info("pipeline %s finished with status %s", gen_id, final_status)
    except Exception:  # noqa: BLE001
        logger.exception("pipeline %s crashed", gen_id)
        await db.generations.update_one(
            {"id": gen_id},
            {"$set": {"status": "failed"}},
        )


@api_router.post("/generations", response_model=GenerationPublic, status_code=202)
async def create_generation(
    file: UploadFile = File(...),
    service: Optional[str] = Form(None),
    gender: Optional[str] = Form(None),
    skin_tone: Optional[str] = Form(None),
    environment: Optional[str] = Form(None),
    custom_prompt: Optional[str] = Form(None),
    colors: Optional[str] = Form(None),  # JSON-encoded list of color names
    current: dict = Depends(get_current_user),
):
    # 1. Validate the file
    allowed = {"image/jpeg", "image/png"}
    if file.content_type not in allowed:
        raise HTTPException(
            status_code=400,
            detail="Format non supporté, veuillez utiliser JPG ou PNG.",
        )

    raw = await file.read()
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail="Format non supporté, veuillez utiliser JPG ou PNG.",
        )
    if len(raw) < 1024:
        raise HTTPException(status_code=400, detail="Image invalide ou trop petite.")

    # 2. Parse colors list if provided (JSON list of strings)
    color_list: List[str] = []
    if colors:
        try:
            parsed = jsonlib.loads(colors)
            if isinstance(parsed, list):
                color_list = [str(c).strip() for c in parsed if str(c).strip()]
        except Exception:  # noqa: BLE001
            color_list = [c.strip() for c in colors.split(",") if c.strip()]

    # 3. Build variant specs based on chosen module + options
    try:
        specs = build_variant_specs(
            service=service,
            custom_prompt=custom_prompt,
            colors=color_list,
            gender=gender,
            skin_tone=skin_tone,
            environment=environment,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    if not specs:
        raise HTTPException(status_code=400, detail="Aucun rendu à produire.")

    # 4. Upload original to storage
    ext = {
        "image/jpeg": "jpg",
        "image/png": "png",
    }[file.content_type]
    original_path = f"{APP_NAME}/uploads/{current['id']}/{uuid.uuid4()}.{ext}"
    try:
        put_object(original_path, raw, file.content_type)
    except Exception:  # noqa: BLE001
        logger.exception("original upload failed")
        raise HTTPException(status_code=500, detail="Échec de l'enregistrement de l'image")

    # 5. Persist generation record with placeholder variants (status=processing)
    gen_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    placeholder_variants = [
        {
            "key": s["key"],
            "label": s["label"],
            "storage_path": "",
            "status": "processing",
            "error": None,
        }
        for s in specs
    ]
    record = {
        "id": gen_id,
        "user_id": current["id"],
        "original_path": original_path,
        "original_filename": file.filename or f"upload.{ext}",
        "variants": placeholder_variants,
        "created_at": now_iso,
        "status": "processing",
    }
    await db.generations.insert_one(dict(record))

    # 6. Kick off pipeline in background, return immediately (HTTP 202)
    image_b64 = base64.b64encode(raw).decode("utf-8")
    asyncio.create_task(run_pipeline(gen_id, current["id"], image_b64, specs))

    return record


@api_router.get("/generations", response_model=List[GenerationPublic])
async def list_generations(current: dict = Depends(get_current_user)):
    docs = (
        await db.generations.find(
            {"user_id": current["id"]}, {"_id": 0}
        )
        .sort("created_at", -1)
        .to_list(200)
    )
    return docs


@api_router.get("/generations/{gen_id}", response_model=GenerationPublic)
async def get_generation(gen_id: str, current: dict = Depends(get_current_user)):
    doc = await db.generations.find_one(
        {"id": gen_id, "user_id": current["id"]}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Introuvable")
    return doc


# ------------------------ Watermark removal --------------------------
WATERMARK_BATCH_LIMIT = 10


class WatermarkItem(BaseModel):
    key: str
    original_path: str
    result_path: str = ""
    status: str  # processing | done | failed
    error: Optional[str] = None


class WatermarkBatchPublic(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    user_id: str
    items: List[WatermarkItem]
    created_at: str
    status: str


async def run_watermark_batch(batch_id: str, user_id: str, jobs: List[dict]):
    """Background task for watermark removal — processes each image independently
    using OpenAI GPT Image 1 (images.edit endpoint) via the Emergent proxy."""
    try:
        async def process_one(job):
            try:
                img_bytes = await remove_watermark_openai(
                    job["raw_bytes"], job.get("filename", "image.png")
                )
                path = (
                    f"{APP_NAME}/watermarks/{user_id}/{batch_id}/{job['key']}.png"
                )
                put_object(path, img_bytes, "image/png")
                return job["key"], path, None
            except Exception as exc:  # noqa: BLE001
                logger.exception("watermark item %s failed", job["key"])
                return job["key"], None, str(exc)[:240]

        results = await asyncio.gather(*(process_one(j) for j in jobs))

        # Update each item's status in the persisted batch
        items_doc = await db.watermarks.find_one({"id": batch_id}, {"_id": 0})
        items = items_doc["items"]
        index_by_key = {it["key"]: i for i, it in enumerate(items)}
        for key, path, err in results:
            i = index_by_key[key]
            if path:
                items[i]["status"] = "done"
                items[i]["result_path"] = path
            else:
                items[i]["status"] = "failed"
                items[i]["error"] = err

        any_done = any(it["status"] == "done" for it in items)
        await db.watermarks.update_one(
            {"id": batch_id},
            {"$set": {"items": items, "status": "done" if any_done else "failed"}},
        )
        logger.info("watermark batch %s finished", batch_id)
    except Exception:  # noqa: BLE001
        logger.exception("watermark batch %s crashed", batch_id)
        await db.watermarks.update_one(
            {"id": batch_id}, {"$set": {"status": "failed"}}
        )


@api_router.post("/watermarks/batch", response_model=WatermarkBatchPublic, status_code=202)
async def create_watermark_batch(
    files: List[UploadFile] = File(...),
    current: dict = Depends(get_current_user),
):
    """Upload up to 10 images and remove watermarks/logos from each."""
    if not files:
        raise HTTPException(status_code=400, detail="Aucun fichier reçu.")
    if len(files) > WATERMARK_BATCH_LIMIT:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum {WATERMARK_BATCH_LIMIT} images par lot.",
        )

    allowed = {"image/jpeg", "image/png"}
    batch_id = str(uuid.uuid4())
    items_meta: List[dict] = []
    jobs: List[dict] = []

    for f in files:
        if f.content_type not in allowed:
            raise HTTPException(
                status_code=400,
                detail="Format non supporté, veuillez utiliser JPG ou PNG.",
            )
        raw = await f.read()
        if len(raw) > 5 * 1024 * 1024:
            raise HTTPException(
                status_code=400,
                detail="Format non supporté, veuillez utiliser JPG ou PNG.",
            )
        if len(raw) < 1024:
            raise HTTPException(status_code=400, detail="Image invalide.")

        ext = "jpg" if f.content_type == "image/jpeg" else "png"
        item_key = uuid.uuid4().hex[:8]
        original_path = (
            f"{APP_NAME}/watermarks/{current['id']}/{batch_id}/source_{item_key}.{ext}"
        )
        try:
            put_object(original_path, raw, f.content_type)
        except Exception:  # noqa: BLE001
            logger.exception("watermark original upload failed")
            raise HTTPException(
                status_code=500, detail="Échec de l'enregistrement de l'image."
            )
        items_meta.append(
            {
                "key": item_key,
                "original_path": original_path,
                "result_path": "",
                "status": "processing",
                "error": None,
            }
        )
        jobs.append({
            "key": item_key,
            "raw_bytes": raw,
            "filename": f.filename or f"image.{ext}",
        })

    now_iso = datetime.now(timezone.utc).isoformat()
    record = {
        "id": batch_id,
        "user_id": current["id"],
        "items": items_meta,
        "created_at": now_iso,
        "status": "processing",
    }
    await db.watermarks.insert_one(dict(record))
    asyncio.create_task(run_watermark_batch(batch_id, current["id"], jobs))
    return record


@api_router.get("/watermarks", response_model=List[WatermarkBatchPublic])
async def list_watermark_batches(current: dict = Depends(get_current_user)):
    docs = (
        await db.watermarks.find({"user_id": current["id"]}, {"_id": 0})
        .sort("created_at", -1)
        .to_list(100)
    )
    return docs


@api_router.get("/watermarks/{batch_id}", response_model=WatermarkBatchPublic)
async def get_watermark_batch(batch_id: str, current: dict = Depends(get_current_user)):
    doc = await db.watermarks.find_one(
        {"id": batch_id, "user_id": current["id"]}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Lot introuvable.")
    return doc


@api_router.get("/watermarks/{batch_id}/zip")
async def watermark_batch_zip(
    batch_id: str, current: dict = Depends(get_current_user)
):
    """Stream a ZIP archive of every successfully processed image in the batch."""
    doc = await db.watermarks.find_one(
        {"id": batch_id, "user_id": current["id"]}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Lot introuvable.")

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for item in doc["items"]:
            if item["status"] != "done" or not item["result_path"]:
                continue
            try:
                data, _ = get_object(item["result_path"])
                zf.writestr(f"sans-filigrane-{item['key']}.png", data)
            except Exception:  # noqa: BLE001
                logger.exception("zip item %s failed", item["key"])
    buffer.seek(0)
    return StreamingResponse(
        buffer,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="filigranes-{batch_id[:8]}.zip"'
        },
    )


# ------------------------ Subscription plans + payment ----------------
PLANS = [
    {
        "key": "trial",
        "name": "Essai gratuit",
        "price_fcfa": 0,
        "duration_days": 7,
        "image_limit": 10,
        "modules": "Tous (limite de 10 images)",
        "features": [
            "Accès complet pendant 7 jours",
            "10 images générées au total",
            "Aucune carte requise",
        ],
    },
    {
        "key": "basic",
        "name": "Basique",
        "price_fcfa": 1500,
        "modules": "2 modules au choix",
        "features": [
            "Accès à 2 modules au choix",
            "Tous les moyens de paiement",
            "Historique illimité",
        ],
        "payments": [
            "orange-money",
            "mtn-money",
            "card",
            "apple-pay",
            "google-pay",
        ],
    },
    {
        "key": "standard",
        "name": "Standard",
        "price_fcfa": 2500,
        "modules": "Tous les modules",
        "features": [
            "Accès à tous les modules",
            "Qualité HD",
            "Mobile Money, cartes, wallets digitaux",
        ],
        "payments": [
            "orange-money",
            "mtn-money",
            "card",
            "apple-pay",
            "google-pay",
        ],
    },
    {
        "key": "premium",
        "name": "Premium",
        "price_fcfa": 5000,
        "modules": "Tous + suppression de filigranes illimitée",
        "features": [
            "Accès illimité",
            "Suppression de filigranes illimitée",
            "Export optimisé e-commerce",
            "Support prioritaire",
        ],
        "payments": [
            "orange-money",
            "mtn-money",
            "card",
            "apple-pay",
            "google-pay",
        ],
    },
]


PAYMENT_PROVIDERS = {
    "orange-money": "Orange Money",
    "mtn-money": "MTN Money",
    "card": "Carte bancaire (Visa / Mastercard)",
    "apple-pay": "Apple Pay",
    "google-pay": "Google Pay",
}


# ---- GeniusPay integration ---------------------------------------------
GENIUSPAY_API_KEY = os.environ.get("GENIUSPAY_API_KEY", "")
GENIUSPAY_API_SECRET = os.environ.get("GENIUSPAY_API_SECRET", "")
GENIUSPAY_ENV = os.environ.get("GENIUSPAY_ENV", "sandbox")
GENIUSPAY_BASE_URL = os.environ.get(
    "GENIUSPAY_BASE_URL", "https://pay.genius.ci/api/v1/merchant"
).rstrip("/")
GENIUSPAY_WEBHOOK_SECRET = os.environ.get("GENIUSPAY_WEBHOOK_SECRET", "")
SLACK_WEBHOOK_URL = os.environ.get("SLACK_WEBHOOK_URL", "")


def notify_slack(text: str, blocks: Optional[list] = None) -> None:
    """Post a simple message to Slack via an Incoming Webhook.

    Fire-and-forget: silently ignored when SLACK_WEBHOOK_URL is empty or on
    error (Slack outages must not break the payment flow).
    """
    if not SLACK_WEBHOOK_URL:
        return
    try:
        payload = {"text": text}
        if blocks:
            payload["blocks"] = blocks
        requests.post(SLACK_WEBHOOK_URL, json=payload, timeout=5)
    except Exception:  # noqa: BLE001
        logger.exception("slack notify failed")


def is_geniuspay_configured() -> bool:
    return bool(GENIUSPAY_API_KEY and GENIUSPAY_API_SECRET)


def _geniuspay_headers() -> dict:
    return {
        "X-API-Key": GENIUSPAY_API_KEY,
        "X-API-Secret": GENIUSPAY_API_SECRET,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }


def is_payment_provider_configured(_provider: str) -> bool:
    """All payment providers run through GeniusPay; one set of keys covers all."""
    return is_geniuspay_configured()


@api_router.get("/plans")
async def list_plans():
    """Return the public list of plans (used by the frontend Pro page)."""
    return {
        "plans": PLANS,
        "providers": PAYMENT_PROVIDERS,
        "payments_configured": is_geniuspay_configured(),
        "environment": GENIUSPAY_ENV,
    }


class PaymentInitInput(BaseModel):
    plan: str
    phone: Optional[str] = None  # optional: only used for direct mobile money flows


@api_router.post("/payments/{provider}/initiate")
async def initiate_payment(
    provider: str,
    payload: PaymentInitInput,
    request: Request,
    current: dict = Depends(get_current_user),
):
    """Create a GeniusPay checkout session for the selected plan.

    For best conversion and to support every button (mobile money, card,
    Apple Pay, Google Pay) with a single code path, we always use the
    GeniusPay *checkout* mode (omit `payment_method`). GeniusPay returns
    a hosted `checkout_url` where the customer picks their preferred
    method. Webhooks confirm the final status.
    """
    if provider not in PAYMENT_PROVIDERS:
        raise HTTPException(status_code=400, detail="Moyen de paiement inconnu.")

    plan = next((p for p in PLANS if p["key"] == payload.plan), None)
    if not plan:
        raise HTTPException(status_code=400, detail="Plan inconnu.")
    if plan["key"] == "trial":
        raise HTTPException(
            status_code=400, detail="L'essai gratuit s'active sans paiement."
        )

    if not is_geniuspay_configured():
        return {
            "provider": provider,
            "configured": False,
            "message": (
                "Le système de paiement n'est pas encore activé. "
                "Merci de réessayer dans quelques instants."
            ),
        }

    # Frontend origin (for success / error redirects). Only forward to
    # GeniusPay if we have a real absolute http(s) URL — wildcard/empty
    # values cause GeniusPay to reject the request (validation.url).
    origin = request.headers.get("origin") or ""
    if not origin or not re.match(r"^https?://[^/*\s]+", origin):
        if FRONTEND_URL and re.match(r"^https?://[^/*\s]+", FRONTEND_URL):
            origin = FRONTEND_URL.rstrip("/")
        else:
            origin = ""
    success_url = f"{origin}/pro?payment=success" if origin else None
    error_url = f"{origin}/pro?payment=error" if origin else None

    body = {
        "amount": int(plan["price_fcfa"]),
        "currency": "XOF",
        "description": f"Atelier Visuel — Abonnement {plan['name']}",
        "customer": {
            "name": current.get("name") or "",
            "email": current.get("email") or "",
        },
        "metadata": {
            "user_id": current["id"],
            "plan": plan["key"],
            "provider_hint": provider,
            "app": APP_NAME,
        },
    }
    if payload.phone:
        body["customer"]["phone"] = payload.phone.strip()
    if success_url:
        body["success_url"] = success_url
    if error_url:
        body["error_url"] = error_url

    try:
        resp = await asyncio.to_thread(
            requests.post,
            f"{GENIUSPAY_BASE_URL}/payments",
            headers=_geniuspay_headers(),
            json=body,
            timeout=20,
        )
    except requests.RequestException as exc:
        logger.exception("geniuspay request failed")
        raise HTTPException(
            status_code=502, detail=f"Service de paiement indisponible: {exc}"
        )

    if resp.status_code >= 400:
        logger.error("geniuspay %s %s", resp.status_code, resp.text[:500])
        detail = "Impossible d'initialiser le paiement."
        try:
            data = resp.json()
            if isinstance(data, dict):
                err = data.get("error") or {}
                detail = err.get("message") or data.get("message") or detail
        except Exception:  # noqa: BLE001
            pass
        raise HTTPException(status_code=400, detail=detail)

    data = resp.json().get("data") or {}
    checkout_url = data.get("checkout_url") or data.get("payment_url")
    reference = data.get("reference")
    if not checkout_url or not reference:
        logger.error("geniuspay invalid payload %s", data)
        raise HTTPException(
            status_code=502, detail="Réponse invalide du service de paiement."
        )

    # Persist the payment so webhook & status polling can reconcile.
    payment_doc = {
        "id": str(uuid.uuid4()),
        "reference": reference,
        "user_id": current["id"],
        "plan": plan["key"],
        "provider": provider,
        "amount": int(plan["price_fcfa"]),
        "currency": data.get("currency", "XOF"),
        "status": data.get("status") or "pending",
        "checkout_url": checkout_url,
        "environment": data.get("environment", GENIUSPAY_ENV),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.payments.insert_one(dict(payment_doc))

    return {
        "provider": provider,
        "configured": True,
        "reference": reference,
        "checkout_url": checkout_url,
        "environment": payment_doc["environment"],
        "message": "Paiement initialisé.",
    }


@api_router.get("/payments/{reference}/status")
async def payment_status(
    reference: str, current: dict = Depends(get_current_user)
):
    """Poll GeniusPay for the current status of a previously created payment.

    Also updates the local DB record and — on `completed` — activates the
    matching plan on the user account.
    """
    payment = await db.payments.find_one(
        {"reference": reference, "user_id": current["id"]}, {"_id": 0}
    )
    if not payment:
        raise HTTPException(status_code=404, detail="Paiement introuvable.")

    if not is_geniuspay_configured():
        return payment

    try:
        resp = await asyncio.to_thread(
            requests.get,
            f"{GENIUSPAY_BASE_URL}/payments/{reference}",
            headers=_geniuspay_headers(),
            timeout=15,
        )
    except requests.RequestException:
        logger.exception("geniuspay status failed")
        return payment

    if resp.status_code >= 400:
        return payment

    remote = resp.json().get("data") or {}
    new_status = remote.get("status") or payment.get("status") or "pending"
    update = {"status": new_status}
    if remote.get("payment_method"):
        update["payment_method"] = remote["payment_method"]
    if remote.get("completed_at"):
        update["completed_at"] = remote["completed_at"]

    await db.payments.update_one(
        {"reference": reference}, {"$set": update}
    )
    if new_status == "completed":
        await _activate_plan(current["id"], payment["plan"])

    fresh = await db.payments.find_one(
        {"reference": reference, "user_id": current["id"]}, {"_id": 0}
    )
    return fresh


@api_router.post("/payments/{reference}/confirm-sandbox")
async def confirm_sandbox_payment(
    reference: str, current: dict = Depends(get_current_user)
):
    """Sandbox-only fallback: when the GeniusPay sandbox redirects the user
    back to /pro?payment=success but the merchant API hides sandbox payments
    (returns 404 on GET /payments/{ref}), the frontend calls this endpoint
    to mark the payment as completed and activate the plan.

    This endpoint is intentionally a NO-OP in `live` mode — production must
    rely on the signed webhook so users cannot fake activations.
    """
    if GENIUSPAY_ENV != "sandbox":
        raise HTTPException(
            status_code=403,
            detail="Confirmation manuelle désactivée en production.",
        )

    payment = await db.payments.find_one(
        {"reference": reference, "user_id": current["id"]}, {"_id": 0}
    )
    if not payment:
        raise HTTPException(status_code=404, detail="Paiement introuvable.")

    if payment.get("status") != "completed":
        await db.payments.update_one(
            {"reference": reference, "user_id": current["id"]},
            {"$set": {"status": "completed", "confirmed_via": "sandbox_redirect"}},
        )
        await _activate_plan(current["id"], payment["plan"])

    fresh = await db.payments.find_one(
        {"reference": reference, "user_id": current["id"]}, {"_id": 0}
    )
    return fresh


async def _activate_plan(user_id: str, plan_key: str):
    """Set or extend a user's subscription after successful payment."""
    plan = next((p for p in PLANS if p["key"] == plan_key), None)
    if not plan:
        return
    now = datetime.now(timezone.utc)
    renew_until = now + timedelta(days=30)
    await db.users.update_one(
        {"id": user_id},
        {
            "$set": {
                "plan": plan_key,
                "plan_activated_at": now.isoformat(),
                "plan_renew_at": renew_until.isoformat(),
            }
        },
    )
    logger.info("plan %s activated for user %s", plan_key, user_id)

    # Fire-and-forget Slack notification for the merchant admin.
    try:
        user = await db.users.find_one({"id": user_id}, {"_id": 0})
        email = (user or {}).get("email", user_id)
        name = (user or {}).get("name", "")
        amount = plan.get("price_fcfa", 0)
        notify_slack(
            f":moneybag: Nouvel abonnement *{plan['name']}* ({amount:,} FCFA) — "
            f"{name} ({email})"
        )
    except Exception:  # noqa: BLE001
        pass


def _verify_geniuspay_signature(
    signature: str, timestamp: str, raw_body: bytes
) -> bool:
    if not GENIUSPAY_WEBHOOK_SECRET or not signature or not timestamp:
        # When no webhook secret is configured we cannot verify — refuse.
        return False
    try:
        ts_int = int(timestamp)
    except (TypeError, ValueError):
        return False
    # Replay protection: only accept webhooks within 5 minutes
    if abs(int(datetime.now(timezone.utc).timestamp()) - ts_int) > 300:
        return False
    import hmac
    import hashlib
    data = f"{timestamp}.{raw_body.decode('utf-8')}".encode("utf-8")
    expected = hmac.new(
        GENIUSPAY_WEBHOOK_SECRET.encode("utf-8"), data, hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, signature)


@api_router.post("/payments/webhook")
async def geniuspay_webhook(request: Request):
    """Receive GeniusPay payment lifecycle events.

    Configure this URL in your GeniusPay dashboard:
        POST {BACKEND_URL}/api/payments/webhook
    And paste the returned `whsec_...` into GENIUSPAY_WEBHOOK_SECRET.
    """
    raw = await request.body()
    signature = request.headers.get("X-Webhook-Signature", "")
    timestamp = request.headers.get("X-Webhook-Timestamp", "")

    # Security: refuse every webhook until the secret is configured. This
    # prevents anonymous callers from mutating payment records.
    if not GENIUSPAY_WEBHOOK_SECRET:
        logger.warning(
            "webhook received but GENIUSPAY_WEBHOOK_SECRET is not set — ignoring"
        )
        return {"ok": True, "ignored": True}

    if not _verify_geniuspay_signature(signature, timestamp, raw):
        raise HTTPException(status_code=401, detail="Signature invalide")

    try:
        payload = jsonlib.loads(raw.decode("utf-8") or "{}")
    except Exception:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="Payload invalide")

    event = payload.get("event") or request.headers.get("X-Webhook-Event")
    data = payload.get("data") or {}
    reference = data.get("reference")
    if not reference:
        return {"ok": True}

    status = data.get("status", "pending")
    update = {
        "status": status,
        "payment_method": data.get("payment_method"),
        "webhook_event": event,
    }
    await db.payments.update_one(
        {"reference": reference}, {"$set": update}
    )

    if event == "payment.success" or status == "completed":
        payment = await db.payments.find_one(
            {"reference": reference}, {"_id": 0}
        )
        if payment:
            await _activate_plan(payment["user_id"], payment["plan"])

    return {"ok": True}


@api_router.post("/subscriptions/start-trial")
async def start_trial(current: dict = Depends(get_current_user)):
    """Activate the 7-day free trial on the current account."""
    user = await db.users.find_one({"id": current["id"]}, {"_id": 0})
    if user.get("plan") and user["plan"] not in (None, "free"):
        raise HTTPException(status_code=400, detail="Vous avez déjà un abonnement actif.")
    trial_end = datetime.now(timezone.utc) + timedelta(days=7)
    await db.users.update_one(
        {"id": current["id"]},
        {
            "$set": {
                "plan": "trial",
                "trial_ends_at": trial_end.isoformat(),
                "trial_image_limit": 10,
            }
        },
    )
    return {
        "plan": "trial",
        "trial_ends_at": trial_end.isoformat(),
        "trial_image_limit": 10,
    }


# ------------------------ File serving --------------------------------
@api_router.get("/files/{path:path}")
async def serve_file(
    path: str,
    request: Request,
    auth: Optional[str] = Query(None),
):
    # Build a mutable request shim for get_current_user if auth query is provided
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token and auth:
        token = auth
    if not token:
        raise HTTPException(status_code=401, detail="Non authentifié")

    try:
        payload = pyjwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = payload["sub"]
    except pyjwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Jeton invalide")

    # Verify the path belongs to this user (paths are prefixed with APP_NAME/.../user_id/...)
    if f"/{user_id}/" not in path:
        raise HTTPException(status_code=403, detail="Accès refusé")

    try:
        data, content_type = get_object(path)
    except requests.HTTPError:
        raise HTTPException(status_code=404, detail="Fichier introuvable")

    return FastAPIResponse(content=data, media_type=content_type)


# ----------------------------------------------------------------------
# Startup events
# ----------------------------------------------------------------------
@app.on_event("startup")
async def startup_event():
    # Init storage
    try:
        init_storage()
        logger.info("Object storage initialized (%s)", APP_NAME)
    except Exception as exc:  # noqa: BLE001
        logger.error("Storage init failed: %s", exc)

    # Indexes
    try:
        await db.users.create_index("email", unique=True)
        await db.users.create_index("id", unique=True)
        await db.generations.create_index("user_id")
        await db.generations.create_index("id", unique=True)
        await db.watermarks.create_index("user_id")
        await db.watermarks.create_index("id", unique=True)
        await db.payments.create_index("user_id")
        await db.payments.create_index("reference", unique=True)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Index creation: %s", exc)

    # Seed admin
    try:
        admin_email = os.environ.get("ADMIN_EMAIL", "admin@atelier-visuel.com")
        admin_password = os.environ.get("ADMIN_PASSWORD", "admin123")
        existing = await db.users.find_one({"email": admin_email})
        if not existing:
            await db.users.insert_one(
                {
                    "id": str(uuid.uuid4()),
                    "email": admin_email,
                    "name": "Administrateur",
                    "role": "admin",
                    "password_hash": hash_password(admin_password),
                    "generation_count": 0,
                    "created_at": datetime.now(timezone.utc).isoformat(),
                }
            )
            logger.info("Admin seeded: %s", admin_email)
        elif not verify_password(admin_password, existing["password_hash"]):
            await db.users.update_one(
                {"email": admin_email},
                {"$set": {"password_hash": hash_password(admin_password)}},
            )
            logger.info("Admin password synced")
    except Exception as exc:  # noqa: BLE001
        logger.error("Admin seeding failed: %s", exc)


@app.on_event("shutdown")
async def shutdown_event():
    client.close()


# CORS — credentials need explicit origin
allowed_origins = [o.strip() for o in CORS_ORIGINS_RAW.split(',') if o.strip()]
if FRONTEND_URL and FRONTEND_URL not in allowed_origins and FRONTEND_URL != '*':
    allowed_origins.append(FRONTEND_URL)
# Browsers reject allow_origins='*' with credentials — keep a single wildcard policy via regex
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r".*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)
