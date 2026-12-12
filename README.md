# Regional Product Manager

Manage product titles, HTML descriptions and SEO fields for UK, EU and Australian stores from one US Shopify master store. Each deployment and database belongs to one master. Install the app on the master and each destination through Shopify so each has an offline session with `write_products` access.

## Publishing

US publishes update the Shopify product directly. Regional publishes write a versioned JSON metafield under `regional.uk`, `regional.eu` or `regional.au`. The editor submits the digest it displayed. Shopify's [compare-and-set operation](https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/metafieldsSet) rejects stale edits, including competing first publishes. Reload and review the other edit before trying again.

A confirmed regional publish queues a sync job. Signed master-store product webhooks also enqueue observed versions. Duplicate deliveries are safe. Destination webhooks do not enqueue work. The worker reads the published version, resolves the regional product mapping and updates the target using its [offline Admin API session](https://shopify.dev/docs/api/shopify-app-react-router/latest/unauthenticated/unauthenticated-admin). If a newer version exists, it queues that version and marks the old one superseded.

The worker serializes updates within each region using PostgreSQL transaction locks. A crash releases the lock. A retried write may reapply the same fields if Shopify accepted it before the database commit. A successful sync clears only the draft revision open at publish time. It preserves newer drafts and legacy drafts without a revision marker. Failures retry after 30, 60 and 120 seconds. The dashboard shows totals, recent jobs and failure reasons.

## Quick start: exact commands for any laptop

Run every command from a terminal: **PowerShell** on Windows, **Terminal** on macOS/Linux. The commands are the same on all systems unless a block says otherwise.

### A. First time on a new laptop

**A1. Install the tools (once per laptop).** Skip any you already have.

Windows (PowerShell):

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Docker.DockerDesktop -e
```

macOS (with [Homebrew](https://brew.sh)):

```bash
brew install git node
brew install --cask docker
```

Linux (Ubuntu/Debian): install Git, [Node.js 24](https://nodejs.org/en/download) and [Docker Engine](https://docs.docker.com/engine/install/).

Close and reopen the terminal, **start Docker Desktop** and wait until it says it is running. Then check the versions (Node must be 22.15+ or 24) and install the Shopify CLI:

```bash
git --version
node -v
docker -v
npm install -g @shopify/cli@latest
shopify version
```

**A2. Get the code and the database.**

```bash
git clone https://github.com/pavithra03042006/regional-product-manager.git
cd regional-product-manager
npm ci
docker run -d --name rpm-postgres --restart unless-stopped -e POSTGRES_USER=rpm -e POSTGRES_PASSWORD=rpm -e POSTGRES_DB=regional_dev -p 5432:5432 postgres:16
```

**A3. Fill in `.env`.** The file is already in the repo and its `DATABASE_URL` matches the Docker database above. Open it in any editor:

```bash
code .env
```

(or `notepad .env` on Windows, `open -e .env` on macOS) and set your store domains, the `xxx.myshopify.com` ones from Shopify admin -> Settings -> Domains:

```dotenv
MASTER_SHOP_DOMAIN=your-master-store.myshopify.com
UK_SHOP_DOMAIN=your-uk-store.myshopify.com
EU_SHOP_DOMAIN=
AU_SHOP_DOMAIN=
```

**A4. Check, link and run.**

```bash
npm run check:env
npm run config:link
npm run dev
```

- `check:env` must end with `Environment looks good.` Otherwise fix the `FAIL` line in `.env` and run it again.
- `config:link`: log in to Shopify and pick the app (or create one). Only needed the first time on each laptop.
- `npm run dev`: pick the store from `MASTER_SHOP_DOMAIN` when asked, then press `p` to open the app and click **Install**. It creates the database tables and runs the sync worker, so this one terminal is all you need. Keep it open.

**A5. Finish in Shopify (once).**

1. Install the app on each regional store: open the app URL that `npm run dev` printed with `?shop=your-uk-store.myshopify.com` added, and click **Install**.
2. Give each regional product the **same URL handle** as its master product (Products -> product -> Search engine listing). Products are matched by handle.
3. Open the app's **Dashboard** in the master store. The *Setup checklist* shows ✅ for everything that is ready and says what is missing.

### B. Every time after that (same laptop)

Start Docker Desktop, then:

```bash
cd regional-product-manager
docker start rpm-postgres
npm run dev
```

Press `p` to open the app. Stop it with `Ctrl+C`.

### C. Getting the latest code (after someone pushes changes)

```bash
cd regional-product-manager
git pull --autostash origin main
npm ci
docker start rpm-postgres
npm run dev
```

`--autostash` keeps your own `.env` edits and the URL changes `npm run dev` writes to `shopify.app.toml`. If git reports a conflict in `.env`, open it, keep your store domains, delete the `<<<<<<<`, `=======` and `>>>>>>>` marker lines, save, then run `git reset`. `npm run dev` applies any new database migrations itself.

### D. Downloaded the ZIP instead of cloning?

A ZIP folder cannot `git pull`. Clone it properly once and copy your settings over:

```bash
git clone https://github.com/pavithra03042006/regional-product-manager.git
```

Copy `.env` from the old folder into the new `regional-product-manager` folder, then follow A2 from `cd regional-product-manager` (skip `docker run` if `rpm-postgres` already exists) and A4.

### E. Start completely fresh (deletes all local data)

```bash
docker rm -f rpm-postgres
docker run -d --name rpm-postgres --restart unless-stopped -e POSTGRES_USER=rpm -e POSTGRES_PASSWORD=rpm -e POSTGRES_DB=regional_dev -p 5432:5432 postgres:16
npm run dev
```

If port 5432 is already taken by a PostgreSQL installed on the laptop, either stop that service or use `-p 5433:5432` in `docker run` and change `DATABASE_URL` in `.env` to `...@localhost:5433/regional_dev`.

The rest of this README explains each step in detail.

## Run it locally (straight after `git clone`)

### 0. Install once per machine

| Tool | Version | Check |
| --- | --- | --- |
| Git | any | `git --version` |
| Node.js | 22.15+ (Node 22 line) or 24 LTS | `node -v` |
| PostgreSQL | 14+ (or Docker Desktop to run it in a container) | `psql --version` / `docker -v` |
| Shopify CLI | latest | `shopify version` |

```bash
npm install -g @shopify/cli@latest
```

You also need a [Shopify Partner account](https://partners.shopify.com) with at least one development store (the **master**), plus one per region you want to test (UK / EU / AU).

### 1. Clone and install

```bash
git clone https://github.com/pavithra03042006/regional-product-manager.git
cd regional-product-manager
npm ci
```

### 2. Create a database

Pick **one**.

Docker (any OS):

```bash
docker run -d --name rpm-postgres -e POSTGRES_USER=rpm -e POSTGRES_PASSWORD=rpm -e POSTGRES_DB=regional_dev -p 5432:5432 postgres:16
```

Existing PostgreSQL install:

```bash
createdb -U postgres regional_dev
```

### 3. Fill in `.env`

`.env` is committed in this repo and already matches the Docker database from step 2. If it is ever missing, create a file named `.env` next to `package.json` with the content below. Set **`MASTER_SHOP_DOMAIN`** to your master store's `xxx.myshopify.com` domain (Shopify admin -> Settings -> Domains, not a custom domain). Leaving it empty is what causes *"Master store is not configured"*. Add `UK_SHOP_DOMAIN` / `EU_SHOP_DOMAIN` / `AU_SHOP_DOMAIN` for each region you use. If you use your own PostgreSQL instead of Docker, change `DATABASE_URL` too.

```dotenv
DATABASE_URL=postgresql://rpm:rpm@localhost:5432/regional_dev
SCOPES=write_products
MASTER_SHOP_DOMAIN=your-master-store.myshopify.com
UK_SHOP_DOMAIN=your-uk-store.myshopify.com
EU_SHOP_DOMAIN=
AU_SHOP_DOMAIN=
# Only for `npm start` / the worker; `npm run dev` sets these itself.
SHOPIFY_API_KEY=
SHOPIFY_API_SECRET=
SHOPIFY_APP_URL=
```

The app, the worker and Prisma all read `.env` from the project root automatically. Real environment variables (Shopify CLI, Docker, your host) take precedence over it.

### 4. Check the configuration and create the tables

```bash
npm run check:env
npm run setup
```

`check:env` must end with `Environment looks good.` If it prints `FAIL`, fix that line in `.env` and run it again. `setup` generates Prisma Client and applies the migrations. (Both also run automatically: `npm run dev` runs the check and the migrations, `npm start` runs the migrations.)

### 5. Link to your Shopify app (first run on each machine)

```bash
npm run config:link
```

Log in, then choose your existing app (or create a new one). This writes the app's `client_id` into `shopify.app.toml`.

### 6. Start the app

```bash
npm run dev
```

When the CLI asks for a store, choose **the same store as `MASTER_SHOP_DOMAIN`**. Press `p` to open it and install the app. Then install the app on each regional store as well (open the preview URL with `?shop=your-uk-store.myshopify.com`) so each one has an offline session.

### 7. Publish

Regions are registered automatically from `.env`, and the sync worker runs inside the app (no second terminal). Make sure each regional store has a product with the same handle as the master product, then edit the product in the master store, pick a region and click **Publish**. The dashboard's *Recent sync jobs* shows the result or tells you exactly what to fix.

Running `npm run worker` in a second terminal as well is harmless: jobs are locked in the database, so they never run twice. To use only an external worker, set `SYNC_WORKER_IN_WEB=false` in `.env`.

### Troubleshooting

| Message | Cause | Fix |
| --- | --- | --- |
| `Master store is not configured: MASTER_SHOP_DOMAIN is not set` | No `.env`, or the line is missing | Do step 3, then restart `npm run dev` |
| `npm run dev` stops with `FAIL ...` before starting | The pre-flight check found a problem | Fix the line it names in `.env` (or start PostgreSQL), then run `npm run dev` again |
| Sync job: `The ... store ... has not installed the app` | That store has no app session yet | Open the app once in that store's admin (`?shop=that-store.myshopify.com`) |
| Sync job: `No product with handle "..." in ...` | The regional store has no product with the master product's handle | Create it there with the same handle (or add a row to `product_mappings`). It retries automatically |
| Sync job: `The UK store is not configured` | `UK_SHOP_DOMAIN` (or EU/AU) missing or invalid | Set it in `.env` and restart |
| Jobs stay *Waiting* | The app has not been opened since it started, or `SYNC_WORKER_IN_WEB=false` without a worker | Open the app once, or run `npm run worker` |
| "Something went wrong ... database is unreachable" | PostgreSQL stopped | `docker start rpm-postgres`, then reload |
| `Master store is not configured: MASTER_SHOP_DOMAIN="..." is not a valid ...` | The value is a placeholder or a custom domain | Use the store's `xxx.myshopify.com` domain. Quotes, `https://`, a trailing `/` and upper case are accepted |
| `Master store access required` | You opened the app in a store that is not `MASTER_SHOP_DOMAIN` | Open it in the master store, or change `MASTER_SHOP_DOMAIN` and restart |
| `DATABASE_URL cannot connect` | PostgreSQL is not running or the URL is wrong | Start PostgreSQL / the Docker container and check user, password, port and database name |
| `Error: Bad Request` (in `singleFetchAction`) when saving | The form was posted from a host React Router doesn't trust (CSRF check) | Pull the latest `main` and restart `npm run dev`. Tunnels (`*.trycloudflare.com`) and `SHOPIFY_APP_URL` are trusted automatically; add other hosts (e.g. a custom tunnel or proxy) as a comma-separated `ALLOWED_ACTION_ORIGINS` in `.env` |
| `npm run dev` asks you to log in or pick an app you don't own | `shopify.app.toml` points at someone else's app | Run `npm run config:link` |

Restart `npm run dev` and `npm run worker` after every `.env` change.

### Tests

```bash
npm test
```

Database integration test (uses a separate, disposable database). With Docker from step 2:

```bash
docker exec rpm-postgres createdb -U rpm regional_test
```

macOS / Linux:

```bash
TEST_DATABASE_URL=postgresql://rpm:rpm@localhost:5432/regional_test npm run test:db
```

Windows (PowerShell):

```powershell
$env:TEST_DATABASE_URL="postgresql://rpm:rpm@localhost:5432/regional_test"; npm run test:db
```

Full CI check list:

```bash
npm run graphql-codegen
npm run typecheck
npm run lint
npm run build
npm audit --include=dev --audit-level=low
```

### Production

```bash
npm ci
npm run setup
npm run build
npm start
```

The sync worker runs inside the web process by default. To run it separately instead, set `SYNC_WORKER_IN_WEB=false` and run `npm run worker` as a second supervised process with the same environment and database. Set every variable from step 3 (including `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET` and your public HTTPS `SHOPIFY_APP_URL`) in the host's environment or in `.env`. `npm run build` trusts form posts from the host in `SHOPIFY_APP_URL`, so set it before building (plus `ALLOWED_ACTION_ORIGINS` for any extra host). Configure the deployed app URL, redirect URLs and webhook subscriptions with `npm run deploy`. For a scheduler instead of a long-running worker, `npm run worker -- --once` drains eligible jobs and exits; schedule it repeatedly so delayed retries run. The Docker image supports a second service using the worker command. Back up an existing production database before upgrading.

## Regions and mappings

**Nothing to do by default.** Regions are created from `UK_SHOP_DOMAIN`, `EU_SHOP_DOMAIN` and `AU_SHOP_DOMAIN` when the app or worker starts, and a master product is mapped to the regional product with the same handle the first time it syncs.

Only if the handles differ, add the mapping yourself. Regions can also be registered by POSTing JSON (`code`, `name`, `shop_domain`) to `/app/api/regions` from an authenticated master-store session. Replace the sample domain and product IDs below.

```sql
INSERT INTO regions (code, name, shop_domain, updated_at)
VALUES ('uk', 'United Kingdom', 'your-uk-store.myshopify.com', now());
INSERT INTO product_mappings (master_product_id, region_code, target_product_id, updated_at)
VALUES ('gid://shopify/Product/111', 'uk', 'gid://shopify/Product/222', now());
```

From the master store, publish a mapped test product. Verify the destination fields and the dashboard's success status. For a terminal failure, correct the configuration or content and publish a new version.

## Verification

`npm test` runs unit tests. Set `TEST_DATABASE_URL` to a disposable PostgreSQL database and run `npm run test:db`. The suite creates and removes a unique schema, applies all migrations and exercises region creation, duplicate jobs, concurrent workers, superseded versions, retries and draft cleanup with simulated Shopify responses.

Run `npm run graphql-codegen` to verify the app's operations against its pinned Shopify Admin API schema. Then run `npm run typecheck`, `npm run lint`, `npm run build` and `npm audit --include=dev --audit-level=low`. GitHub Actions runs these checks with PostgreSQL on Node 22.15 and 24. A live two-store publish is the final deployment acceptance check.

Register new application routes in `app/routes.js`. The explicit route list preserves the original paths and route IDs without depending on the legacy file-route matcher.

The development dependency overrides in `package.json` select patched releases of GraphQL Tools utilities, lodash for the code generator, and minimatch for GraphQL configuration. When updating their parent packages, check whether the overrides can be removed and rerun code generation, the build and the full audit.
