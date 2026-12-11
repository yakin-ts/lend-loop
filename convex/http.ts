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
http.route({
  path: "/webhooks/reminders",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const envelope = await request.json().catch(() => null);
    if (typeof envelope?.payload !== "string" || !await verify(envelope.payload, request.headers.get("x-lendloop-signature") ?? "", required("CALLBACK_SIGNING_SECRET"))) {
      return new Response("Invalid signature", { status: 401 });
    }
    let message;
    try { message = JSON.parse(envelope.payload); }
    catch { return new Response("Invalid payload", { status: 400 }); }
    if (!Number.isSafeInteger(message?.issuedAt) || Math.abs(Date.now() - message.issuedAt) > 300_000 ||
        typeof message.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(message.day)) {
      return new Response("Invalid reminder envelope", { status: 400 });
    }
    if (message.type === "reminder.list" && (message.cursor === null || typeof message.cursor === "string")) {
      if (message.day !== new Date().toISOString().slice(0, 10)) return new Response("Run date has expired", { status: 409 });
      return Response.json(await ctx.runQuery(internal.reminders.page, { day: message.day, cursor: message.cursor }));
    }
    if (message.type === "reminder.record" && typeof message.loanId === "string") {
      return Response.json(await ctx.runMutation(internal.reminders.record, { day: message.day, loanId: message.loanId }));
    }
    return new Response("Unknown reminder operation", { status: 400 });
  }),
});
export default http;
