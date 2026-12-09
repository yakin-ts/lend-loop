import { action, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { ConvexError, v } from "convex/values";
import { sendEvent } from "./webhooks";

export const create = internalMutation({
  args: { type: v.string() },
  handler: (ctx, args) => ctx.db.insert("workflowEvents", args),
});

export const confirm = internalMutation({
  args: { eventId: v.string() },
  handler: async (ctx, { eventId }) => {
    const id = ctx.db.normalizeId("workflowEvents", eventId);
    const event = id && await ctx.db.get("workflowEvents", id);
    if (!event) return false;
    if (event.confirmedAt === undefined) await ctx.db.patch("workflowEvents", event._id, { confirmedAt: Date.now(), ...(event.recipient && { delivery: "delivered" as const }) });
    return true;
  },
});

export const isConfirmed = internalQuery({
  args: { id: v.id("workflowEvents") },
  handler: async (ctx, { id }) => (await ctx.db.get("workflowEvents", id))?.confirmedAt !== undefined,
});

export const trigger = action({
  args: {},
  handler: async (ctx): Promise<string> => {
    if (!await ctx.auth.getUserIdentity()) throw new ConvexError("UNAUTHENTICATED");
    const type = "development.ping";
    const id = await ctx.runMutation(internal.events.create, { type });
    await sendEvent(id, type);
    if (!await ctx.runQuery(internal.events.isConfirmed, { id })) throw new Error("Callback was not confirmed");
    return id;
  },
});

