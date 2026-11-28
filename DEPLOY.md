# Free online deployment

This hosts the app at a Firebase Hosting `*.web.app` URL, with the FastAPI backend
on Uppcoder Spark and PostgreSQL on the same Uppcoder stack. Both need no credit
card.

The frontend is already deployed at <https://progeny-platform-20261128.web.app>
using Firebase project `progeny-platform-20261128`. The API URL is not live yet;
create the Uppcoder stack, then set `frontend/.env.production` and rebuild the
frontend before trying to log in.

```text
Browser ──> Firebase Hosting (static React app)   https://<project>.web.app
         └─> Uppcoder Spark (always-on FastAPI)     https://<app>.<uppcoder-domain>
                    └─> Uppcoder PostgreSQL
```

Trade-offs:

- Firebase Hosting serves only the built frontend. API calls go directly from the
  browser to the Uppcoder HTTPS URL, so CORS must include the Firebase origin.
- `VITE_API_BASE_URL` is baked into the bundle by `frontend/.env.production`.
  Changing the API URL requires a frontend rebuild and redeploy.
- Uppcoder Spark gives one app, one PostgreSQL database, 2 GB memory, 2 GB disk,
  nightly backups, and no time limit on the free plan.
- Uploads live on the app disk. That disk persists, but keep backups before any
  destructive stack rebuild.
- The backend uses in-process WebSocket, demo-tick and rate-limit state. Run one
  API worker only, as `startup-app.sh` does.
- Uppcoder does not clearly document WebSocket proxying. Verify `/ws` immediately
  after deployment; if it fails, check the browser network tab for
  `wss://<api-host>/ws?token=...` before treating the stack as finished.

## 1. Create the free Uppcoder stack

1. Sign up at <https://portal.uppcoder.com>.
2. Go to **Billing → Available Plans → Spark → Start free**. Confirm your email
   address using the link Uppcoder sends.
3. Go to **Stacks → Create → Blank stack**.
4. Add **FastAPI**, then add **PostgreSQL** to the same stack.
5. Name the app and set a PostgreSQL username and password. Keep public access
   enabled so Firebase can call the API.
6. On the FastAPI card, connect the GitHub repository:
   `https://github.com/harshvardhan1311/Progrny_Pole.git`, branch `main`. Add an
   access token if the repository is private.
7. Deploy. The stack page shows the app's HTTPS address. Switch the stack to
   **Public** so anyone with the Firebase URL can call the API.

## 2. Configure the API environment

Set these on the FastAPI card or in the app's environment settings:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Use the value injected by the PostgreSQL card; do not commit it. |
| `JWT_SECRET` | A long random string, e.g. from `python -c "import secrets; print(secrets.token_urlsafe(48))"`. |
| `CORS_ORIGINS` | `https://progeny-platform-20261128.web.app` |
| `DEMO_MODE` | `true` |
| `DEMO_INTERVAL_SECONDS` | `15` |
| `TOKEN_TTL_HOURS` | `12` |
| `UPLOAD_DIR` | `uploads` |
| `TRUST_PROXY_HEADERS` | `true` |
| `RATE_LIMIT_PER_MINUTE` | `300` |
| `RATE_LIMIT_EXEMPT_PATHS` | `/health,/docs,/redoc,/openapi.json` |
| `OFFLINE_NODE_SECONDS` | `900` |

Do not set a second web process or increase uvicorn workers; the app keeps live
state in one process.

Uppcoder starts `uvicorn main:app` from the app folder. The repository-root
`main.py` imports the FastAPI object from `backend/app/main.py` and adds any
workspace-local pixi `site-packages` to `sys.path`, so the app works even when
the host starts uvicorn from a shared environment and does not expose a
start-command field.

The repository root also contains `startup-app.sh` for hosts that can run a
custom start command. It moves into `backend/`, installs `requirements.txt`,
creates the upload/backup folders, and starts:

```bash
python -m uvicorn app.main:app --host 0.0.0.0 --port "$PORT" --workers 1
```

Health check: `https://<api-url>/health` should return
`{"status":"ok","demo_mode":true,"version":"1.0.0"}`.

## 3. Point the frontend at the API

Replace the placeholder in `frontend/.env.production` with the HTTPS address from
the Uppcoder stack page:

```text
VITE_API_BASE_URL=https://<api-url-from-uppcoder>
```

Then rebuild and redeploy Firebase:

```bash
cd frontend && npm run build && cd ..
firebase deploy --only hosting --project progeny-platform-20261128
```

### Firebase GitHub integration (optional)

1. In the Firebase console, select `progeny-platform-20261128`.
2. Go to **Hosting → Get started** and connect the GitHub repo.
3. Set root directory `frontend`, build command `npm ci && npm run build`, output
   directory `dist`.
4. Firebase uses `firebase.json` at the repo root for the SPA rewrite.

### Firebase CLI (manual)

```bash
npm install -g firebase-tools
firebase login
firebase use progeny-platform-20261128
cd frontend && npm ci && npm run build && cd ..
firebase deploy --only hosting --project progeny-platform-20261128
```

## 4. First login and smoke check

`DEMO_MODE` is `true`, so the login page offers demo accounts. Password for all:
`DemoPass123!`.

| Email | Role |
| --- | --- |
| `admin@progeny.local` | administrator |
| `operator@progeny.local` | technical_operator |
| `farmer@progeny.local` | farmer |

Check:

1. `GET /health` on the API URL returns `demo_mode: true`.
2. Log in at <https://progeny-platform-20261128.web.app> and confirm telemetry loads.
3. Refresh a deep link such as `/analytics` — the hosting rewrite must serve the app.
4. Confirm the irrigation `CONFIRM` step is enforced.
5. In the browser network tab, confirm `wss://<api-host>/ws?token=...` opens and
   receives events. If it does not, verify Uppcoder's WebSocket proxy support
   before going live.
6. Open a media URL from the app and confirm `/media/<name>` returns the image.
7. Check both Firebase and Uppcoder logs for errors during the smoke pass.

## 5. Before treating this as real

- Set `DEMO_MODE` to `false` on the Uppcoder app and redeploy. The bootstrap admin
  (`admin@progeny.local` / `ChangeMe123!Progeny`) must be changed immediately.
- Keep `CORS_ORIGINS` exact; do not use `*` with credentials.
- The bundled rate limiter and WebSocket bus are in-process; use shared
  infrastructure if you ever scale beyond one worker.
- MQTT, Modbus and model inference stay unconfigured until their environment
  variables are set. The PLC keeps final pump authority; this web app is not a
  safety controller.

## Local Docker still works

`docker-compose.yml` passes `PORT=80`, `BACKEND_SCHEME=http` and
`BACKEND_UPSTREAM=backend:8000` to nginx, so `docker compose up --build` keeps
serving the app at <http://localhost:8080> with all paths on one origin.
