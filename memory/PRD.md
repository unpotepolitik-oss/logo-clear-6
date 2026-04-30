# Atelier Visuel — PRD

## Problem Statement (original)
SaaS de production visuelle produit. Un seul module restait bloqué : la suppression des filigranes/logos affichait "Service en cours de configuration". L'utilisateur a fourni le ZIP complet du projet pour reprise.

## Architecture
- Backend FastAPI (Python) + MongoDB + Emergent Object Storage
- Frontend React + Tailwind + shadcn/ui + Phosphor Icons
- JWT auth (bcrypt, cookies + Bearer)
- IA :
  - Gemini Nano Banana (gemini-3.1-flash-image-preview) → mannequin, ghost, lifestyle, recolor, enhancement
  - OpenAI GPT Image 1 (images.edit via Emergent proxy) → suppression filigranes ✅ NOUVEAU

## What's been implemented
### 30 avril 2026 — Reprise du projet + fix filigranes
- ✅ Import complet du projet depuis ZIP utilisateur
- ✅ Ajout `EMERGENT_LLM_KEY`, `JWT_SECRET`, `APP_NAME` dans `/app/backend/.env`
- ✅ Installation `@phosphor-icons/react` (manquant)
- ✅ Refactor module filigranes pour utiliser **OpenAI GPT Image 1** (litellm `aimage_edit`)
  - Nouvelle fonction `remove_watermark_openai()` avec semaphore (4 concurrents)
  - Prompt optimisé pour préserver produit + couleurs
  - Size 1024x1024, quality=high, timeout=180s
- ✅ Tests backend 100% passés (11/11) via testing subagent

### Modules opérationnels (hérités)
- Embellissement produit
- Mise en scène mannequin réaliste
- Mannequin fantôme (ghost mannequin)
- Recolorisation (multi-couleurs)
- Lifestyle avec prompt custom
- Suppression filigranes/logos (batch jusqu'à 10, ZIP)
- Auth email/password + admin seed
- Abonnements (structure GeniusPay en attente de clés)

## Backlog
### P0 (avant production)
- Ajouter clés API GeniusPay dans `.env` et tester le paiement
- Tests frontend E2E (Playwright) via testing subagent

### P1
- Différencier "done" partiel (some failed) vs "done" complet
- Rate limiting sur `/api/watermarks/batch`
- Splitter `server.py` (1324 lignes) en modules

### P2
- Historique utilisateur filigranes (pagination)
- Preview before/after avec slider interactif

## Credentials (dev)
Voir `/app/memory/test_credentials.md`
