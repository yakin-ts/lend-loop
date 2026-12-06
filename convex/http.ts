import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { required, verify } from "./webhooks";

const http = httpRouter();
http.route({
  path: "/webhooks/n8n",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const envelope = await request.json().catch(() => null);
    const payload = envelope?.payload;
    if (typeof payload !== "string" || !await verify(payload, request.headers.get("x-lendloop-signature") ?? "", required("CALLBACK_SIGNING_SECRET"))) {
      return new Response("Invalid signature", { status: 401 });
    }
    let receipt;
    try {
      receipt = JSON.parse(payload);
    } catch {
      return new Response("Invalid receipt", { status: 400 });
    }
    if (receipt?.type !== "workflow.completed" || typeof receipt.eventId !== "string" ||
        !Number.isSafeInteger(receipt.issuedAt) || Math.abs(Date.now() - receipt.issuedAt) > 300_000) {
      return new Response("Invalid receipt", { status: 400 });
    }
    const found = await ctx.runMutation(internal.events.confirm, { eventId: receipt.eventId });
    return Response.json({ confirmed: found }, { status: found ? 200 : 404 });
  }),
});
export default http;
