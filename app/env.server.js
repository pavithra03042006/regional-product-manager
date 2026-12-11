import { existsSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

// Load `.env` from the project root for every entry point (Shopify CLI dev,
// `npm start`, the sync worker). Values already present in the environment
// win, so Shopify CLI, Docker and hosting providers can still override them.
const file = resolve(process.cwd(), ".env");
if (existsSync(file)) process.loadEnvFile(file);
