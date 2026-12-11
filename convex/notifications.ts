import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { member } from "./lib/member";
import { sendEvent } from "./webhooks";

const retryDelays = [15000, 60000, 180000];

export async function enqueue(ctx: MutationCtx, loanId: Id<"loans">, type: "loan.requested" | "loan.approved" | "loan.declined", recipient: string) {
  const id = await ctx.db.insert("workflowEvents", { loanId, type, recipient, attempts: 0, delivery: "pending" });
  await ctx.scheduler.runAfter(0, internal.notifications.advance, { id, expected: 0 });
}

export const advance = internalMutation({
  args: { id: v.id("workflowEvents"), expected: v.number() },
  handler: async (ctx, { id, expected }) => {
    const event = await ctx.db.get("workflowEvents", id);
    if (!event?.recipient || event.delivery !== "pending" || event.attempts !== expected) return;
    if (expected >= retryDelays.length) {
      await ctx.db.patch("workflowEvents", id, { delivery: "exhausted" });
      console.error("Notification delivery exhausted", id);
      return;
    }
    const attempts = expected + 1;
    await ctx.db.patch("workflowEvents", id, { attempts });
    // Schedule recovery before starting I/O so even a crashed delivery worker is retried.
    await ctx.scheduler.runAfter(retryDelays[expected], internal.notifications.advance, { id, expected: attempts });
    await ctx.scheduler.runAfter(0, internal.notifications.deliver, { id, type: event.type, recipient: event.recipient });
  },
});

export const deliver = internalAction({
  args: { id: v.id("workflowEvents"), type: v.string(), recipient: v.string() },
  handler: async (_ctx, { id, type, recipient }) => {
    await sendEvent(id, type, recipient);
  },
});

export const recent = query({
  args: {},
  handler: async ctx => {
    const recipient = await member(ctx);
    const rows = await ctx.db.query("workflowEvents").withIndex("by_recipient_delivery", q =>
      q.eq("recipient", recipient).eq("delivery", "delivered")
    ).order("desc").take(10);
    return Promise.all(rows.map(async row => ({
      eventId: row._id, createdAt: row._creationTime, unread: row.readAt === undefined, type: row.type, toolName: row.loanId && (await ctx.db.get("loans", row.loanId))?.toolName || "Tool",
    })));
  },
});


export const markRead = mutation({
  args: { eventIds: v.array(v.id("workflowEvents")) },
  handler: async (ctx, { eventIds }) => {
    const recipient = await member(ctx);
    if (eventIds.length > 10) throw new Error("Too many notifications.");
    for (const id of new Set(eventIds)) {
      const row = await ctx.db.get("workflowEvents", id);
      if (row?.recipient === recipient && row.delivery === "delivered" && row.readAt === undefined) {
        await ctx.db.patch("workflowEvents", id, { readAt: Date.now() });
      }
    }
  },
});

export const loanActivity = query({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const user = await member(ctx);
    const loan = await ctx.db.get("loans", loanId);
    if (!loan || (loan.borrower !== user && loan.lender !== user)) return [];
    const rows = await ctx.db.query("workflowEvents").withIndex("by_loan", q => q.eq("loanId", loanId)).order("desc").take(5);
    return rows.map(row => ({
      id: row._id, type: row.type, delivery: row.delivery, at: row._creationTime,
    }));
  },
});
