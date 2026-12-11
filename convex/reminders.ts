import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";

export const page = internalQuery({
  args: { day: v.string(), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { day, cursor }) => {
    const rows = await ctx.db.query("loans").withIndex("by_status_end", q =>
      q.eq("status", "approved").lt("endDate", day)
    ).paginate({ cursor, numItems: 50 });
    return { day, loanIds: rows.page.map(row => row._id), cursor: rows.isDone ? null : rows.continueCursor };
  },
});

export const record = internalMutation({
  args: { loanId: v.string(), day: v.string() },
  handler: async (ctx, { loanId, day }) => {
    const id = ctx.db.normalizeId("loans", loanId);
    if (!id) return { status: "skipped" };
    // Reading the key and inserting in one transaction also serializes overlapping runs.
    const existing = await ctx.db.query("workflowEvents").withIndex("by_loan_reminder_day", q =>
      q.eq("loanId", id).eq("reminderDay", day)
    ).unique();
    if (existing) return { status: "recorded", eventId: existing._id };
    const loan = await ctx.db.get("loans", id);
    if (day !== new Date(Date.now()).toISOString().slice(0, 10) ||
        !loan || loan.status !== "approved" || loan.endDate >= day) return { status: "skipped" };
    const eventId = await ctx.db.insert("workflowEvents", {
      type: "loan.overdue", loanId: id, reminderDay: day, recipient: loan.borrower,
      confirmedAt: Date.now(), delivery: "delivered",
    });
    return { status: "recorded", eventId };
  },
});
