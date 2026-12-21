# Regional Product Manager

Manage product titles, HTML descriptions and SEO fields for UK, EU and Australian stores from one US Shopify master store.

## Open the app on Windows

**Already set up? Double-click `Start.cmd`** beside `package.json`. Keep the window open. Wait for React Router to print **Local** with a localhost address, then press **p** to open the Shopify preview. If you opened it early and got a grey page, refresh it now. Press **q** in Shopify CLI to quit.

**First time on this laptop?** No Docker required.

1. Install [Node.js 24 LTS](https://nodejs.org/en/download) if needed. [Download the full project ZIP](https://github.com/pavithra03042006/regional-product-manager/archive/refs/heads/main.zip) and choose **Extract All**.
2. Open the extracted folder containing `package.json`. Double-click **`Check.cmd`** and wait for **Local setup passed**.
3. Double-click **`Start.cmd`**, enter your master store address and [sign in to Shopify](#connect-shopify).

**Add a desktop shortcut.** Right-click `Start.cmd` in File Explorer and choose **Send to → Desktop (create shortcut)**. If the menu is shorter, select **Show more options** first. Leave the original file in the project folder.

You can [view Start.cmd](./Start.cmd) and [view Check.cmd](./Check.cmd) on GitHub. To run them, open the files on your laptop with the rest of the project.

## Run on a laptop

**Already have the project?** You can keep your supported Node.js installation. Get the latest code and run the local check once. The launcher installs the dependencies, including Shopify CLI, and starts PostgreSQL 16 for you. You can leave Docker closed and skip editing `.env`.

| What you have | Where to start |
| --- | --- |
| The older Docker version | [Switch from Docker](#switch-from-docker) |
| A new laptop | [Before you start](#before-you-start), then [First setup with Git](#first-setup-with-git) |
| A working copy with no new changes | [Start on a normal day](#start-on-a-normal-day) |
| A Git clone and new changes on GitHub | [Update a Git clone](#update-a-git-clone) |
| A downloaded ZIP | [Set up or update a ZIP](#set-up-or-update-a-zip) |
| A Mac or Linux computer | [macOS and Linux](#macos-and-linux) |

### Before you start

Use **PowerShell** on Windows x64. To open it in an existing project, open the folder containing `package.json` in File Explorer, type `powershell` in the address bar and press Enter. Run commands one at a time. Skip the Git commands if you use a ZIP.

```powershell
node --version
npm.cmd --version
git --version
```

Use [Node.js 24 LTS](https://nodejs.org/en/download) with npm. Node.js 22.15+ on the 22 line and versions 24+ are supported. For a missing tool, run its install command below, then reopen PowerShell and check the versions again. You need internet for the download and Shopify.

```powershell
winget install --id OpenJS.NodeJS.LTS --exact
winget install --id Git.Git --exact
```

### Switch from Docker

Quit the old app first. **Keep your old folder and Docker database** until you have checked the new setup. The automatic database starts empty. Old local drafts, jobs and sessions stay in the old database. Products already published to Shopify stay in Shopify.

- **Cloned with Git?** Follow [Update a Git clone](#update-a-git-clone). A clean copy of `main` can update in place.
- **Edited the old `.env` or have other local changes?** Keep that folder intact. Use [First setup with Git](#first-setup-with-git) in a separate folder. Enter the same store addresses when asked. Leave the old `.env` in the old folder so its Docker URL stays there.
- **Downloaded a ZIP?** Follow [Set up or update a ZIP](#set-up-or-update-a-zip).

If you need the old database immediately, keep it running and set its development `DATABASE_URL` in the new folder's private `.env.local` before starting. Back it up first because the launcher applies migrations. Leave this setting empty for the automatic database.

### First setup with Git

Run this once from PowerShell. It creates a folder named `regional-product-manager-local` in your home folder. If that folder already contains your project, use the update steps or pick a new folder name in both commands.

```powershell
Set-Location $HOME
git clone https://github.com/pavithra03042006/regional-product-manager.git regional-product-manager-local
Set-Location .\regional-product-manager-local
npm.cmd run check:local
```

Wait for **Local setup passed**. This checks the tools and runs tests against a temporary database with simulated Shopify responses. It does not require a Shopify login. Then start the app in the same window.

```powershell
npm.cmd run dev
```

Follow [Connect Shopify](#connect-shopify) when the store prompts appear.

### Start on a normal day

Double-click **Start.cmd** or run these commands if you used the folder above. For another location, open PowerShell in that folder and run only the last line.

```powershell
Set-Location "$HOME\regional-product-manager-local"
npm.cmd run dev
```

Keep the window open. Press **q** in Shopify CLI to quit. The launcher remembers your stores.

### Update a Git clone

Use this for the current upgrade and each future code update. Quit the running app. Open PowerShell **in the existing project folder** and check which branch and files you have.

```powershell
git status --short --branch
```

Continue if you see only `## main...origin/main` (possibly with `[behind N]`). If there are changed files, a different branch or local commits, keep that folder intact and use [a separate clone](#first-setup-with-git). If Git says this is not a repository, check the folder or use the ZIP instructions.

```powershell
git pull --ff-only origin main
npm.cmd run check:local
```

If the pull fails, stop and keep the error message. After a successful pull and **Local setup passed**, restart in the same window.

```powershell
npm.cmd run dev
```

The launcher refreshes dependencies when the lockfile changes. Shopify CLI runs the database migrations at startup. Your saved `stores.local.json` stays in place. On the same laptop and Windows account, the same master domain reopens the same automatic database.

### Set up or update a ZIP

1. Quit the running app. [Download the latest ZIP](https://github.com/pavithra03042006/regional-product-manager/archive/refs/heads/main.zip) and **Extract All** into a new folder. Open the inner folder containing `package.json`.
2. If your previous folder has `stores.local.json`, copy just that file into the new folder to reuse the addresses. Otherwise, enter them at startup. Keep the old folder until you confirm the new one works.
3. Double-click **Check.cmd**. After **Local setup passed**, double-click **Start.cmd**. The equivalent PowerShell commands from this folder are below.

```powershell
.\Check.cmd
.\Start.cmd
```

A ZIP has no Git history. Download a fresh ZIP for each update, or switch to the Git setup once for future updates with `git pull`.

### macOS and Linux

For a fresh clone, install Node.js and Git, then run the following in Terminal.

```sh
cd "$HOME"
git clone https://github.com/pavithra03042006/regional-product-manager.git regional-product-manager-local
cd regional-product-manager-local
npm run check:local
npm run dev
```

For an update, quit the app and run the following in your project folder. Apply the same clean `main` check before pulling. On a normal day, run only `npm run dev` from that folder.

```sh
git status --short --branch
git pull --ff-only origin main
npm run check:local
npm run dev
```

### Connect Shopify

1. At the first prompt, enter your master development store's address from **Shopify Admin → Settings → Domains**, for example `blue-shop.myshopify.com`. Enter each regional address or press Enter to skip it. You can start with the master alone.
2. Sign in with an account that has access to the Shopify app in `shopify.app.toml` and a [development store](https://shopify.dev/docs/apps/build/dev-dashboard/development-stores). Open the preview link in the terminal and approve installation if prompted. Use development stores while testing. Publishing changes products.
3. If the linked app belongs to a different account, quit and run the commands below after the local check. Select an app you control. Skip this step if the correct app is already linked.

```powershell
npm.cmd run config:link
npm.cmd run dev
```

On macOS or Linux, use `npm run config:link` and `npm run dev`.

To try regional publishing, install the app on a destination too. Open the development app URL with `?shop=your-uk-store.myshopify.com` and approve installation. Give one test product the same URL handle on both stores. In the master dashboard, check **Setup checklist**, open **Products**, edit that product, choose the region and publish. Check **Recent sync jobs** and the product in the destination store.

### Settings and troubleshooting

| What you see | What to do |
| --- | --- |
| Missing or old Node.js | Install Node.js 24 LTS, close the window and reopen the launcher. |
| First download failed | Check internet access, then run `npm ci --include=dev --include=optional` from the project folder and retry. |
| Wrong store or a skipped region | Close the launcher. Edit the saved domains in `stores.local.json` or rename it to get the prompts again. Use a different domain for each store. |
| Shopify cannot find the app or store | Check which account is signed in, app access and the exact master domain. If needed, link your app as described above. |
| Check.cmd passes but the store database won't start | Follow [Check the saved store database](#check-the-saved-store-database). The first check uses a temporary database. |
| Waiting jobs or missing session | Open the dashboard to start the built-in worker. Install the app in the destination store and check the product handle. |
| Bad Request while saving through a custom tunnel | Set `ALLOWED_ACTION_ORIGINS` to your extra trusted host and restart. |

**Private settings.** The tracked `.env` contains shared defaults only. The launcher saves store addresses in the ignored `stores.local.json`. Local data, including Shopify sessions, stays under `.regional-product-manager/<master-domain>` in your user home folder. Keep that folder private. The database only listens on this computer and uses a generated password and a free port. Use the same master address after an update to reopen the same local data.

**Existing installations.** Environment variables take precedence over `.env.local`, then `.env`. If a master is specified there, include all its destinations there too. For manual development settings copy `.env.example` to `.env.local`. A configured `DATABASE_URL` keeps using that server and receives Prisma migrations. Leave the URL empty to use a separate automatic database. Existing data is never copied from Docker. Run `npm run check:env` to check your chosen configuration. The standalone worker and production commands use their host environment and `.env`.

### Check the saved store database

Quit any open Shopify CLI session for this store with **q**. From PowerShell in the latest project folder, run the following to check the store database without opening Shopify.

```powershell
.\Start.cmd --check-env
```

If PostgreSQL is still running from an earlier session, the launcher verifies the store's data folder and reconnects. **Environment looks good** means you can open **Start.cmd** once and keep that window open. A launcher that reconnects leaves the existing server running when it exits.

If startup still fails, keep the data folder intact. For the automatic database, check the last lines of the `postgres.log` file named in the error. If you set a custom `DATABASE_URL`, check that server separately. Never share the `password` file or database URL.

## App navigation

Open the app in the US master store to see all six pages. Destination stores show a message directing you to the master.

| Page | What you can do |
| --- | --- |
| Dashboard | Check product and draft counts, pending and failed syncs, active regions and setup. |
| Products | Search by title, filter by status and select **Edit**. |
| Product Editor | Choose a product and switch between US, UK, EU and AU. Save a draft, discard it or publish it. |
| Sync Activity | Open a saved draft in its original region. The newest edits appear first, 20 per page. |
| Sync History | Look up each job's status, target store, error, retry count and date. |
| Regions | Check the US master and the domain, status and app installation for each destination. |

## Publishing

Each deployment and database belongs to one master. Install the app on the master and each destination through Shopify so each has an offline session with `write_products` access.

US publishes update the Shopify product directly. Regional publishes write a versioned JSON metafield under `regional.uk`, `regional.eu` or `regional.au`. The editor submits the digest it displayed. Shopify's [compare-and-set operation](https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/metafieldsSet) rejects stale edits, including competing first publishes. Reload and review the other edit before trying again.

A confirmed regional publish queues a sync job. Signed master-store product webhooks also enqueue observed versions. Duplicate deliveries are safe. Destination webhooks do not enqueue work. The worker reads the published version, resolves the regional product mapping and updates the target using its [offline Admin API session](https://shopify.dev/docs/api/shopify-app-react-router/latest/unauthenticated/unauthenticated-admin). If a newer version exists, it queues that version and marks the old one superseded.

The worker serializes updates within each region using PostgreSQL transaction locks. A crash releases the lock. A retried write may reapply the same fields if Shopify accepted it before the database commit. A successful sync clears only the draft revision open at publish time. It preserves newer drafts and legacy drafts without a revision marker.

Each job gets up to three attempts. After the first failure the worker waits 30 seconds. After the second it waits 60 seconds. After the third it marks the job as failed. Open **Sync History** to see the reason.

## Production

```bash
npm ci
npm run setup
npm run build
npm start
```

The sync worker runs inside the web process by default. To run it separately instead, set `SYNC_WORKER_IN_WEB=false` and run `npm run worker` as a second supervised process with the same environment and database. Set `DATABASE_URL`, `MASTER_SHOP_DOMAIN`, the regional domains you use, `SCOPES=write_products`, `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET` and your public HTTPS `SHOPIFY_APP_URL` in the host's environment before setup. Production requires a persistent PostgreSQL service. The laptop launcher only runs during development. `npm run build` trusts form posts from the host in `SHOPIFY_APP_URL`, so set it before building (plus `ALLOWED_ACTION_ORIGINS` for any extra host). Configure the deployed app URL, redirect URLs and webhook subscriptions with `npm run deploy`. For a scheduler instead of a long-running worker, `npm run worker -- --once` drains eligible jobs and exits. Schedule it repeatedly so delayed retries run. The Docker image supports a second service using the worker command. Back up an existing production database before upgrading.

## Regions and mappings

Regions are created from `UK_SHOP_DOMAIN`, `EU_SHOP_DOMAIN` and `AU_SHOP_DOMAIN` when the app or worker starts, and a master product is mapped to the regional product with the same handle the first time it syncs.

If handles differ, add the mapping yourself. Skip the region insert if the region already exists. Regions can also be registered by POSTing JSON (`code`, `name`, `shop_domain`) to `/app/api/regions` from an authenticated master-store session. Replace the sample domain and product IDs below.

```sql
INSERT INTO regions (code, name, shop_domain, updated_at)
VALUES ('uk', 'United Kingdom', 'your-uk-store.myshopify.com', now());
INSERT INTO product_mappings (master_product_id, region_code, target_product_id, updated_at)
VALUES ('gid://shopify/Product/111', 'uk', 'gid://shopify/Product/222', now());
```

From the master store, publish a mapped test product. Verify the destination fields and the dashboard's success status. For a terminal failure, correct the configuration or content and publish a new version.

## Follow one product through the code

1. [Products](app/routes/app.products.jsx) finds products and links each one to the [editor](app/routes/app.editor.jsx). The editor shows the saved draft first, then falls back to the published content.
2. [Editor actions](app/utils/editor.server.js) check store access and [validate the fields](app/utils/validateProduct.server.js). Save and discard affect only the local draft.
3. Publishing the US version updates the master product directly. For UK, EU and AU, [regional publishing](app/utils/regional.server.js) saves a version on the master product and queues a sync.
4. The [sync worker](app/utils/sync.server.js) finds the destination product, updates it and clears the matching draft after success. The [dashboard](app/routes/app._index.jsx) shows the result.

## Verification

`npm test` runs unit and route tests. `npm run check:local` tests reconnection and sync on a disposable local database. Run `node --test tests/integration/local-db.test.js` to check that drafts survive a restart and another store's database is rejected. To test sync on a separate server, set `TEST_DATABASE_URL` to a disposable PostgreSQL database and run `npm run test:db`. The suite creates and removes a unique schema, applies all migrations and exercises region creation, duplicate jobs, concurrent workers, superseded versions, retries and draft cleanup with simulated Shopify responses.

Run `npm run graphql-codegen` to verify the app's operations against its pinned Shopify Admin API schema. Then run `npm run typecheck`, `npm run lint`, `npm run build` and `npm audit --include=dev --audit-level=low`. GitHub Actions runs these checks with PostgreSQL on Node 22.15 and 24. A live two-store publish is the final deployment acceptance check.

Register new application routes in `app/routes.js`. The explicit route list preserves the original paths and route IDs without depending on the legacy file-route matcher.

The development dependency overrides in `package.json` select patched releases of GraphQL Tools utilities, lodash for the code generator, and minimatch for GraphQL configuration. When updating their parent packages, check whether the overrides can be removed and rerun code generation, the build and the full audit.
