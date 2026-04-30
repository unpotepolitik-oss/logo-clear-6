# Atelier Visuel — Product Requirements Document

## Problem Statement (verbatim)
Créer un site web professionnel de type plateforme SaaS qui permet aux utilisateurs d'uploader une photo de produit et de générer automatiquement plusieurs déclinaisons visuelles grâce à l'IA. Interface premium, sobre et crédible, sans emojis ni artifices qui trahiraient une origine IA.

## User Choices
- IA : Gemini Nano Banana (MVP). Remove.bg / Claid.ai / GFPGAN en extension future.
- Auth : Email/password JWT (bcrypt, httpOnly cookies + Bearer fallback).
- Stockage : Emergent Object Storage.
- Paiement : "Pro bientôt disponible" (reporté).
- Langue : Français uniquement.

## Architecture
- Backend : FastAPI + Motor (MongoDB async), bcrypt + PyJWT, requests-based storage client, emergentintegrations.LlmChat for Gemini image edits.
- Frontend : React 19 + React Router 7 + Tailwind + Shadcn/UI + Phosphor Icons + Sonner toasts.
- Storage paths : `atelier-visuel/uploads/{user_id}/{uuid}.{ext}` and `atelier-visuel/generations/{user_id}/{gen_id}/{variant_key}.png`.
- DB collections : `users`, `generations`.

## Implemented (2026-04-29)
- Auth : POST /api/auth/{register,login,logout,refresh}, GET /api/auth/me. Admin auto-seeded.
- Pipeline : POST /api/generations (202 async job) + GET polling. Four Nano Banana variants: Mannequin fantôme, Mise en scène lifestyle, Recolorisation, Embellissement.
- File serving : GET /api/files/{path:path} with Bearer / cookie / ?auth= query param + user-id path scoping.
- UI pages : Landing, Login (/connexion), Register (/inscription), Studio (/studio), Results (/resultats/:id), Dashboard (/tableau-de-bord), Pro (/pro).
- Premium design system : Cabinet Grotesk headings, Inter body, anthracite #2C2C2C / electric blue #007BFF palette, generous spacing, micro-animations, no emojis.
- data-testid attributes on all interactive elements.
- Test credentials at /app/memory/test_credentials.md.
- Async job pattern to avoid Kubernetes 60s ingress timeout (POST returns 202 immediately; backend runs pipeline in asyncio.create_task).

## Users
- Boutique owner uploading product photos for e-commerce catalog.
- Brand marketer producing lifestyle visuals at scale.
- Small agency needing ghost-mannequin packshots and color variants without a studio.

## P0 (done)
- Upload image, generate 4 variants, download PNG/JPG.
- User history in Dashboard.
- Session persistence via JWT cookies.

## P1 Backlog
- Payment: Stripe + Mobile Money (Orange/MTN) + PayPal for Studio/Agence plans.
- Quota enforcement in backend (currently soft via generation_count counter).
- Email verification + forgot/reset password flow.
- Remove.bg / Claid.ai / GFPGAN / Real-ESRGAN swap-in for higher fidelity.
- Bulk upload (multi-image batch).
- Download-all ZIP for a series.

## P2 Backlog
- Admin panel for usage analytics.
- Webhooks on completion.
- Team workspaces.
- Brand presets (palette, prompts, mood).
- Public share links for client reviews.

## Known Risks
- EMERGENT_LLM_KEY has a budget cap — generations fail gracefully with status="failed" but user needs to top up via Profile > Universal Key > Add Balance when budget is low.
- Nano Banana occasionally refuses to change product colors literally; acceptable for MVP.

## Next Action Items
- P1: Ship payment integration (Stripe first, then mobile money).
- P1: Add quota enforcement server-side (FREE_TIER_LIMIT already defined, not enforced).
- P1: Email verification flow.
- P2: Batch upload + ZIP export.
