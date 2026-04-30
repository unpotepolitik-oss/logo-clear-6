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
### 30 avril 2026 — Itération 3 : UX abonnements + tous moyens de paiement + trial banner
- ✅ **Navbar** : suppression de l'icône couronne, remplacée par un gros bouton bleu "Acheter un abonnement" (data-testid=nav-buy-subscription) visible sur toutes les pages connectées
- ✅ **Page /pro** : CTA hero bleu "Acheter un abonnement" avec icône panier qui scroll vers #plans-grid
- ✅ **TOUS les plans** (basique/standard/premium) affichent désormais les **5 moyens de paiement** (Orange, MTN, Carte, Apple Pay, Google Pay)
- ✅ **TrialBanner** global : bandeau bleu J+5 qui s'affiche quand `trial_ends_at` < 48h, avec bouton dismiss persisté 12h en localStorage
- ✅ **Retour GeniusPay** : `/pro?payment=success|error` déclenche les bons toasts + nettoie l'URL + refresh user
- ✅ **Slack notif** sur `payment.success` via `SLACK_WEBHOOK_URL` (env var, vide par défaut — à compléter)
- ✅ **Correction page grise** : l'origin est désormais validé avant envoi à GeniusPay (évite `https://*/...`)
- ✅ `UserPublic` expose `plan`, `trial_ends_at`, `plan_renew_at`
- ✅ Tests : **backend 19/19**, frontend 10/11 (le 11ème est une limitation Playwright, pas un bug)

### 30 avril 2026 — Intégration GeniusPay (sandbox)
- ✅ Clés sandbox ajoutées dans `/app/backend/.env` (GENIUSPAY_API_KEY, GENIUSPAY_API_SECRET, GENIUSPAY_ENV=sandbox, GENIUSPAY_BASE_URL, GENIUSPAY_WEBHOOK_SECRET vide)
- ✅ Endpoint `POST /api/payments/{provider}/initiate` — crée un paiement GeniusPay en **mode checkout** (URL hostée de GeniusPay) et retourne `checkout_url` + `reference`
- ✅ Endpoint `GET /api/payments/{reference}/status` — poll GeniusPay, met à jour le DB, active le plan sur `completed`
- ✅ Endpoint `POST /api/payments/webhook` — vérification HMAC-SHA256 + protection replay (5 min). Refuse les webhooks tant que `GENIUSPAY_WEBHOOK_SECRET` n'est pas configuré
- ✅ Collection `db.payments` avec index sur `reference` (unique) et `user_id`
- ✅ Activation automatique du plan utilisateur (30j) à la completion
- ✅ Le frontend Pro.jsx existant redirige déjà vers `checkout_url` (aucune modif nécessaire)
- ✅ Testing subagent 14/14 OK sur l'API GeniusPay sandbox réelle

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
