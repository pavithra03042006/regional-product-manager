import { authenticate } from "./shopify.server.js";
import { verifyMaster } from "./utils/stores.server.js";

export async function authenticateMaster(request) {
  const auth = await authenticate.admin(request);
  verifyMaster(auth.session.shop);
  return auth;
}
