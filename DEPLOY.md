# Deploy online with Render

This deploys the whole app: React frontend, FastAPI backend and PostgreSQL.

The frontend runs as an nginx web service rather than a Render static site because the
browser must reach `/api`, `/media`, `/docs` and `/ws` on the **same origin**. nginx
proxies those paths server-side to the API's Render hostname, so no browser CORS
configuration is required for normal use and WebSocket upgrades keep working.

## 1. Prerequisites

- Push the latest code (including `render.yaml`) to the branch you want to deploy
  (`main` by default).
- A Render account connected to that Git provider.
- Local changes committed — Render builds from Git, not from your working directory.

## 2. Create the stack

1. In the Render Dashboard, click **New → Blueprint**.
2. Connect the repository and select the branch.
3. Render reads `render.yaml` and shows three resources:
   - `progeny-app` — the web app
   - `progeny-api` — the API
   - `progeny-db` — PostgreSQL
4. Click **Apply**. `JWT_SECRET` is generated automatically; do not replace it with a
   short readable value.

First build takes a few minutes. When it finishes:

- App: `https://progeny-app.onrender.com`
- API health: `https://progeny-api.onrender.com/health` → `{"status":"ok",...}`

If a service name is already taken, Render gives it a suffixed hostname. Update
`CORS_ORIGINS` on `progeny-api` to the actual app hostname in that case.

## 3. First login

`DEMO_MODE` is `true` in the blueprint, so the login page offers demo accounts.
Password for all of them: `DemoPass123!`.

| Email | Role |
| --- | --- |
| `admin@progeny.local` | administrator |
| `operator@progeny.local` | technical_operator |
| `farmer@progeny.local` | farmer |

## 4. Smoke check

1. Open the app URL, log in as the operator, and confirm telemetry loads.
2. Refresh a deep link such as `/analytics` — the SPA rewrite must still serve the app.
3. Open an irrigation action and confirm the explicit `CONFIRM` step is enforced.
4. Open an uploaded crop image or intrusion photo — `/media/...` must load through
   nginx, not 404 on the frontend host.
5. Check the browser network tab for `wss://<app-host>/ws?token=...` connecting.
6. Hit `https://progeny-api.onrender.com/health` and confirm `demo_mode` matches your
   intended setting.

## 5. Going beyond a demo

- Set `DEMO_MODE` to `false` on `progeny-api` and redeploy. The bootstrap admin
  (`admin@progeny.local` / `ChangeMe123!Progeny`) must be changed immediately.
- Add custom domains to both services and set `CORS_ORIGINS` to the app domain.
- Keep `JWT_SECRET` secret. Rotating it logs everyone out.
- Uploaded images live on the 1 GB disk mounted at `/app/data`. Backups written by
  `scripts/backup.py` go to `/app/data/backups`; schedule them externally. A disk
  pins the service to one instance.
- The API uses `create_all` for schema setup. Introduce migrations before evolving a
  production database.
- The in-process rate limiter is per instance. Use a shared limiter if you scale out.
- MQTT, Modbus and model inference remain unconfigured until their environment
  variables are set. The PLC keeps final pump authority; never treat this web app as
  a safety controller.

## Cost

The blueprint uses `0.5c-512mb` for each web service and `0.5c-1g` for PostgreSQL.
To reduce cost, the frontend can be changed to `free`, but free web services sleep
after inactivity and the first request after a pause will be slow. The API must stay
on a paid plan because it has a persistent disk for uploads and backups.

## Local Docker still works

`docker-compose.yml` now passes `PORT=80` and `BACKEND_HOSTPORT=backend:8000` to the
frontend, so `docker compose up --build` behaves exactly as before.
