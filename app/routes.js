import { index, route } from "@react-router/dev/routes";

export default [
  index("routes/_index/route.jsx", { id: "routes/_index" }),
  route("app", "routes/app.jsx", [
    index("routes/app._index.jsx"),
    route("products", "routes/app.products.jsx"),
    route("editor", "routes/app.editor.jsx"),
    route("sync-activity", "routes/app.sync-activity.jsx"),
    route("sync-history", "routes/app.sync-history.jsx"),
    route("regions", "routes/app.regions.jsx"),
    route("additional", "routes/app.additional.jsx"),
    route("api/regions", "routes/app.api.regions.jsx"),
  ]),
  route("auth/login", "routes/auth.login/route.jsx", { id: "routes/auth.login" }),
  route("auth/*", "routes/auth.$.jsx"),
  route("webhooks/app/scopes_update", "routes/webhooks.app.scopes_update.jsx"),
  route("webhooks/app/uninstalled", "routes/webhooks.app.uninstalled.jsx"),
  route("webhooks/products/update", "routes/webhooks.products.update.jsx"),
];
