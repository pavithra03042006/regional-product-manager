import "./app/env.server.js";

// React Router rejects form submissions (actions) with "Bad Request" when the
// browser's Origin header differs from the URL the server sees. Behind the
// Shopify CLI tunnel or a TLS-terminating host, the browser posts from
// https://<app-host> while Node receives http://..., so every save failed.
// List the app's own host(s) as trusted action origins.
const hosts = new Set(["*.trycloudflare.com"]);
for (const url of [process.env.SHOPIFY_APP_URL, process.env.HOST]) {
  try {
    if (url) hosts.add(new URL(url).host);
  } catch {
    // Ignore malformed values; the app reports configuration errors elsewhere.
  }
}
for (const extra of (process.env.ALLOWED_ACTION_ORIGINS || "").split(","))
  if (extra.trim()) hosts.add(extra.trim());

/** @type {import("@react-router/dev/config").Config} */
export default {
  allowedActionOrigins: [...hosts],
};
