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

## Vérification et démonstration

Scénario à valider depuis un environnement propre :

1. `cp .env.example .env` puis `docker compose up -d --build` et `docker compose ps` (tous les services `healthy`/`running`).
2. Créer, lister, filtrer, terminer et supprimer une tâche depuis React → données persistées dans `mysql_data`.
3. Chat IA : « liste les tâches », « crée une tâche : … », « supprime la tâche 1 » (confirmation UI requise).
4. Vérifier l'affichage de l'outil appelé (`get_tasks`, `create_task`, `complete_task`, `delete_task`) et de son statut.
5. `docker compose exec backend php artisan test` → 8 tests OK (validation, accès interdit, cycle complet).
6. `GET http://localhost:8081/health` et `GET http://localhost:8081/tools` (découverte MCP).
7. Sans `OPENAI_API_KEY` : le routeur de secours reste fonctionnel ; avec une clé absente/invalide, aucune clé n'est exposée au frontend.
8. `docker compose stop mcp-server` puis demande chat → erreur gérée, puis `docker compose start mcp-server` → reconnexion automatique.
9. `docker compose restart mysql` puis `docker compose down` (sans `-v`) → les données persistent au redémarrage.

## Workflow Git (une branche par tâche)

```bash
git checkout -b nom-de-la-tache
# travailler puis vérifier
git add .
git commit -m "Description de la tache"
git push -u origin nom-de-la-tache
git checkout master
git merge nom-de-la-tache
git push origin master
git push origin --delete nom-de-la-tache
git branch -d nom-de-la-tache
```

`origin` est le dépôt distant ; `master` reçoit les livrables validés.
