import { z } from "zod";
import { isDestination, REGIONS } from "./stores.server.js";

const input = z
  .object({
    code: z.enum(REGIONS),
    name: z.string().trim().min(1).max(100),
    shop_domain: z.string().max(255),
  })
  .strict();
const select = { code: true, name: true, shopDomain: true, status: true };
function resource({ shopDomain, ...region }) {
  return { ...region, shop_domain: shopDomain };
}

export function regionsApi(authenticate, db, env = process.env) {
  return {
    async loader({ request }) {
      await authenticate(request);
      return (
        await db.region.findMany({ select, orderBy: { code: "asc" } })
      ).map(resource);
    },
    async action({ request }) {
      await authenticate(request);
      if (request.method !== "POST")
        return new Response(null, { status: 405, headers: { Allow: "POST" } });
      if (
        request.headers.get("content-type")?.split(";")[0].trim() !==
        "application/json"
      )
        return Response.json(
          { error: "Expected application/json" },
          { status: 415 },
        );
      const result = input.safeParse(await request.json().catch(() => null));
      if (!result.success)
        return Response.json({ error: "Invalid region" }, { status: 400 });
      const { code, name, shop_domain: shopDomain } = result.data;
      if (!isDestination(code, shopDomain, env))
        return Response.json(
          { error: "Store is not configured for this region" },
          { status: 403 },
        );
      try {
        const row = await db.region.create({
          data: { code, name, shopDomain },
          select,
        });
        return Response.json(resource(row), { status: 201 });
      } catch (error) {
        if (error.code === "P2002")
          return Response.json(
            { error: "Region already exists" },
            { status: 409 },
          );
        throw error;
      }
    },
  };
}
