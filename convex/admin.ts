import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";

async function hasAdminAccess(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return false;
  const grant = await ctx.db.query("admins")
    .withIndex("by_user", q => q.eq("clerkUserId", identity.subject)).unique();
  return grant !== null;
}

async function requireAdmin(ctx: QueryCtx) {
  if (!await hasAdminAccess(ctx)) throw new ConvexError("Admin access required.");
}

export const canModerate = query({ args: {}, handler: hasAdminAccess });

export const setAccess = internalMutation({
  args: { clerkUserId: v.string(), enabled: v.boolean() },
  handler: async (ctx, { clerkUserId, enabled }) => {
    if (!clerkUserId.startsWith("user_") || clerkUserId.trim() !== clerkUserId) throw new Error("Expected a Clerk user ID.");
    const grant = await ctx.db.query("admins").withIndex("by_user", q => q.eq("clerkUserId", clerkUserId)).unique();
    if (enabled && !grant) await ctx.db.insert("admins", { clerkUserId });
    if (!enabled && grant) await ctx.db.delete("admins", grant._id);
  },
});

export const allLoans = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    await requireAdmin(ctx);
    return ctx.db.query("loans").order("desc").paginate(paginationOpts);
  },
});

export const removeListing = mutation({
  args: { listingId: v.id("listings") },
  handler: async (ctx, { listingId }) => {
    await requireAdmin(ctx);
    await ctx.db.patch("listings", listingId, { archived: true });
  },
});

export const trustLender = mutation({
  args: { listingId: v.id("listings") },
  handler: async (ctx, { listingId }) => {
    await requireAdmin(ctx);
    const listing = await ctx.db.get("listings", listingId);
    if (!listing) throw new ConvexError("Listing no longer exists.");
    const owner = listing.owner;
    const trusted = await ctx.db.query("trustedLenders").withIndex("by_owner", q => q.eq("owner", owner)).unique();
    if (!trusted) await ctx.db.insert("trustedLenders", { owner });
  },
});

export const activeListings = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    await requireAdmin(ctx);
    const result = await ctx.db.query("listings").withIndex("by_archived_available", q => q.eq("archived", false)).paginate(paginationOpts);
    const page = await Promise.all(result.page.map(async ({ _id, name, category, owner }) => {
      const trusted = await ctx.db.query("trustedLenders").withIndex("by_owner", q => q.eq("owner", owner)).unique();
      return { _id, name, category, owner, trusted: !!trusted };
    }));
    return { ...result, page };
  },
});

export const trustedLenders = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    await requireAdmin(ctx);
    return ctx.db.query("trustedLenders").order("desc").paginate(paginationOpts);
  },
});

export const revokeTrust = mutation({
  args: { owner: v.string() },
  handler: async (ctx, { owner }) => {
    await requireAdmin(ctx);
    const trusted = await ctx.db.query("trustedLenders").withIndex("by_owner", q => q.eq("owner", owner)).unique();
    if (trusted) await ctx.db.delete("trustedLenders", trusted._id);
  },
});

export const exhaustedNotifications = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    await requireAdmin(ctx);
    return ctx.db.query("workflowEvents").withIndex("by_delivery", q => q.eq("delivery", "exhausted"))
      .order("desc").paginate(paginationOpts);
  },
});
