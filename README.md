# Task Management Platform

A containerized task management platform: React frontend, Express/Node.js backend, PostgreSQL persistence, Redis caching, Prometheus metrics, and Grafana dashboards. Deployable locally via Docker Compose or in-cluster via kind + nginx ingress.

## Architecture

```mermaid
graph TD
    Browser -->|http://localhost:8080| FN[Frontend nginx :80]
    Browser -->|http://tasks.local| ING[nginx Ingress]

    ING -->|/api/*| BE[Express backend :3000]
    ING -->|/| FN

    FN -->|proxy /api/*| BE

    BE --> PG[(PostgreSQL :5432)]
    BE --> RD[(Redis :6379)]
    BE -->|GET /metrics| PROM[Prometheus :9090]
    PROM --> GF[Grafana :3001]
```

**Traffic flow (docker-compose):** Browser → `localhost:8080` (frontend nginx) or directly to `localhost:3000` (backend). API calls must reach the backend at `/api/tasks`; set `VITE_API_URL` to the base including `/api` (e.g. `http://localhost:3000/api`).

**Traffic flow (kind/K8s):** Browser → `tasks.local` → nginx Ingress → `/api/*` to backend service, `/` to frontend service.

---

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) + Docker Compose v2
- [Node.js 20](https://nodejs.org/) (for running tests locally)
- [kubectl](https://kubernetes.io/docs/tasks/tools/)
- [kind](https://kind.sigs.k8s.io/docs/user/quick-start/)

---

## Local Development (Docker Compose)

```bash
git clone <repo-url>
cd task-platform
docker compose up --build
```

| Service    | URL                      |
|------------|--------------------------|
| Frontend   | http://localhost:8080    |
| Backend    | http://localhost:3000    |
| Swagger UI | http://localhost:3000/api-docs |
| Prometheus | http://localhost:9090    |
| Grafana    | http://localhost:3001    |

> **Note:** The `VITE_API_URL` build arg in `docker-compose.yml` is currently set to `http://localhost:3000`. The frontend's `api.js` constructs paths as `${VITE_API_URL}/tasks`, so the value must include the `/api` prefix (e.g. `http://localhost:3000/api`) to match the backend routes at `/api/tasks`. See [Issues & Lessons Learned](#issues-encountered--lessons-learned).

### Running Tests

```bash
cd backend
npm ci
npm test
```

Tests require a running PostgreSQL and Redis. Set these environment variables before running locally outside Docker:

```bash
DATABASE_URL=postgres://taskuser:taskpass@localhost:5432/tasks \
REDIS_URL=redis://localhost:6379 \
npm test
```

Test coverage:
- `GET /health` → 200 `{ status: 'ok' }`
- `POST /api/tasks` with missing `title` → 400
- `POST /api/tasks` with empty/whitespace `title` → 400
- `POST /api/tasks` with valid `title` → 201 with task object

---

## Kubernetes — Local Setup (kind)

### 1. Create the cluster with port mappings

The `kind-config.yaml` at the repo root maps host ports 80 and 443 into the kind control-plane node — this is required for `tasks.local` to be reachable from the host.

```bash
kind create cluster --name task-platform --config kind-config.yaml
```

> Without `--config kind-config.yaml`, the ingress controller binds inside the container but nothing forwards from `localhost:80`, so `http://tasks.local` will time out.

### 2. Build and load images

The k8s deployments reference local image tags (`task-backend:local`, `task-frontend:local`) with `imagePullPolicy: IfNotPresent`. They must be built and loaded into the kind cluster — kind does not pull from a registry for local images.

```bash
docker build -t task-backend:local ./backend

docker build -t task-frontend:local ./frontend \
  --build-arg VITE_API_URL=https://tasks.local/api

kind load docker-image task-backend:local --name task-platform
kind load docker-image task-frontend:local --name task-platform
```

### 3. Apply manifests

Apply in dependency order so the namespace and config exist before workloads start:

```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/secret.yaml
kubectl apply -f k8s/postgres/
kubectl apply -f k8s/redis/
kubectl apply -f k8s/backend/
kubectl apply -f k8s/frontend/
kubectl apply -f k8s/ingress.yaml
```

### 4. Install the nginx ingress controller

```bash
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind/deploy.yaml

kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=90s
```

### 5. Add hosts entry and open the app

```bash
echo "127.0.0.1 tasks.local" | sudo tee -a /etc/hosts
```

Open http://tasks.local.

---

## API Documentation

The backend serves a Swagger UI at `/api-docs` and the raw OpenAPI 3.0 spec at `/api-docs.json`, generated from JSDoc annotations in the route files via `swagger-jsdoc`.

- **Docker Compose:** http://localhost:3000/api-docs
- **kind:** http://tasks.local/api-docs (routed through the `/api` ingress path)

---

## Monitoring

### Prometheus

Prometheus scrapes `backend:3000/metrics` every 15 seconds. The backend exposes:

| Metric | Type | Description |
|--------|------|-------------|
| `task_api_requests_total` | Counter | Request count labelled by `method`, `route`, `status` |
| `process_cpu_seconds_total` | Counter | CPU time (from `prom-client` default metrics) |
| `process_resident_memory_bytes` | Gauge | RSS memory (from `prom-client` default metrics) |

**Docker Compose:** http://localhost:9090

### Grafana

Grafana's datasource and dashboard are provisioned automatically from `monitoring/grafana/provisioning/` (mounted read-only into the container by docker-compose).

**Docker Compose:** http://localhost:3001 — log in with `admin` / `admin`.

The provisioned **Task Platform** dashboard has three panels:

| Panel | Intended query |
|-------|----------------|
| CPU Usage | `rate(process_cpu_seconds_total[5m])` |
| Memory Usage | `process_resident_memory_bytes` |
| Request Rate | `rate(task_api_requests_total[5m])` |

> **Note:** The bundled `dashboard.json` contains `node_process_cpu_seconds_total` and `node_process_resident_memory_bytes` in the CPU and Memory panel queries. These metric names come from `node_exporter` and do not exist in a `prom-client` default-metrics export. The CPU and Memory panels will show no data until their expressions are corrected to `process_cpu_seconds_total` and `process_resident_memory_bytes` respectively. The datasource UID hardcoded in the JSON (`"prometheus"`) may also need to be re-selected after provisioning.

---

## CI/CD Pipeline

The `.github/workflows/ci-cd.yml` pipeline runs on every push to `main` with three sequential jobs:

**1. `test`**
- Spins up `postgres:16` and `redis:7` as job services with health checks
- Sets up Node.js 20 with npm cache keyed on `backend/package-lock.json`
- Runs `npm ci` then `npm test` in the `backend/` directory

**2. `build-and-push`** (runs after `test`)
- Authenticates to GitHub Container Registry (`ghcr.io`) using the auto-provided `GITHUB_TOKEN`
- Uses Docker Buildx to build and push the backend image:
  - `ghcr.io/<owner>/<repo>/backend:<sha>`
  - `ghcr.io/<owner>/<repo>/backend:latest`
- Builds and pushes the frontend image with `VITE_API_URL=https://tasks.local` baked in

**3. `deploy`** (runs after `build-and-push`)
- Decodes the `KUBECONFIG` repository secret (base64) and writes it to `~/.kube/config`
- Applies all manifests with `kubectl apply -R -f k8s/`
- Pins each deployment to the exact SHA-tagged image with `kubectl set image`
- Waits for both rollouts to complete (120 s timeout)

**Required repository secret:**

```bash
# Encode your kubeconfig and add it as a secret named KUBECONFIG
cat ~/.kube/config | base64 | pbcopy   # macOS
cat ~/.kube/config | base64 | xclip    # Linux
```

Go to **GitHub repo → Settings → Secrets and variables → Actions** and create a secret named `KUBECONFIG` with the base64 string.

---

## Environment Variables

| Variable | Where set | Description |
|----------|-----------|-------------|
| `DATABASE_URL` | docker-compose env / k8s deployment | PostgreSQL connection string (`postgres://user:pass@host:5432/db`) |
| `REDIS_URL` | docker-compose env / k8s ConfigMap | Redis connection string (`redis://host:6379`) |
| `PORT` | docker-compose env / k8s ConfigMap | Backend listen port (default: `3000`) |
| `DB_HOST` | k8s ConfigMap | Postgres hostname inside the cluster |
| `DB_PORT` | k8s ConfigMap | Postgres port (default: `5432`) |
| `DB_NAME` | k8s ConfigMap | Database name |
| `DB_USER` | k8s Secret (base64) | Database username |
| `DB_PASSWORD` | k8s Secret (base64) | Database password |
| `POSTGRES_USER` | postgres service env | Initializes the PostgreSQL superuser |
| `POSTGRES_PASSWORD` | postgres service env | Initializes the PostgreSQL password |
| `POSTGRES_DB` | postgres service env | Creates the initial database |
| `VITE_API_URL` | frontend build arg | Base URL for API calls, **must include `/api`** (e.g. `http://localhost:3000/api`) |
| `GF_SECURITY_ADMIN_PASSWORD` | grafana env | Grafana admin password (docker-compose default: `admin`) |

---

## Issues Encountered & Lessons Learned

- **`npm ci` requires `package-lock.json`.** The CI pipeline calls `npm ci` (not `npm install`) to get reproducible installs. `npm ci` exits with an error if `package-lock.json` is absent or out of sync with `package.json`. The lock file must be committed alongside `package.json`.

- **Local images in kind require `kind load docker-image` and `imagePullPolicy: IfNotPresent`.** kind clusters do not share the host Docker daemon's image store. Any image built locally with `docker build` is invisible to the cluster until loaded with `kind load docker-image <name> --name <cluster>`. Setting `imagePullPolicy: IfNotPresent` prevents Kubernetes from attempting a registry pull and failing when the image is present only in the node's local store.

- **nginx reverse-proxy path-prefix conflict.** The nginx `location /api` block proxies requests to the backend without stripping the `/api` prefix — the backend receives the full path `/api/tasks`. The frontend's `api.js` constructs API URLs as `${VITE_API_URL}/tasks`, so `VITE_API_URL` must itself end with `/api`. If it points to the bare backend root (e.g. `http://localhost:3000` instead of `http://localhost:3000/api`), every API request lands at `/tasks` rather than `/api/tasks` and gets a 404.

- **Metric name mismatch between prom-client and the Grafana dashboard.** `prom-client`'s `collectDefaultMetrics` exports CPU and memory under the `process_` prefix (`process_cpu_seconds_total`, `process_resident_memory_bytes`). The bundled `dashboard.json` was written using the `node_exporter` naming convention (`node_process_cpu_seconds_total`, `node_process_resident_memory_bytes`), which does not exist in a prom-client scrape. The CPU and Memory panels show no data until the expressions in the dashboard are corrected to the prom-client names.
