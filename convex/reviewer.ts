import { v } from "convex/values";
import { internalMutation } from "./_generated/server";

export const seed = internalMutation({
  args: { lenderId: v.string(), borrowerId: v.string(), adminId: v.string() },
  handler: async (ctx, { lenderId, borrowerId, adminId }) => {
    const issuer = process.env.CLERK_JWT_ISSUER_DOMAIN;
    if (!issuer || new Set([lenderId, borrowerId, adminId]).size !== 3) throw new Error("Three distinct reviewer identities and a Clerk issuer are required.");
    const lender = issuer.replace(/\/$/, "") + "|" + lenderId;
    const borrower = issuer.replace(/\/$/, "") + "|" + borrowerId;
    const old = await ctx.db.query("reviewerFixtures").withIndex("by_lender", q => q.eq("lender", lender)).unique();
    const listing = (name: string, category: string, description: string) => ctx.db.insert("listings", {
      name, category, description, condition: "Good", owner: lender, archived: false, available: true,
    });
    const drill = old?.drill ?? await listing("Reviewer cordless drill", "Power tools", "18 V drill with a charged battery and bit set.");
    const ladder = old?.ladder ?? await listing("Reviewer folding ladder", "Ladders", "Four-step folding ladder with rubber feet.");
    if (old) {
      for (const id of [drill, ladder]) await ctx.db.patch("listings", id, { archived: false, available: true });
      const reserved = await ctx.db.query("loans").withIndex("by_listing_status_end", q =>
        q.eq("listingId", drill).eq("status", "approved")).first();
      if (reserved) throw new Error("Confirm the demo drill return before reseeding.");
    }
    const previous = old && await ctx.db.get("loans", old.overdue);
    const date = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
    const overdue = previous?.status === "approved" ? previous._id : await ctx.db.insert("loans", {
      listingId: ladder, toolName: "Reviewer folding ladder", lender, borrower, startDate: date(4),
      endDate: date(2), status: "approved", decidedAt: Date.now() - 4 * 86400000,
    });
    if (old) await ctx.db.patch("reviewerFixtures", old._id, { overdue });
    else await ctx.db.insert("reviewerFixtures", { lender, drill, ladder, overdue });
    const grant = await ctx.db.query("admins").withIndex("by_user", q => q.eq("clerkUserId", adminId)).unique();
    if (!grant) await ctx.db.insert("admins", { clerkUserId: adminId });
    return { drill, ladder, overdue };
  },
});
