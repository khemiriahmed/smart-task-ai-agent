# SmartTask AI Agent

MVP local 100 % Docker : Laravel API + React/Vite + MySQL + MCP Server + AI Agent.

## Démarrage

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
```

Application : http://localhost:5173 — API : http://localhost:8000/api — Agent : http://localhost:8081

## Commandes utiles

```bash
docker compose logs -f
docker compose exec backend php artisan migrate
docker compose exec backend php artisan test
docker compose down
docker compose down -v   # supprime aussi le volume MySQL
```

## MCP Server (interne)

- Endpoint MCP : `http://mcp-server:3000/mcp` (réseau Docker uniquement)
- Healthcheck : `http://mcp-server:3000/health`
- Tools : `get_tasks`, `create_task`, `complete_task`, `delete_task` (confirmation explicite requise)
- Resource : `tasks://all` — Prompt : `daily_report`

## Architecture

- `frontend` (5173) : React/Vite, navigateur → API `localhost:8000` et agent `localhost:8081`.
- `backend` (8000) : Laravel, validation et authorization ; `X-User-Id` identifie l'utilisateur démo.
- `mysql` : volume nommé `mysql_data`, healthcheck, non exposé sur l'hôte.
- `mcp-server` : Tools `get_tasks`, `create_task`, `complete_task`, `delete_task` + Resource `tasks://all` et Prompt `daily_report`.
- `ai-agent` (8081) : MCP Client + fournisseur IA ; endpoints `POST /chat`, `GET /health`, `GET /tools`.

Communication inter-conteneurs via noms DNS Compose : `mysql`, `backend`, `mcp-server`. Ne pas utiliser `localhost` entre conteneurs.

## Flux d'une demande

React → `ai-agent /chat` → décision IA (ou repli sans clé) → tool call MCP → `mcp-server /mcp` → API Laravel → MySQL → résultat renvoyé et affiché avec l'outil appelé et son statut.

La suppression demande `confirmation: true` explicite (bouton « Confirmer » dans le chat). Sans `OPENAI_API_KEY`, l'agent utilise un routeur de secours déterministe pour la démo.

Le chat affiche la réponse, le nom de l'outil appelé et son statut (`success`/`error`), ainsi que les états de chargement, d'erreur et de confirmation.

## Variables d'environnement

Voir `.env.example`. Les secrets restent dans `.env` local non versionné.

## Workflow Git (un commit par jour)

```bash
git checkout -b jour-1
# travailler puis vérifier
git add .
git commit -m "Jour 1: socle Docker"
git push -u origin jour-1
git checkout master
git merge jour-1
git push origin master
git branch -d jour-1
```

Répéter avec `jour-2` … `jour-7`. `origin` est le dépôt distant ; `master` reçoit les livrables validés de chaque journée.
