# Regional Product Manager

Manage product titles, HTML descriptions and SEO fields for UK, EU and Australian stores from one US Shopify master store. Each deployment and database belongs to one master. Install the app on the master and each destination through Shopify so each has an offline session with `write_products` access.

## Publishing

US publishes update the Shopify product directly. Regional publishes write a versioned JSON metafield under `regional.uk`, `regional.eu` or `regional.au`. The editor submits the digest it displayed. Shopify's [compare-and-set operation](https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/metafieldsSet) rejects stale edits, including competing first publishes. Reload and review the other edit before trying again.

A confirmed regional publish queues a sync job. Signed master-store product webhooks also enqueue observed versions. Duplicate deliveries are safe. Destination webhooks do not enqueue work. The worker reads the published version, resolves the regional product mapping and updates the target using its [offline Admin API session](https://shopify.dev/docs/api/shopify-app-react-router/latest/unauthenticated/unauthenticated-admin). If a newer version exists, it queues that version and marks the old one superseded.

The worker serializes updates within each region using PostgreSQL transaction locks. A crash releases the lock. A retried write may reapply the same fields if Shopify accepted it before the database commit. A successful sync clears only the draft revision open at publish time. It preserves newer drafts and legacy drafts without a revision marker. Failures retry after 30, 60 and 120 seconds. The dashboard shows totals, recent jobs and failure reasons.

## Setup

Copy [`.env.example`](.env.example) to `.env` beside `package.json` and enter your PostgreSQL and Shopify settings. Git ignores your local `.env`.

Use Node.js 22.15 or later on the Node 22 release line, or Node.js 24 LTS. The complete development toolchain requires at least 22.15. You also need PostgreSQL, Shopify CLI and Shopify development stores. Set the following environment variables for both the web and worker processes.

| Variables | Values |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection URL for this master |
| `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SHOPIFY_APP_URL` | Your app's credentials and public HTTPS URL |
| `SCOPES` | `write_products` |
| `MASTER_SHOP_DOMAIN` | The master store's canonical myshopify.com domain |
| `UK_SHOP_DOMAIN`, `EU_SHOP_DOMAIN`, `AU_SHOP_DOMAIN` | The trusted destination for each enabled region |

1. Run `npm ci` and `npm run setup` to generate Prisma Client and apply committed migrations. Back up an existing production database before upgrading.
2. Start the web app with `npm run dev` in development, or `npm run build` followed by `npm start` in production. Configure your deployed app URL, redirect URLs and webhook subscriptions. Install on each store.
3. From an authenticated master-store session, POST JSON to `/app/api/regions` with the fields `code`, `name` and `shop_domain`. The code must be `uk`, `eu` or `au` and the domain must match its environment setting. Alternatively, provision regions and mappings in the database. Replace the sample domain and product IDs below.

   ```sql
   INSERT INTO regions (code, name, shop_domain, updated_at)
   VALUES ('uk', 'United Kingdom', 'your-uk-store.myshopify.com', now());
   INSERT INTO product_mappings (master_product_id, region_code, target_product_id, updated_at)
   VALUES ('gid://shopify/Product/111', 'uk', 'gid://shopify/Product/222', now());
   ```

4. Run `npm run worker` as a separate supervised process with the same environment and database as the web app. With a local environment file, use `node --env-file=.env scripts/sync-worker.js`. For a scheduler, `npm run worker -- --once` drains eligible jobs and exits. Schedule it repeatedly so delayed retries run. The Docker image supports a second service using the worker command.
5. From the master store, publish a mapped test product. Verify the destination fields and the dashboard's success status. For a terminal failure, correct the configuration or content and publish a new version.

## Verification

`npm test` runs unit tests. Set `TEST_DATABASE_URL` to a disposable PostgreSQL database and run `npm run test:db`. The suite creates and removes a unique schema, applies all migrations and exercises region creation, duplicate jobs, concurrent workers, superseded versions, retries and draft cleanup with simulated Shopify responses.

Run `npm run graphql-codegen` to verify the app's operations against its pinned Shopify Admin API schema. Then run `npm run typecheck`, `npm run lint`, `npm run build` and `npm audit --include=dev --audit-level=low`. GitHub Actions runs these checks with PostgreSQL on Node 22.15 and 24. A live two-store publish is the final deployment acceptance check.

Register new application routes in `app/routes.js`. The explicit route list preserves the original paths and route IDs without depending on the legacy file-route matcher.

The development dependency overrides in `package.json` select patched releases of GraphQL Tools utilities, lodash for the code generator, and minimatch for GraphQL configuration. When updating their parent packages, check whether the overrides can be removed and rerun code generation, the build and the full audit.
