# Atelier Visuel

**Studio de production photo IA pour e-commerce.**
Transformez une photo produit en catalogue complet : mannequin réaliste, ghost mannequin, lifestyle, recolorisation multi-teintes, embellissement lumière, et suppression de filigranes. Paiements Mobile Money + cartes via GeniusPay.

---

## 🧱 Architecture

| Couche | Techno |
| --- | --- |
| Frontend | React 18 + Tailwind + shadcn/ui + Phosphor Icons |
| Backend | FastAPI (async) + Uvicorn |
| Base de données | MongoDB (Motor async driver) |
| Stockage fichiers | Emergent Object Storage (HTTP, accessible depuis n'importe quel déploiement) |
| IA | Gemini Nano Banana (studio) + OpenAI GPT Image 1 (filigranes) via la clé Emergent universelle |
| Paiements | GeniusPay (Mobile Money + cartes en Afrique de l'Ouest/Centrale) |
| Authentification | JWT (bcrypt + httpOnly cookies + Bearer header) |

---

## 🗂 Arborescence

```
.
├── backend/
│   ├── server.py              # Application FastAPI complète
│   ├── requirements.txt
│   ├── Dockerfile
│   ├── .env.example
│   └── tests/
├── frontend/
│   ├── src/
│   │   ├── pages/             # Landing, Studio, Watermarks, Pro, Dashboard, Results, ...
│   │   ├── components/        # Navbar, TrialBanner, UploadDropzone, VariantCard, ...
│   │   ├── contexts/          # AuthContext
│   │   └── lib/               # api.js (axios configuré)
│   ├── public/
│   ├── package.json
│   ├── Dockerfile
│   └── .env.example
├── docker-compose.yml
├── .gitignore
└── README.md
```

---

## ⚙️ Variables d'environnement

Créez un `backend/.env` et un `frontend/.env` à partir des fichiers `.env.example` fournis.

### Backend (`backend/.env`)

| Variable | Description | Requis |
| --- | --- | --- |
| `MONGO_URL` | URI MongoDB (ex. `mongodb://localhost:27017`) | ✅ |
| `DB_NAME` | Nom de la base | ✅ |
| `JWT_SECRET` | Secret JWT — générez : `openssl rand -hex 48` | ✅ |
| `CORS_ORIGINS` | Origines CORS séparées par virgule (`*` en dev) | ✅ |
| `FRONTEND_URL` | URL publique du front (fallback GeniusPay) | Production |
| `EMERGENT_LLM_KEY` | Clé universelle Emergent pour les appels IA | ✅ |
| `APP_NAME` | Préfixe utilisé dans les chemins de stockage | ✅ |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Admin créé automatiquement au démarrage | ✅ |
| `GENIUSPAY_API_KEY` / `GENIUSPAY_API_SECRET` | Identifiants GeniusPay (`pk_live_*` / `sk_live_*`) | ✅ |
| `GENIUSPAY_ENV` | `sandbox` ou `live` | ✅ |
| `GENIUSPAY_BASE_URL` | `https://pay.genius.ci/api/v1/merchant` | ✅ |
| `GENIUSPAY_WEBHOOK_SECRET` | `whsec_live_...` — obligatoire en production | ✅ prod |
| `SLACK_WEBHOOK_URL` | Notifications admin sur chaque paiement réussi | — |

### Frontend (`frontend/.env`)

| Variable | Description |
| --- | --- |
| `REACT_APP_BACKEND_URL` | URL publique du backend (ex. `https://api.atelier-visuel.com`) |

---

## 🛠 Développement local

### Prérequis
- Python 3.11
- Node 18+
- Yarn (⚠️ ne pas utiliser npm)
- MongoDB 6+ (ou `docker compose up mongo`)

### Backend
```bash
cd backend
cp .env.example .env   # puis remplir les valeurs
pip install --extra-index-url https://d33sy5i8bnduwe.cloudfront.net/simple/ -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8001 --reload
```

### Frontend
```bash
cd frontend
cp .env.example .env   # REACT_APP_BACKEND_URL=http://localhost:8001
yarn install
yarn start             # démarre sur http://localhost:3000
```

Compte admin créé automatiquement selon `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

---

## 🐳 Déploiement Docker (recommandé)

Un `docker-compose.yml` est fourni à la racine.

```bash
# 1. Créer backend/.env + frontend/.env
cp backend/.env.example backend/.env && $EDITOR backend/.env
cp frontend/.env.example frontend/.env && $EDITOR frontend/.env

# 2. Build + lancer
REACT_APP_BACKEND_URL="https://api.votredomaine.com" docker compose up -d --build

# 3. Logs
docker compose logs -f backend
```

Services exposés :
- Frontend (nginx servant le build React) : port `80`
- Backend (FastAPI) : port `8001`
- MongoDB : réseau interne uniquement (non exposé)

Pour la production, placez un reverse proxy (Traefik, nginx, Caddy) devant avec TLS (Let's Encrypt).

---

## ☁️ Déploiement PaaS (sans Docker)

### Railway / Render / Fly.io
1. **Backend** : déployer `/backend`, commande de start `uvicorn server:app --host 0.0.0.0 --port $PORT`. Renseigner toutes les variables d'env listées plus haut.
2. **Frontend** : déployer `/frontend` en mode "static site". Build : `yarn build`. Publish dir : `build`. Définir `REACT_APP_BACKEND_URL` **avant** le build.
3. **MongoDB** : utilisez [MongoDB Atlas](https://www.mongodb.com/atlas) (512 Mo gratuits) et collez l'URI de connexion dans `MONGO_URL`.

### VPS (Ubuntu + nginx)
1. `apt install mongodb python3.11 nodejs` (ou utiliser Atlas)
2. Backend en service `systemd` écoutant `127.0.0.1:8001`, lancé par Uvicorn/Gunicorn
3. Frontend : `yarn build`, copier `build/` dans `/var/www/atelier-visuel`
4. Nginx : servir le `build/` + proxy `location /api/ { proxy_pass http://127.0.0.1:8001; }`
5. TLS : `certbot --nginx -d atelier-visuel.com`

---

## 💳 Activation GeniusPay en production

Une fois les clés `pk_live_*` / `sk_live_*` en place :

1. Dashboard GeniusPay → **Webhooks** → *Créer*
2. URL : `https://api.votredomaine.com/api/payments/webhook`
3. Événements : `payment.success`, `payment.failed`, `payment.expired`, `payment.cancelled`
4. Copiez le `whsec_live_...` retourné (visible **une seule fois**) dans `GENIUSPAY_WEBHOOK_SECRET`
5. Redémarrez le backend
6. Testez un paiement réel de 200 FCFA (minimum GeniusPay) pour vérifier l'activation automatique du plan

**Important** : `GENIUSPAY_ENV=live` + `GENIUSPAY_WEBHOOK_SECRET` configurés ⇒ l'endpoint sandbox de secours (`/payments/{ref}/confirm-sandbox`) est automatiquement désactivé.

---

## 🔔 Notifications Slack

Chaque abonnement activé déclenche une notification dans votre canal Slack si `SLACK_WEBHOOK_URL` est renseignée.

1. [https://api.slack.com/apps](https://api.slack.com/apps) → votre app → **Incoming Webhooks**
2. Ajouter un webhook sur le canal souhaité (ex. `#ventes-atelier`)
3. Copier l'URL `https://hooks.slack.com/services/T.../B.../...` dans `SLACK_WEBHOOK_URL`

---

## 🧪 Tests

```bash
cd backend
pytest tests/ -v
```

Les tests frappent la vraie API GeniusPay sandbox (aucune transaction réelle) — lancez-les avec `GENIUSPAY_ENV=sandbox` pour éviter les erreurs.

---

## 🚨 Sécurité — checklist avant production

- [ ] `JWT_SECRET` généré avec `openssl rand -hex 48` (pas la valeur par défaut)
- [ ] `ADMIN_PASSWORD` changé
- [ ] `CORS_ORIGINS` limité à vos domaines réels (pas `*`)
- [ ] `GENIUSPAY_ENV=live` + `GENIUSPAY_WEBHOOK_SECRET` configuré
- [ ] HTTPS partout (certbot/Let's Encrypt)
- [ ] MongoDB : authentification activée + accès restreint au réseau interne
- [ ] Sauvegardes MongoDB automatiques (mongodump quotidien)
- [ ] Logs centralisés (ex. Papertrail, Datadog, Loki)

---

## 📋 Endpoints API

| Méthode | Route | Description |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Création de compte |
| `POST` | `/api/auth/login` | Connexion |
| `GET` | `/api/auth/me` | Profil utilisateur + plan |
| `POST` | `/api/auth/logout` | Déconnexion |
| `POST` | `/api/generations` | Lancer une production (5 modules) |
| `GET` | `/api/generations/{id}` | Résultat d'une production |
| `POST` | `/api/watermarks/batch` | Lot de suppression de filigranes (jusqu'à 10 images) |
| `GET` | `/api/watermarks/{id}/zip` | Télécharger un lot en ZIP |
| `GET` | `/api/plans` | Liste des plans + moyens de paiement |
| `POST` | `/api/subscriptions/start-trial` | Activer l'essai 7 jours |
| `POST` | `/api/payments/{provider}/initiate` | Créer un checkout GeniusPay |
| `GET` | `/api/payments/{reference}/status` | Polling du statut |
| `POST` | `/api/payments/webhook` | Webhook GeniusPay signé (HMAC-SHA256) |
| `GET` | `/api/files/{path}` | Servir une image privée (authentifié) |

---

## 📄 Licence

Code propriétaire — © 2026 Atelier Visuel.
